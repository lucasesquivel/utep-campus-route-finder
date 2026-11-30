import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	DEFAULT_LEVELS_BY_TYPE,
	FALLBACK_LEVELS,
	METERS_PER_LEVEL,
	estimateBuildingHeight,
	extractBuildingVolumes
} from './BuildingVolumes';
import { MalformedDataError } from './errors';
import { OsmCampusTransformer, type OsmData, type OsmElement } from './OsmCampusTransformer';

describe('estimateBuildingHeight', () => {
	it('multiplies building:levels by METERS_PER_LEVEL', () => {
		expect(estimateBuildingHeight({ building: 'university', 'building:levels': '3' })).toEqual({
			heightM: 3 * METERS_PER_LEVEL,
			minHeightM: 0,
			source: 'levels'
		});
	});

	it('prefers a tagged height over building:levels', () => {
		expect(
			estimateBuildingHeight({ building: 'university', height: '20', 'building:levels': '3' })
		).toEqual({ heightM: 20, minHeightM: 0, source: 'height' });
	});

	it.each([
		['12', 12],
		['12.5 m', 12.5],
		['12m', 12],
		['40 ft', 12.19],
		["40'", 12.19],
		[`40'6"`, 12.34]
	])('parses height %s as %d m', (height, expected) => {
		expect(estimateBuildingHeight({ building: 'yes', height }).heightM).toBe(expected);
	});

	it('raises the bottom with min_height', () => {
		expect(estimateBuildingHeight({ building: 'yes', height: '10', min_height: '4' })).toEqual({
			heightM: 10,
			minHeightM: 4,
			source: 'height'
		});
	});

	it('raises the bottom with building:min_level, which building:levels already counts', () => {
		expect(
			estimateBuildingHeight({ building: 'yes', 'building:levels': '5', 'building:min_level': '2' })
		).toEqual({
			heightM: 5 * METERS_PER_LEVEL,
			minHeightM: 2 * METERS_PER_LEVEL,
			source: 'levels'
		});
	});

	it('stacks levels on top of min_level when building:levels is not larger than it', () => {
		// Real UTEP export: way 1492913276 is tagged building:levels=2 + building:min_level=2.
		expect(
			estimateBuildingHeight({ building: 'yes', 'building:levels': '2', 'building:min_level': '2' })
		).toEqual({
			heightM: 4 * METERS_PER_LEVEL,
			minHeightM: 2 * METERS_PER_LEVEL,
			source: 'levels'
		});
	});

	it('ignores a min_height at or above the top', () => {
		expect(
			estimateBuildingHeight({ building: 'yes', height: '5', min_height: '8' }).minHeightM
		).toBe(0);
	});

	it('draws building=roof as a raised canopy slab', () => {
		const { heightM, minHeightM, source } = estimateBuildingHeight({
			building: 'roof',
			amenity: 'shelter'
		});
		expect(source).toBe('type-default');
		expect(minHeightM).toBeGreaterThan(2);
		expect(heightM - minHeightM).toBeLessThan(1);
	});

	it('draws a non-roof amenity=shelter as a small ground-level block', () => {
		expect(estimateBuildingHeight({ building: 'yes', amenity: 'shelter' })).toEqual({
			heightM: 3,
			minHeightM: 0,
			source: 'type-default'
		});
	});

	it('treats a building=yes multi-storey parking structure as a garage', () => {
		expect(
			estimateBuildingHeight({ building: 'yes', amenity: 'parking', parking: 'multi-storey' })
				.heightM
		).toBe(DEFAULT_LEVELS_BY_TYPE.parking * METERS_PER_LEVEL);
	});

	it.each([
		['university', DEFAULT_LEVELS_BY_TYPE.university],
		['apartments', DEFAULT_LEVELS_BY_TYPE.apartments],
		['retail', DEFAULT_LEVELS_BY_TYPE.retail],
		['yes', FALLBACK_LEVELS],
		['warehouse', FALLBACK_LEVELS]
	])('defaults building=%s to %d levels', (building, levels) => {
		expect(estimateBuildingHeight({ building })).toEqual({
			heightM: levels * METERS_PER_LEVEL,
			minHeightM: 0,
			source: 'type-default'
		});
	});

	it.each<Record<string, string>>([
		{ height: 'tall' },
		{ height: '-5' },
		{ height: '0' },
		{ 'building:levels': '3;4' },
		{ 'building:levels': 'three' },
		{ 'building:levels': '0' }
	])('falls back to the type default for unusable tags %o', (tags) => {
		expect(estimateBuildingHeight({ building: 'university', ...tags })).toEqual({
			heightM: DEFAULT_LEVELS_BY_TYPE.university * METERS_PER_LEVEL,
			minHeightM: 0,
			source: 'type-default'
		});
	});
});

const node = (id: number, lon: number, lat: number): OsmElement => ({ type: 'node', id, lat, lon });
const way = (id: number, nodes: number[], tags: Record<string, string>): OsmElement => ({
	type: 'way',
	id,
	nodes,
	tags
});

describe('extractBuildingVolumes', () => {
	const square = [
		node(1, -106.5, 31.77),
		node(2, -106.499, 31.77),
		node(3, -106.499, 31.771),
		node(4, -106.5, 31.771)
	];

	it('keeps named and unnamed closed building ways with b<wayId> ids', () => {
		const volumes = extractBuildingVolumes({
			elements: [
				...square,
				way(10, [1, 2, 3, 4, 1], {
					building: 'university',
					name: 'Library',
					'building:levels': '5'
				}),
				way(11, [1, 2, 3, 1], { building: 'apartments' })
			]
		});
		expect(volumes).toEqual([
			{
				id: 'b10',
				name: 'Library',
				footprint: [
					[-106.5, 31.77],
					[-106.499, 31.77],
					[-106.499, 31.771],
					[-106.5, 31.771],
					[-106.5, 31.77]
				],
				heightM: 5 * METERS_PER_LEVEL,
				minHeightM: 0,
				heightSource: 'levels'
			},
			expect.objectContaining({ id: 'b11', heightSource: 'type-default' })
		]);
		expect(volumes[1]).not.toHaveProperty('name');
	});

	it('skips open ways, missing nodes, building=no, and non-buildings', () => {
		const volumes = extractBuildingVolumes({
			elements: [
				...square,
				way(20, [1, 2, 3, 4], { building: 'yes' }),
				way(21, [1, 2, 99, 1], { building: 'yes' }),
				way(22, [1, 2, 3, 1], { building: 'no' }),
				way(23, [1, 2, 3, 1], { highway: 'footway' }),
				way(24, [1, 2, 1], { building: 'yes' })
			]
		});
		expect(volumes).toEqual([]);
	});

	it('counts an element Overpass emitted twice only once', () => {
		const building = way(30, [1, 2, 3, 1], { building: 'yes' });
		const volumes = extractBuildingVolumes({ elements: [...square, building, building] });
		expect(volumes.map((v) => v.id)).toEqual(['b30']);
	});

	it('rejects data without an elements array', () => {
		expect(() => extractBuildingVolumes({} as OsmData)).toThrow(MalformedDataError);
	});
});

describe('extractBuildingVolumes on the real UTEP export', () => {
	// Snapshot counts for static/data/campus-osm.json (Overpass, 2026-11-10); update on refresh.
	const osm = JSON.parse(readFileSync('static/data/campus-osm.json', 'utf8')) as OsmData;
	const volumes = extractBuildingVolumes(osm);

	it('turns all 105 footprints into blocks, 40 of them from building:levels', () => {
		expect(volumes).toHaveLength(105);
		expect(new Set(volumes.map((v) => v.id)).size).toBe(105);
		expect(volumes.filter((v) => v.heightSource === 'levels')).toHaveLength(40);
	});

	it('gives every block a finite, plausible height', () => {
		for (const v of volumes) {
			expect(Number.isFinite(v.heightM)).toBe(true);
			expect(v.minHeightM).toBeGreaterThanOrEqual(0);
			expect(v.heightM).toBeGreaterThan(v.minHeightM);
			expect(v.heightM).toBeLessThanOrEqual(30);
		}
	});

	it('shares ids and names with the selectable buildings from OsmCampusTransformer', () => {
		const byId = new Map(volumes.map((v) => [v.id, v]));
		const buildings = new OsmCampusTransformer().transform(osm).data.buildings;
		expect(buildings.length).toBeGreaterThan(0);
		for (const building of buildings) {
			expect(byId.get(building.id)?.name).toBe(building.name);
		}
	});

	it('reads the library from its tagged levels and estimates the Schuster garage', () => {
		const named = (name: string) => volumes.find((v) => v.name === name);
		expect(named('University Library')).toMatchObject({ heightM: 17.5, heightSource: 'levels' });
		expect(named('Schuster Parking Garage (SCG)')).toMatchObject({
			heightM: 14,
			heightSource: 'type-default'
		});
	});
});
