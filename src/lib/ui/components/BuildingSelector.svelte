<script lang="ts">
	import type { Building } from '../types';
	let {
		id,
		label,
		buildings,
		value = $bindable(''),
		disabled = false
	}: {
		id: string;
		label: string;
		buildings: Building[];
		value: string;
		disabled?: boolean;
	} = $props();
</script>

<label for={id}>{label}</label>
<select {id} bind:value {disabled}>
	<option value="">Select a building</option>
	{#each buildings as building (building.id)}
		<option value={building.id}>{building.name}</option>
	{/each}
</select>

<style>
	label {
		display: block;
		font-weight: 600;
		font-size: 0.92rem;
		color: #041e42;
		margin-bottom: 7px;
	}

	select {
		display: block;
		width: 100%;
		padding: 11px 12px;
		border: 1px solid #b1b3b3;
		border-radius: 6px;
		background: white;
		color: #041e42;
		font: inherit;
		font-size: 0.92rem;
		cursor: pointer;
		transition: border-color 0.15s ease;
	}

	select:hover {
		border-color: #041e42;
	}

	select:focus-visible {
		outline: 2px solid #ff8200;
		outline-offset: 2px;
	}

	select:disabled {
		background: #f2f3f4;
		color: #666;
		cursor: not-allowed;
	}
</style>