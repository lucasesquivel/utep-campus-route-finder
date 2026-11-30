import { describe, expect, it } from 'vitest';
import { listBuildingVolumes } from './buildingVolumes';
import { listBuildings } from './campus';

describe('listBuildingVolumes', () => {
	it('lists every OSM footprint as a UI building volume', async () => {
		const volumes = await listBuildingVolumes();
		expect(volumes).toHaveLength(105);
		for (const volume of volumes) {
			expect(volume).not.toHaveProperty('heightSource');
			expect(volume.footprint.length).toBeGreaterThanOrEqual(4);
			expect(volume.footprint[0]).toEqual(volume.footprint[volume.footprint.length - 1]);
			expect(volume.heightM).toBeGreaterThan(volume.minHeightM);
		}
	});

	it('reads the OSM file once and reuses the result', () => {
		expect(listBuildingVolumes()).toBe(listBuildingVolumes());
	});

	it('has a block for every selectable building, so the map can tint them', async () => {
		const [volumes, buildings] = await Promise.all([listBuildingVolumes(), listBuildings()]);
		const volumeIds = new Set(volumes.map((v) => v.id));
		expect(buildings.length).toBeGreaterThan(0);
		expect(buildings.filter((b) => !volumeIds.has(b.id))).toEqual([]);
	});
});
