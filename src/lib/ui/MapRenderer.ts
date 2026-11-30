import type { Building, BuildingVolume, RouteResult } from './types';

/** '3d' shows a tilted map with building blocks; '2d' is the flat top-down map. */
export type MapViewMode = '2d' | '3d';

/** Visualization interface; route search is deliberately excluded. */
export interface MapRenderer {
	setBuildings(buildings: Building[]): void;
	/** Footprints with estimated heights, drawn as simple 3D blocks. */
	setBuildingVolumes(volumes: BuildingVolume[]): void;
	setViewMode(mode: MapViewMode): void;
	setRoute(route: RouteResult | null): void;
	destroy(): void;
}
