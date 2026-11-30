import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CampusRepository } from '../campusdata/CampusRepository';
import { ElevationDataset, type ElevationFile } from '../campusdata/ElevationDataset';
import { OsmCampusTransformer, type OsmData } from '../campusdata/OsmCampusTransformer';
import type { RawCampusData } from '../campusdata/types';
import {
	AdaRouteStrategy,
	EasyRouteStrategy,
	RouteEngine,
	ShortestRouteStrategy,
	type RouteResult,
	type RoutingStrategy
} from '../routing';
import { traversal } from '../routing/testFixtures';
import { EXCLUDED_BUILDING_IDS } from '../server/BuildingCatalog';
import { listBuildings, routeController } from '../server/campus';

/* Regression: the DEM-derived slopes must change Easiest routing only, never Shortest or ADA. */

const osm = JSON.parse(readFileSync('static/data/campus-osm.json', 'utf8')) as OsmData;
const dataset = new ElevationDataset(
	JSON.parse(readFileSync('static/data/campus-elevation.json', 'utf8')) as ElevationFile
);
const transform = (derive: boolean): RawCampusData =>
	new OsmCampusTransformer({
		fallbackEntranceDistanceM: 45,
		...dataset.transformOptions(derive, derive)
	}).transform(osm).data;

const strategies = () => [
	new ShortestRouteStrategy(),
	new EasyRouteStrategy(),
	new AdaRouteStrategy()
];

describe('strategies: only Easy reads the DEM grade', () => {
	const steepDem = traversal({ distanceM: 100, demGradePercent: 20 });
	const flat = traversal({ distanceM: 100 });

	it('ADA still allows a path whose only steep grade comes from the DEM', () => {
		const ada = new AdaRouteStrategy();
		expect(ada.isTraversable(steepDem)).toBe(true);
		expect(ada.edgeCost(steepDem)).toBe(ada.edgeCost(flat));
	});

	it('ADA still blocks a path whose TAGGED grade is steeper than the ramp limit', () => {
		expect(new AdaRouteStrategy().isTraversable(traversal({ gradePercent: 12 }))).toBe(false);
	});

	it('Shortest ignores the DEM grade', () => {
		const shortest: RoutingStrategy = new ShortestRouteStrategy();
		expect(shortest.edgeCost(steepDem)).toBe(shortest.edgeCost(flat));
		expect(shortest.isTraversable(steepDem)).toBe(true);
	});

	it('Easy costs a DEM uphill more than flat, and a DEM downhill less than an uphill', () => {
		const easy = new EasyRouteStrategy();
		const down = traversal({ distanceM: 100, demGradePercent: -20 });
		expect(easy.edgeCost(steepDem)).toBeGreaterThan(easy.edgeCost(flat));
		expect(easy.edgeCost(down)).toBeLessThan(easy.edgeCost(steepDem));
	});

	it('Easy prefers a tagged grade over the DEM grade', () => {
		const easy = new EasyRouteStrategy();
		const both = traversal({ distanceM: 100, gradePercent: 2, demGradePercent: 20 });
		expect(easy.edgeCost(both)).toBe(easy.edgeCost(traversal({ distanceM: 100, gradePercent: 2 })));
	});
});

describe('real campus: the DEM slopes leave Shortest and ADA exactly as they were', () => {
	const baselineData = transform(false); // no DEM slopes at all
	const demData = transform(true); // what the app uses
	let baseline: CampusRepository;
	let withDem: CampusRepository;
	let baselineEngine: RouteEngine;
	let demEngine: RouteEngine;
	let sample: string[];

	beforeAll(async () => {
		baseline = new CampusRepository({ load: async () => structuredClone(baselineData) });
		withDem = new CampusRepository({ load: async () => structuredClone(demData) });
		await Promise.all([baseline.loadCampusData(), withDem.loadCampusData()]);
		baselineEngine = new RouteEngine(baseline.getRoutingGraph(), strategies());
		demEngine = new RouteEngine(withDem.getRoutingGraph(), strategies());
		const ids = withDem
			.getBuildings()
			.filter((b) => !EXCLUDED_BUILDING_IDS.has(b.id) && withDem.getEntrances(b.id).length > 0)
			.map((b) => b.id)
			.sort();
		const step = Math.max(1, Math.floor(ids.length / 14));
		sample = ids.filter((_, i) => i % step === 0).slice(0, 14);
	});

	const ask = (
		repo: CampusRepository,
		engine: RouteEngine,
		mode: 'shortest' | 'easy' | 'ada',
		from: string,
		to: string
	): RouteResult =>
		engine.calculateRoute({
			mode,
			origins: repo.getRoutingEntrances(from),
			destinations: repo.getRoutingEntrances(to)
		});

	function pairs(): [string, string][] {
		const out: [string, string][] = [];
		for (const a of sample) for (const b of sample) if (a < b) out.push([a, b]);
		return out;
	}

	it('keeps every path grade that Shortest and ADA read (slopePct) unchanged', () => {
		const baselineSlopes = new Map(baselineData.edges.map((e) => [e.id, e.slopePct]));
		expect(demData.edges.length).toBe(baselineData.edges.length);
		for (const edge of demData.edges) expect(edge.slopePct).toBe(baselineSlopes.get(edge.id));
		expect(demData.edges.some((e) => e.demSlopePct !== undefined)).toBe(true);
		expect(baselineData.edges.every((e) => e.demSlopePct === undefined)).toBe(true);
	});

	it('gives ADA the same grade and the same traversability on every path as before', () => {
		const ada = new AdaRouteStrategy();
		const before = new Map<string, boolean>();
		for (const node of baseline
			.getGraph()
			.getNodes()
			.map((n) => n.id)) {
			for (const t of baseline.getRoutingGraph().getNeighbors(node)) {
				before.set(`${t.edge.id}:${t.fromNodeId}`, ada.isTraversable(t));
			}
		}
		let steepDemPathsStillAllowed = 0;
		for (const node of withDem
			.getGraph()
			.getNodes()
			.map((n) => n.id)) {
			for (const t of withDem.getRoutingGraph().getNeighbors(node)) {
				const key = `${t.edge.id}:${t.fromNodeId}`;
				expect(ada.isTraversable(t)).toBe(before.get(key));
				if ((t.demGradePercent ?? 0) > 8.33 && t.gradePercent === null && ada.isTraversable(t)) {
					steepDemPathsStillAllowed++;
				}
			}
		}
		// Paths the DEM calls steeper than the ADA ramp limit exist, and ADA still allows them.
		expect(steepDemPathsStillAllowed).toBeGreaterThan(0);
	});

	it.each(['shortest', 'ada'] as const)(
		'finds identical %s routes with and without DEM slopes',
		(mode) => {
			const all = pairs();
			expect(all.length).toBeGreaterThan(50);
			for (const [from, to] of all) {
				const before = ask(baseline, baselineEngine, mode, from, to);
				const after = ask(withDem, demEngine, mode, from, to);
				expect(after.status).toBe(before.status);
				if (before.status === 'found' && after.status === 'found') {
					expect(after.route.nodeIds).toEqual(before.route.nodeIds);
					expect(after.route.totalDistanceM).toBe(before.route.totalDistanceM);
					expect(after.route.totalCost).toBe(before.route.totalCost);
				}
			}
		}
	);

	it('does change Easy routes for some pairs (the slopes do reach Easy)', () => {
		const changed = pairs().filter(([from, to]) => {
			const before = ask(baseline, baselineEngine, 'easy', from, to);
			const after = ask(withDem, demEngine, 'easy', from, to);
			return (
				before.status === 'found' &&
				after.status === 'found' &&
				before.route.nodeIds.join() !== after.route.nodeIds.join()
			);
		});
		expect(changed.length).toBeGreaterThan(0);
	});

	it('returns the same Shortest and ADA distances through the real app Controller', async () => {
		const buildings = (await listBuildings()).map((b) => b.id).sort();
		const step = Math.max(1, Math.floor(buildings.length / 8));
		const ids = buildings.filter((_, i) => i % step === 0).slice(0, 8);
		let compared = 0;
		for (const from of ids) {
			for (const to of ids) {
				if (from >= to) continue;
				for (const mode of ['shortest', 'ada'] as const) {
					const expected = ask(baseline, baselineEngine, mode, from, to);
					const actual = await routeController.processRouteRequest({
						origin: { kind: 'building', buildingId: from },
						destination: { kind: 'building', buildingId: to },
						mode
					});
					if (expected.status === 'found') {
						expect(actual.status).toBe('success');
						if (actual.status === 'success') {
							expect(actual.route.totalDistanceM).toBe(expected.route.totalDistanceM);
							compared++;
						}
					} else {
						expect(actual.status).toBe('failure');
					}
				}
			}
		}
		expect(compared).toBeGreaterThan(20);
	});
});
