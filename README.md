# UTEP Campus Route Finder

A web app that finds walking routes between buildings on the University of Texas at El Paso
(UTEP) campus. Pick where you're starting, where you're going and how you want to get there.
The app draws the route on an interactive campus map and tells you how far it is and about how
long it takes to walk.

- [Using the app](#using-the-app)
- [Route options](#route-options)
- [Limitations](#limitations)
- [Running it locally](#running-it-locally)
- [For developers](#for-developers)
- [Data sources and credits](#data-sources-and-credits)

---

## Using the app

1. **Pick a starting building** from the _Starting building_ list.
2. **Pick a destination** from the _Destination building_ list. It has to be a different
   building.
3. **Choose a route preference:** _Shortest_ or _Easy_ (see
   [Route options](#route-options)).
4. Click **Find Route**.

The route appears on the map, and the panel shows its **distance** and **estimated walking
time**. If you change a building or the route preference, the old route is cleared so you can
search again.

### Map controls

- **Drag** to move the map, and **scroll or pinch** to zoom.
- The map opens in **3D**, with buildings shown as blocks. Use the **2D / 3D** button in the map
  controls to switch between the tilted 3D view and a flat top-down map.
- Hover over a building marker to see its name.

### If no route is found

You may see one of these messages:

| Message                                                                    | What it means                                                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| _Choose two different buildings._                                          | The start and destination are the same, or one is missing.                            |
| _The starting / destination building has no entrance usable in this mode._ | The app couldn't find a usable entrance to that building. Try the other route option. |
| _No route exists between these locations for the selected mode._           | The mapped paths don't connect the two buildings.                                     |

## Route options

| Option       | Best for              | How it picks a route                                                 |
| ------------ | --------------------- | -------------------------------------------------------------------- |
| **Shortest** | Getting there fastest | The shortest walking distance. Stairs are fine.                      |
| **Easy**     | A less tiring walk    | Takes a slightly longer path to cut down on stairs and steep slopes. |

## Limitations

The app is a student project and is built on public map data, so please treat its routes as a
guide, not a guarantee.

- **Not an accessibility guide.** The campus map data doesn't reliably record curb cuts, ramps,
  door widths or construction, so the app doesn't offer wheelchair-accessible routes yet. Even
  Easy routes may include stairs. For accessible routes, see UTEP's official accessibility
  resources.
- **Most building entrances are estimated.** Only a few buildings have entrances mapped in
  OpenStreetMap. For the rest, the route starts or ends at the nearest path to the building,
  which may not be an actual door.
- **Some places can't be reached.** A few small groups of paths aren't connected to the main
  campus network, and some nearby off-campus buildings are left out of the building lists.
- **3D building heights are approximate.** They're estimated from the number of floors
  recorded in OpenStreetMap.
- **Walking times are estimates** based on an average walking pace.

More detail is in [docs/campus-data-coverage.md](docs/campus-data-coverage.md) and
[docs/elevation-dataset.md](docs/elevation-dataset.md).

## Running it locally

### Requirements

- [Bun](https://bun.sh/) (used to install packages and run scripts)
- A modern web browser
- An internet connection (the map background is loaded from OpenStreetMap)

### Start the app

```sh
git clone git@github.com:lucasesquivel/utep-campus-route-finder.git
cd utep-campus-route-finder
bun install
bun run dev -- --open
```

This starts a development server and opens the app in your browser (usually at
<http://localhost:5173>). Press `Ctrl+C` in the terminal to stop it.

### Production build

```sh
bun run build     # build the app
bun run preview   # serve the build locally to try it out
```

To deploy it, you may need to install a SvelteKit
[adapter](https://svelte.dev/docs/kit/adapters) for your hosting platform. Before deploying
publicly, replace the development OpenStreetMap tile server in `src/lib/ui/MapLibreRenderer.ts`
with a tile service approved for production use.

---

## For developers

Built with [SvelteKit](https://svelte.dev/docs/kit) (Svelte 5), TypeScript,
[MapLibre GL](https://maplibre.org/) and [Bun](https://bun.sh/). Tests use
[Vitest](https://vitest.dev/).

### Scripts

| Command                  | What it does                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `bun run dev`            | Start the dev server (add `-- --open` to open a browser tab)                                        |
| `bun run build`          | Build for production                                                                                |
| `bun run preview`        | Serve the production build locally                                                                  |
| `bun run test`           | Run all tests once                                                                                  |
| `bun run test:unit`      | Run tests in watch mode                                                                             |
| `bun run check`          | Type-check the project with `svelte-check`                                                          |
| `bun run lint`           | Check formatting (Prettier) and lint (ESLint)                                                       |
| `bun run format`         | Format all files with Prettier                                                                      |
| `bun run preprocess:dem` | Rebuild elevation data from a USGS DEM (see [docs/elevation-dataset.md](docs/elevation-dataset.md)) |

Before opening a pull request, run `bun run lint`, `bun run check` and `bun run test`.

### How it works

```
Browser (Svelte UI) ──POST /api/route──▶ RouteController ──▶ RouteEngine ──▶ Route
        ▲                                        │                │
        │                                        ▼                ▼
   MapLibre map ◀──── coordinates,         CampusRepository   RoutingStrategy
                      distance, time       (OSM + elevation)  (Shortest / Easy / ADA)
```

1. The server loads the OpenStreetMap export and elevation data once, and builds a graph of
   walkable paths, buildings and entrances (`CampusGraph`).
2. The page asks `/api/route` for a route between two buildings in a given mode.
3. `RouteController` validates the request and asks `RouteEngine` for a route. The engine runs a
   Dijkstra-style search, and the selected `RoutingStrategy` decides which paths can be used and
   what each one costs.
4. The route's coordinates, distance and walking time go back to the page, which draws them
   with MapLibre.

### Route API

`POST /api/route`

```json
{ "startBuildingId": "…", "destinationBuildingId": "…", "mode": "shortest" }
```

`mode` is `shortest`, `easy` or `ada`. Responses:

> **Experimental ADA routing.** The ADA strategy (`AdaRouteStrategy`, which never uses stairs) is
> still implemented, tested and accepted by the API, but the interface hides it on purpose. The
> campus data has no verified accessibility information, so the app shouldn't present these
> routes as accessible. It will stay hidden until the data is verified.

| Status | Body                                                |
| ------ | --------------------------------------------------- |
| 200    | `{ coordinates, distanceMeters, estimatedMinutes }` |
| 400    | `{ error }`: malformed request or unknown mode      |
| 422    | `{ status: "no_route", error }`: no usable route    |
| 503    | `{ error }`: campus data hasn't loaded              |
| 500    | `{ error }`: anything else                          |

### Project structure

Code is organized by the four subsystems in the Software Design Document (SDD). Routing logic
stays out of Svelte components, and MapLibre is used only to display results.

```
src/
  routes/
    +page.svelte              # Main page (coordinates the UI)
    +page.server.ts           # Loads the building list for the page
    api/route/+server.ts      # POST /api/route
  lib/
    ui/                       # UI / Map: components, RouteService, MapLibre renderer
    controller/               # Application / Controller: RouteController
    routing/                  # Routing: RouteEngine, strategies, Route, priority queue
    campusdata/               # Campus Data: OSM transformer, CampusGraph, elevation, repository
    server/                   # Server-side wiring: data loading, building catalog, route API
    integration/              # Cross-subsystem integration tests
    shared/                   # Types and helpers used by several subsystems
scripts/
  preprocess-dem.ts           # Builds static/data/campus-elevation.json from a USGS DEM
static/data/
  campus-osm.json             # Raw OpenStreetMap export of campus
  campus-elevation.json       # Preprocessed elevations and slope checks
  campus-corrections.json     # Verified manual fixes to the OSM data
docs/                         # Data coverage, elevation dataset, test results
```

| Folder        | Subsystem                | Responsible for                                           |
| ------------- | ------------------------ | --------------------------------------------------------- |
| `ui/`         | UI / Map                 | User input, map rendering, showing routes and errors      |
| `controller/` | Application / Controller | Validating requests, coordinating Routing and Campus Data |
| `routing/`    | Routing                  | Route search, which paths are usable and what they cost   |
| `campusdata/` | Campus Data              | Campus graph, buildings, entrances, path facts (no costs) |

### Conventions

- Classes, interfaces and Svelte components use PascalCase filenames that match what they
  contain (`RouteEngine.ts`, `BuildingSelector.svelte`).
- Tests sit next to the code they test, named `*.test.ts`.
- Data flows one way: campus data → `CampusGraph` → `RouteEngine` → `Route` → map display.
- Fixes to campus data go in `static/data/campus-corrections.json` with a note on how they were
  verified. Don't edit `campus-osm.json` by hand.
- If you refresh `campus-osm.json`, rerun `bun run preprocess:dem` so the elevation data matches.

### Further documentation

- [docs/campus-data-coverage.md](docs/campus-data-coverage.md): what the campus map data covers
  and its known gaps
- [docs/elevation-dataset.md](docs/elevation-dataset.md): the USGS elevation data and how it's
  processed
- [docs/test-results/SUMMARY.md](docs/test-results/SUMMARY.md): historical test, lint and
  build results from an earlier stage of the project. They may not match the current code, so
  run the scripts above for current results.

## Data sources and credits

- Map and campus path data © [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors, available under the Open Database License (ODbL).
- Elevation data from the U.S. Geological Survey (USGS) 3D Elevation Program, one-meter DEM.

This project was built for a Software Construction course at UTEP and is not an official
university service.
