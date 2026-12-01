export { CampusRepository } from './CampusRepository';
export { CampusGraph } from './CampusGraph';
export { RoutingGraphAdapter } from './RoutingGraphAdapter';
export type { CampusDataSource } from './CampusDataSource';
export { StaticFileCampusDataSource } from './StaticFileCampusDataSource';
export { OsmCampusDataSource } from './OsmCampusDataSource';
export { OsmCampusTransformer } from './OsmCampusTransformer';
export { DEFAULT_WALKABLE_HIGHWAYS } from './OsmCampusTransformer';
export { CampusBoundary, type CampusBoundaryFile } from './CampusBoundary';
export { applyCorrections, type CampusCorrections } from './CampusCorrections';
export {
	ElevationDataset,
	ELEVATION_FILE_FORMAT,
	type ElevationFile,
	type SlopeIssue
} from './ElevationDataset';
export { findConnectedComponents, describeDisconnectedComponents } from './topology';
export {
	extractBuildingVolumes,
	estimateBuildingHeight,
	METERS_PER_LEVEL,
	DEFAULT_LEVELS_BY_TYPE,
	FALLBACK_LEVELS,
	type BuildingHeightEstimate
} from './BuildingVolumes';
export type {
	OsmData,
	OsmElement,
	OsmCampusTransformOptions,
	OsmTransformResult
} from './OsmCampusTransformer';
export * from './errors';
export * from './types';
