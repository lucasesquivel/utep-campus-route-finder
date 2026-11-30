import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { extractBuildingVolumes } from '../campusdata/BuildingVolumes';
import type { OsmData } from '../campusdata/OsmCampusTransformer';
import type { BuildingVolume } from '../ui/types';

const OSM_FILE = 'static/data/campus-osm.json';

let cached: Promise<BuildingVolume[]> | undefined;

/**
 * Every OSM building footprint with an estimated height, for the map's 3D layer. Includes
 * unnamed and non-selectable buildings. Read once and cached; a failed read is retried on the
 * next call.
 */
export function listBuildingVolumes(): Promise<BuildingVolume[]> {
	cached ??= loadBuildingVolumes().catch((error: unknown) => {
		cached = undefined;
		throw error;
	});
	return cached;
}

async function loadBuildingVolumes(): Promise<BuildingVolume[]> {
	const raw = await readFile(path.resolve(process.cwd(), OSM_FILE), 'utf8');
	return extractBuildingVolumes(JSON.parse(raw) as OsmData).map((volume) => ({
		id: volume.id,
		...(volume.name ? { name: volume.name } : {}),
		footprint: volume.footprint.map(([lng, lat]) => [lng, lat]),
		heightM: volume.heightM,
		minHeightM: volume.minHeightM
	}));
}
