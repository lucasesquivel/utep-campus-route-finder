/** UI-side contracts. Confirm final request/response shapes with the Controller team. */
export type RouteMode = 'shortest' | 'easy' | 'ada';
export type LngLat = [longitude: number, latitude: number];

export interface Building {
	id: string;
	name: string;
	coordinates: LngLat;
}

/** A building footprint drawn as a 3D block. Heights are estimates, in meters above ground. */
export interface BuildingVolume {
	id: string;
	name?: string;
	/** Closed outline ring in [longitude, latitude] order. */
	footprint: LngLat[];
	heightM: number;
	minHeightM: number;
}

export interface RouteRequest {
	startBuildingId: string;
	destinationBuildingId: string;
	mode: RouteMode;
}

export interface RouteResult {
	/** Ordered [longitude, latitude] points along the walking route. */
	coordinates: LngLat[];
	distanceMeters?: number;
	estimatedMinutes?: number;
	instructions?: string[];
}

export class NoRouteError extends Error {
	constructor(message = 'No walking route is available for these selections.') {
		super(message);
		this.name = 'NoRouteError';
	}
}
