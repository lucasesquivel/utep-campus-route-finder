import { listBuildings } from '../lib/server/campus';
import { listBuildingVolumes } from '../lib/server/buildingVolumes';
import type { BuildingVolume } from '../lib/ui/types';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [buildings, buildingVolumes] = await Promise.all([listBuildings(), loadBuildingVolumes()]);
	return { buildings, buildingVolumes };
};

/** 3D buildings are display only: if they fail to load, the route finder still works in 2D. */
async function loadBuildingVolumes(): Promise<BuildingVolume[]> {
	try {
		return await listBuildingVolumes();
	} catch (error) {
		console.error('3D building footprints could not be loaded', error);
		return [];
	}
}
