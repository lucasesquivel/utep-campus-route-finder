
<script lang="ts">
	import type { RouteMode } from '../types';

	let {
		value = $bindable('shortest'),
		disabled = false
	}: { value: RouteMode; disabled?: boolean } = $props();

	const options: { value: RouteMode; label: string }[] = [
		{ value: 'shortest', label: 'Shortest' },
		{ value: 'easy', label: 'Easy' }
	];
</script>

<fieldset {disabled}>
	<legend>Route preference</legend>
	<div class="options">
		{#each options as option (option.value)}
			<label class:selected={value === option.value}>
				<input type="radio" name="route-mode" value={option.value} bind:group={value} />
				{option.label}
			</label>
		{/each}
	</div>
</fieldset>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
	}
	legend {
		font-weight: 650;
		margin-bottom: 8px;
		color: #041e42;
	}
	.options {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	label {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 9px 12px;
		border: 1px solid #b1b3b3;
		border-radius: 6px;
		cursor: pointer;
		font-size: 0.92rem;
		background: white;
		color: #041e42;
	}
	label.selected {
		background: #041e42;
		border-color: #041e42;
		color: white;
	}
	input {
		accent-color: #ff8200;
	}
</style>
