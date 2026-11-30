import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Building, BuildingVolume } from '../lib/ui/types';

const buildings: Building[] = [{ id: 'b1', name: 'Library', coordinates: [-106.5, 31.77] }];
const volumes: BuildingVolume[] = [
	{
		id: 'b1',
		name: 'Library',
		footprint: [
			[-106.5, 31.77],
			[-106.499, 31.77],
			[-106.499, 31.771],
			[-106.5, 31.77]
		],
		heightM: 17.5,
		minHeightM: 0
	}
];

const listBuildingVolumes = vi.fn<() => Promise<BuildingVolume[]>>();
vi.mock('../lib/server/campus', () => ({ listBuildings: async () => buildings }));
vi.mock('../lib/server/buildingVolumes', () => ({ listBuildingVolumes }));

const { load } = await import('./+page.server');
const callLoad = () => load({} as Parameters<typeof load>[0]);

describe('+page.server load', () => {
	beforeEach(() => {
		listBuildingVolumes.mockReset();
	});

	it('returns the selectable buildings and the 3D building volumes', async () => {
		listBuildingVolumes.mockResolvedValue(volumes);
		await expect(callLoad()).resolves.toEqual({ buildings, buildingVolumes: volumes });
	});

	it('still returns the buildings, with no 3D volumes, when the footprints fail to load', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		listBuildingVolumes.mockRejectedValue(new Error('disk read failed'));
		await expect(callLoad()).resolves.toEqual({ buildings, buildingVolumes: [] });
		expect(consoleError).toHaveBeenCalled();
		consoleError.mockRestore();
	});
});
