import { MalformedDataError } from './errors';
import type { OsmData, OsmElement } from './OsmCampusTransformer';
import type { BuildingHeightSource, BuildingVolume, LngLat } from './types';

/*
 * Simple 3D building blocks from OpenStreetMap footprints. Every closed `building` way becomes
 * one block with an estimated height, named or not: these feed the map's 3D layer only, never
 * the routing graph. Heights follow OSM's Simple 3D Buildings tags when present and otherwise
 * use a per-type default, so most heights are estimates (see docs/3d-buildings.md).
 */

/** Assumed floor-to-floor height. Campus buildings run taller than homes, hence above 3 m. */
export const METERS_PER_LEVEL = 3.5;

/** Assumed above-ground levels for OSM `building` values with no `height` or `building:levels`. */
export const DEFAULT_LEVELS_BY_TYPE: Readonly<Record<string, number>> = Object.freeze({
	university: 3,
	college: 3,
	school: 2,
	dormitory: 3,
	apartments: 3,
	residential: 2,
	house: 1,
	hotel: 5,
	hospital: 5,
	office: 3,
	commercial: 2,
	retail: 1,
	// Structures tagged building=parking are garages; surface lots are not buildings.
	parking: 4,
	church: 2,
	temple: 2,
	garage: 1,
	garages: 1,
	shed: 1,
	kiosk: 1,
	service: 1
});

/** Levels for `building=yes` and building types missing from DEFAULT_LEVELS_BY_TYPE. */
export const FALLBACK_LEVELS = 2;

/** `building=roof` (canopies, shade structures): a thin slab raised over the walkway. */
const CANOPY_MIN_HEIGHT_M = 3;
const CANOPY_HEIGHT_M = 3.6;
/** Bus stops and other `amenity=shelter` structures that are not roofs. */
const SHELTER_HEIGHT_M = 3;

export interface BuildingHeightEstimate {
	heightM: number;
	minHeightM: number;
	source: BuildingHeightSource;
}

/**
 * Estimates a building's top and bottom height from its OSM tags, in this order:
 *   1. `height` (meters, or feet written `40 ft` / `40'` / `40'6"`), with `min_height` or
 *      `building:min_level` as the bottom.
 *   2. `building:levels` x METERS_PER_LEVEL, raised by `min_height` or `building:min_level`.
 *      OSM counts skipped levels inside `building:levels`; when it is not larger than
 *      `building:min_level`, the levels are read as sitting on top of the skipped ones.
 *   3. A default for the building type (canopies, shelters, garages, DEFAULT_LEVELS_BY_TYPE).
 * Unparseable or non-positive tag values are ignored, so the result always has
 * heightM > minHeightM >= 0.
 */
export function estimateBuildingHeight(
	tags: Readonly<Record<string, string>>
): BuildingHeightEstimate {
	const minLevel = parseLevels(tags['building:min_level']) ?? 0;
	const taggedMinHeightM = parseLengthM(tags.min_height);

	const taggedHeightM = parseLengthM(tags.height);
	if (taggedHeightM !== undefined && taggedHeightM > 0) {
		const minHeightM = taggedMinHeightM ?? minLevel * METERS_PER_LEVEL;
		return estimate(taggedHeightM, minHeightM < taggedHeightM ? minHeightM : 0, 'height');
	}

	const levels = parseLevels(tags['building:levels']);
	if (levels !== undefined && levels > 0) {
		const topLevel = levels > minLevel ? levels : minLevel + levels;
		const heightM = topLevel * METERS_PER_LEVEL;
		const minHeightM = taggedMinHeightM ?? minLevel * METERS_PER_LEVEL;
		return estimate(heightM, minHeightM < heightM ? minHeightM : 0, 'levels');
	}

	if (tags.building === 'roof')
		return estimate(CANOPY_HEIGHT_M, CANOPY_MIN_HEIGHT_M, 'type-default');
	if (tags.amenity === 'shelter') return estimate(SHELTER_HEIGHT_M, 0, 'type-default');
	const isGarage = tags.amenity === 'parking' && tags.parking === 'multi-storey';
	const typeLevels = isGarage
		? DEFAULT_LEVELS_BY_TYPE.parking
		: (DEFAULT_LEVELS_BY_TYPE[tags.building] ?? FALLBACK_LEVELS);
	return estimate(typeLevels * METERS_PER_LEVEL, 0, 'type-default');
}

/**
 * Turns every closed OSM `building` way into a BuildingVolume. Ways that are not closed rings,
 * that reference nodes missing from the export, or that are tagged `building=no` are skipped.
 * Ids use the transformer's `b<wayId>` convention, so selectable buildings share their id.
 * Multipolygon (relation) buildings are not supported; the UTEP export has none.
 */
export function extractBuildingVolumes(osm: OsmData): BuildingVolume[] {
	if (!osm || !Array.isArray(osm.elements)) {
		throw new MalformedDataError('OSM data must contain an elements array');
	}

	const nodes = new Map<number, OsmElement>();
	const ways: OsmElement[] = [];
	const seen = new Set<string>();
	for (const el of osm.elements) {
		// Overpass can emit the same element twice.
		const key = `${el.type}${el.id}`;
		if (seen.has(key)) continue;
		seen.add(key);
		if (el.type === 'node' && Number.isFinite(el.lat) && Number.isFinite(el.lon))
			nodes.set(el.id, el);
		else if (el.type === 'way' && Array.isArray(el.nodes)) ways.push(el);
	}

	const volumes: BuildingVolume[] = [];
	for (const way of ways) {
		const tags = way.tags ?? {};
		if (!tags.building || tags.building === 'no') continue;
		const refs = way.nodes!;
		if (refs.length < 4 || refs[0] !== refs[refs.length - 1]) continue;
		if (refs.some((ref) => !nodes.has(ref))) continue;

		const footprint: LngLat[] = refs.map((ref) => {
			const node = nodes.get(ref)!;
			return [node.lon!, node.lat!];
		});
		const { heightM, minHeightM, source } = estimateBuildingHeight(tags);
		const name = tags.name ?? tags['name:en'] ?? tags['addr:housename'];
		volumes.push({
			id: `b${way.id}`,
			...(name ? { name } : {}),
			footprint,
			heightM,
			minHeightM,
			heightSource: source
		});
	}
	return volumes;
}

function estimate(heightM: number, minHeightM: number, source: BuildingHeightSource) {
	return { heightM: round2(heightM), minHeightM: round2(minHeightM), source };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

const FEET_TO_M = 0.3048;

/** Parses an OSM length (`12`, `12.5 m`, `40 ft`, `40'`, `40'6"`) into meters. */
function parseLengthM(value: string | undefined): number | undefined {
	if (!value) return undefined;
	const text = value.trim();
	const meters = /^(\d+(?:\.\d+)?)\s*(?:m)?$/.exec(text);
	if (meters) return Number.parseFloat(meters[1]);
	const feet = /^(\d+(?:\.\d+)?)\s*(?:ft|feet)$/.exec(text);
	if (feet) return Number.parseFloat(feet[1]) * FEET_TO_M;
	const feetInches = /^(\d+)'(?:\s*(\d+(?:\.\d+)?)")?$/.exec(text);
	if (feetInches) {
		const inches = feetInches[2] ? Number.parseFloat(feetInches[2]) : 0;
		return (Number.parseInt(feetInches[1], 10) + inches / 12) * FEET_TO_M;
	}
	return undefined;
}

/** Parses a non-negative level count such as `3` or `2.5`; lists like `3;4` are rejected. */
function parseLevels(value: string | undefined): number | undefined {
	if (!value || !/^\d+(?:\.\d+)?$/.test(value.trim())) return undefined;
	return Number.parseFloat(value);
}
