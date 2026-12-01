import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

import { CampusBoundary, type CampusBoundaryFile } from '../campusdata/CampusBoundary';
import type { RouteMode } from '../controller/types';
import { listBuildings, routeController } from '../server/campus';
import type { Building } from '../ui/types';

/**
 * Supported campus scope on the real UTEP data, through the same loader the app uses
 * (OSM export + DEM elevations + campus-corrections.json + campus-boundary.json).
 *
 * Contract checked here: every building offered in the selector is inside the inner-campus
 * boundary and is on the connected campus path network (reachable by the Shortest route), and
 * representative routes across campus succeed in every routing mode. Full ADA reachability of
 * every building is not required: some buildings still lack a confirmed step-free entrance
 * (see docs/campus-data-coverage.md).
 */

const MODES: readonly RouteMode[] = ['shortest', 'easy', 'ada'];

/** Representative routes across the supported scope (from docs/campus-data-coverage.md). */
const REPRESENTATIVE_ROUTES: readonly [from: string, to: string][] = [
	['Old Main', 'University Library'],
	['Quinn Hall', 'University Library'],
	['Lhakhang', 'University Library'],
	['Psychology', 'Health Sciences and Nursing'],
	['Memorial Gym', 'Undergraduate Learning Center']
];

/** Neighbors and distant facilities in the map export that are outside the supported scope. */
const OUT_OF_SCOPE = [
	"McDonald's",
	'Hilton Garden Inn El Paso/University',
	'Mesa Hills Healthcare Residence',
	'Providence Memorial Hospital',
	'Traffic Control Booth 1',
	'Larry K. Durham Sports Center'
];

let buildings: Building[];
let library: Building;

beforeAll(async () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	buildings = await listBuildings();
	library = buildings.find((b) => b.name === 'University Library')!;
}, 60_000);

describe('supported campus scope (real UTEP data)', () => {
	it('offers the inner-campus buildings, including the hub used below', () => {
		expect(library).toBeDefined();
		expect(buildings.length).toBe(45);
		expect(buildings.map((b) => b.name)).toEqual(
			expect.arrayContaining([
				'Old Main',
				'Memorial Gym',
				'Holliday Hall',
				'Mike Loya Academic Services Building'
			])
		);
	});

	it('leaves out neighboring businesses and distant facilities', () => {
		const names = buildings.map((b) => b.name);
		for (const name of OUT_OF_SCOPE) expect(names).not.toContain(name);
	});

	it('only offers buildings inside the campus boundary', () => {
		const boundary = CampusBoundary.fromGeoJson(
			JSON.parse(readFileSync('static/data/campus-boundary.json', 'utf8')) as CampusBoundaryFile
		);
		for (const b of buildings) expect(boundary.contains(b.coordinates), b.name).toBe(true);
	});

	it('every offered building is on the connected campus network (Shortest route from the Library)', async () => {
		const failures: string[] = [];
		for (const b of buildings) {
			if (b.id === library.id) continue;
			const response = await routeController.processRouteRequest({
				origin: { kind: 'building', buildingId: library.id },
				destination: { kind: 'building', buildingId: b.id },
				mode: 'shortest'
			});
			if (response.status !== 'success') failures.push(`${b.name}: ${response.failure.code}`);
		}
		expect(failures).toEqual([]);
	}, 60_000);

	it('representative routes succeed in every routing mode', async () => {
		const byName = new Map(buildings.map((b) => [b.name, b.id]));
		const failures: string[] = [];
		for (const [from, to] of REPRESENTATIVE_ROUTES) {
			expect(byName.has(from), from).toBe(true);
			expect(byName.has(to), to).toBe(true);
			for (const mode of MODES) {
				const response = await routeController.processRouteRequest({
					origin: { kind: 'building', buildingId: byName.get(from)! },
					destination: { kind: 'building', buildingId: byName.get(to)! },
					mode
				});
				if (response.status !== 'success') {
					failures.push(`${from} -> ${to} (${mode}): ${response.failure.code}`);
				}
			}
		}
		expect(failures).toEqual([]);
	}, 60_000);
});
