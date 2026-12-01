<script lang="ts">
	import CampusMap from '../lib/ui/components/CampusMap.svelte';
	import BuildingSelector from '../lib/ui/components/BuildingSelector.svelte';
	import RoutingModeSelector from '../lib/ui/components/RoutingModeSelector.svelte';
	import RouteControls from '../lib/ui/components/RouteControls.svelte';
	import RouteFeedback from '../lib/ui/components/RouteFeedback.svelte';
	import { HttpRouteService } from '../lib/ui/RouteService';
	import {
		NoRouteError,
		type Building,
		type BuildingVolume,
		type RouteMode,
		type RouteResult
	} from '../lib/ui/types';

	// Buildings come from the server (+page.server.ts), which reads the campus data.
	let { data }: { data: { buildings: Building[]; buildingVolumes: BuildingVolume[] } } = $props();
	const buildings = $derived(data.buildings);
	const buildingVolumes = $derived(data.buildingVolumes);
	const routeService = new HttpRouteService('/api/route');

	let startBuildingId = $state('');
	let destinationBuildingId = $state('');
	let mode = $state<RouteMode>('shortest');
	let route = $state<RouteResult | null>(null);
	let error = $state('');
	let loading = $state(false);
	let currentRequest: AbortController | undefined;

	const valid = $derived(
		Boolean(startBuildingId && destinationBuildingId && startBuildingId !== destinationBuildingId)
	);

	function resetRoute() {
		currentRequest?.abort();
		loading = false;
		route = null;
		error = '';
	}

	// Clear old route when the chosen inputs change.
	$effect(() => {
		void [startBuildingId, destinationBuildingId, mode];
		resetRoute();
	});

	async function submitRoute() {
		if (!valid) {
			error = 'Choose two different buildings.';
			return;
		}
		currentRequest?.abort();
		const controller = new AbortController();
		currentRequest = controller;
		loading = true;
		route = null;
		error = '';
		try {
			const result = await routeService.getRoute(
				{ startBuildingId, destinationBuildingId, mode },
				controller.signal
			);
			if (!controller.signal.aborted) route = result;
		} catch (cause) {
			if (!controller.signal.aborted) {
				error =
					cause instanceof NoRouteError
						? cause.message
						: cause instanceof Error
							? cause.message
							: 'The route could not be loaded.';
			}
		} finally {
			if (currentRequest === controller) loading = false;
		}
	}
</script>

<svelte:head>
	<title>UTEP Campus Route Finder</title>
	<meta name="description" content="Explore the UTEP campus and select a walking route." />
</svelte:head>

<div class="site">
	<header>
		<div class="brand">
			<img class="logo" src="/UTEP_Flat_Logo_Silver.svg" alt="UTEP" />
			<div>
				<h1>Campus Route Finder</h1>
				<p>Find your way around campus</p>
			</div>
		</div>
	</header>
	<main>
		<section class="panel" aria-label="Route planning controls">
			<h2>Plan your walk</h2>
			<div class="field">
				<BuildingSelector
					id="start-building"
					label="Starting building"
					{buildings}
					bind:value={startBuildingId}
				/>
			</div>
			<div class="field">
				<BuildingSelector
					id="destination-building"
					label="Destination building"
					{buildings}
					bind:value={destinationBuildingId}
				/>
			</div>
			<div class="field"><RoutingModeSelector bind:value={mode} /></div>
			{#if startBuildingId && destinationBuildingId && startBuildingId === destinationBuildingId}
				<p class="validation" role="alert">Choose two different buildings.</p>
			{/if}
			<RouteControls disabled={!valid} {loading} onsubmit={submitRoute} />
			<RouteFeedback {route} {error} {loading} />
			<p class="notice">
				    This campus route finder is a student project.
					Route and elevation information may be approximate.
					Please follow posted campus signs when navigating.
			</p>
		</section>
		<section class="map-panel" aria-label="Campus map">
			<CampusMap {buildings} {buildingVolumes} {route} />
		</section>
	</main>
</div>

<style>
	:global(:root) {
		--utep-navy: #041e42;
		--utep-orange: #ff8200;
		--utep-silver: #b1b3b3;
	}
	:global(body) {
		margin: 0;
		font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
		background: #f7f8f9;
		color: var(--utep-navy);
	}
	:global(*) {
		box-sizing: border-box;
	}
	header {
		background: var(--utep-navy);
		border-bottom: 3px solid var(--utep-orange);
		padding: 16px max(22px, calc((100vw - 1300px) / 2));
		color: white;
	}
	.brand {
		display: flex;
		gap: 16px;
		align-items: center;
	}
	.logo {
		width: 90px;
		max-height: 54px;
		height: auto;
		object-fit: contain;
		flex-shrink: 0;
	}
	h1 {
		font-size: 1.4rem;
		font-weight: 700;
		line-height: 1.2;
		margin: 0;
	}
	header p {
		margin: 4px 0 0;
		color: #e4e6e8;
		font-size: 0.88rem;
	}
	main {
		max-width: 1344px;
		margin: auto;
		display: grid;
		grid-template-columns: 355px minmax(0, 1fr);
		gap: 20px;
		padding: 24px;
	}
	.panel {
		background: white;
		border: 1px solid #e2e5e9;
		border-radius: 8px;
		padding: 24px;
		box-shadow: 0 1px 4px rgba(4, 30, 66, 0.06);
		align-self: start;
	}
	.panel h2 {
		margin: 0 0 18px;
		font-size: 1.2rem;
		font-weight: 700;
		line-height: 1.3;
		color: #041e42;
	}

	.field {
		margin-bottom: 16px;
	}	
	.notice {
		margin-top: 20px;
		padding-top: 14px;
		border-top: 1px solid #e2e5e9;
		font-size: 0.82rem;
		color: #5d6670;
		line-height: 1.6;
	}	
	.validation {
		font-size: 0.86rem;
		color: #9b2619;
	}
	.map-panel {
		min-width: 0;
	}
	@media (max-width: 800px) {
		main {
			max-width: 1344px;
			margin: auto;
			display: grid;
			grid-template-columns: 355px minmax(0, 1fr);
			gap: 20px;
			padding: 24px;
		}		
		.panel {
			width: 100%;
		}
	}
</style>
