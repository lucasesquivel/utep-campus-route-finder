import * as maplibregl from 'maplibre-gl';
import type {
	ExpressionSpecification,
	GeoJSONSource,
	IControl,
	Map as MapLibreMap,
	Marker
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { MapRenderer, MapViewMode } from './MapRenderer';
import type { Building, BuildingVolume, RouteResult } from './types';

const ROUTE_SOURCE = 'selected-walking-route';
const ROUTE_LAYER = 'selected-walking-route-line';
const BUILDINGS_3D_SOURCE = 'campus-buildings-3d';
const BUILDINGS_3D_LAYER = 'campus-buildings-3d-extrusion';
const UTEP_CENTER: [number, number] = [-106.504, 31.771];

/** Camera tilt for the 3D view, in degrees (MapLibre allows up to 60 by default). */
const PITCH_3D = 50;
/** Buildings that appear in the start/destination selectors. */
const CAMPUS_BUILDING_COLOR = '#8aa6cc';
const OTHER_BUILDING_COLOR = '#d3cfc8';

maplibregl.setWorkerUrl(workerUrl);

/** MapLibre is for display only. It never computes a path. */
export class MapLibreRenderer implements MapRenderer {
	readonly map: MapLibreMap;
	private markers: Marker[] = [];
	private pendingRoute: RouteResult | null = null;
	private buildingVolumes: BuildingVolume[] = [];
	private campusBuildingIds: string[] = [];
	private viewMode: MapViewMode = '3d';
	private readonly viewModeControl: ViewModeControl;
	private ready = false;

	constructor(container: HTMLElement) {
		this.map = new maplibregl.Map({
			container,
			center: UTEP_CENTER,
			zoom: 15.5,
			pitch: PITCH_3D,
			// Smooths the edges of the 3D building blocks.
			canvasContextAttributes: { antialias: true },
			// Public OSM raster tiles for development only. Use a team-approved tile
			// service in production and comply with its attribution/usage policies.
			style: {
				version: 8,
				sources: {
					osm: {
						type: 'raster',
						tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
						tileSize: 256,
						attribution: '© OpenStreetMap contributors'
					}
				},
				layers: [{ id: 'osm-base', type: 'raster', source: 'osm' }]
			}
		});
		this.map.addControl(new maplibregl.NavigationControl(), 'top-right');
		this.viewModeControl = new ViewModeControl(() =>
			this.setViewMode(this.viewMode === '3d' ? '2d' : '3d')
		);
		this.map.addControl(this.viewModeControl, 'top-right');
		this.viewModeControl.update(this.viewMode);

		this.map.on('load', () => {
			// Added before the route so the route line is always drawn on top of the buildings.
			this.map.addSource(BUILDINGS_3D_SOURCE, {
				type: 'geojson',
				data: this.buildingFeatures()
			});
			this.map.addLayer({
				id: BUILDINGS_3D_LAYER,
				type: 'fill-extrusion',
				source: BUILDINGS_3D_SOURCE,
				minzoom: 14,
				layout: { visibility: this.viewMode === '3d' ? 'visible' : 'none' },
				paint: {
					'fill-extrusion-color': this.buildingColor(),
					'fill-extrusion-height': ['get', 'heightM'],
					'fill-extrusion-base': ['get', 'minHeightM'],
					// Fade in while zooming toward campus instead of popping in at minzoom.
					'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 0.9]
				}
			});
			this.map.addSource(ROUTE_SOURCE, {
				type: 'geojson',
				data: this.routeFeature(null)
			});
			this.map.addLayer({
				id: ROUTE_LAYER,
				type: 'line',
				source: ROUTE_SOURCE,
				paint: { 'line-color': '#f47721', 'line-width': 6, 'line-opacity': 0.95 },
				layout: { 'line-join': 'round', 'line-cap': 'round' }
			});
			this.ready = true;
			this.setRoute(this.pendingRoute);
		});
	}

	setBuildings(buildings: Building[]): void {
		for (const marker of this.markers) marker.remove();
		this.markers = buildings.map((building) => {
			const el = document.createElement('button');
			el.type = 'button';
			el.className = 'campus-marker';
			el.title = building.name;
			el.setAttribute('aria-label', building.name);
			el.textContent = '●';
			const marker = new maplibregl.Marker({ element: el })
				.setLngLat(building.coordinates)
				.setPopup(new maplibregl.Popup({ offset: 18 }).setText(building.name))
				.addTo(this.map);
			return marker;
		});
		this.campusBuildingIds = buildings.map((building) => building.id);
		if (this.ready) {
			this.map.setPaintProperty(BUILDINGS_3D_LAYER, 'fill-extrusion-color', this.buildingColor());
		}
	}

	setBuildingVolumes(volumes: BuildingVolume[]): void {
		this.buildingVolumes = volumes;
		if (!this.ready) return;
		(this.map.getSource(BUILDINGS_3D_SOURCE) as GeoJSONSource).setData(this.buildingFeatures());
	}

	/** '3d' tilts the camera and shows building blocks; '2d' is the flat top-down map. */
	setViewMode(mode: MapViewMode): void {
		this.viewMode = mode;
		this.viewModeControl.update(mode);
		if (this.ready) {
			this.map.setLayoutProperty(
				BUILDINGS_3D_LAYER,
				'visibility',
				mode === '3d' ? 'visible' : 'none'
			);
		}
		this.map.easeTo({ pitch: mode === '3d' ? PITCH_3D : 0, duration: 600 });
	}

	setRoute(route: RouteResult | null): void {
		this.pendingRoute = route;
		if (!this.ready) return;
		(this.map.getSource(ROUTE_SOURCE) as GeoJSONSource).setData(this.routeFeature(route));
		if (route) {
			const bounds = new maplibregl.LngLatBounds(route.coordinates[0], route.coordinates[0]);
			for (const coord of route.coordinates) bounds.extend(coord);
			this.map.fitBounds(bounds, { padding: 75, maxZoom: 17, duration: 600 });
		}
	}

	private buildingColor(): ExpressionSpecification {
		return [
			'case',
			['in', ['get', 'id'], ['literal', this.campusBuildingIds]],
			CAMPUS_BUILDING_COLOR,
			OTHER_BUILDING_COLOR
		];
	}

	private buildingFeatures(): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
		return {
			type: 'FeatureCollection',
			features: this.buildingVolumes.map((volume) => ({
				type: 'Feature',
				properties: {
					id: volume.id,
					name: volume.name ?? '',
					heightM: volume.heightM,
					minHeightM: volume.minHeightM
				},
				geometry: { type: 'Polygon', coordinates: [volume.footprint] }
			}))
		};
	}

	private routeFeature(route: RouteResult | null): GeoJSON.FeatureCollection<GeoJSON.LineString> {
		return {
			type: 'FeatureCollection',
			features: route
				? [
						{
							type: 'Feature',
							properties: {},
							geometry: { type: 'LineString', coordinates: route.coordinates }
						}
					]
				: []
		};
	}

	destroy(): void {
		for (const marker of this.markers) marker.remove();
		this.map.remove();
	}
}

/** Map button that switches between the 3D and flat 2D views. Its label names the other view. */
class ViewModeControl implements IControl {
	private readonly container: HTMLDivElement;
	private readonly button: HTMLButtonElement;

	constructor(onToggle: () => void) {
		this.container = document.createElement('div');
		this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
		this.button = document.createElement('button');
		this.button.type = 'button';
		this.button.className = 'campus-view-toggle';
		this.button.addEventListener('click', onToggle);
		this.container.append(this.button);
	}

	onAdd(): HTMLElement {
		return this.container;
	}

	onRemove(): void {
		this.container.remove();
	}

	update(mode: MapViewMode): void {
		const label = mode === '3d' ? 'Switch to flat 2D map' : 'Show 3D buildings';
		this.button.textContent = mode === '3d' ? '2D' : '3D';
		this.button.title = label;
		this.button.setAttribute('aria-label', label);
	}
}
