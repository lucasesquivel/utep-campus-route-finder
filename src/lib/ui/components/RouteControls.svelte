<script lang="ts">
	let {
		disabled = false,
		loading = false,
		onsubmit
	}: { disabled?: boolean; loading?: boolean; onsubmit: () => void } = $props();
</script>

<button type="button" disabled={disabled || loading} onclick={onsubmit}
	>{loading ? 'Finding route…' : 'Find Route'}</button
>


<style>
	button {
		width: 100%;
		padding: 12px 16px;
		border: 1px solid #ff8200;
		border-radius: 6px;
		background: #ff8200;
		color: #041e42;
		font: inherit;
		font-size: 0.95rem;
		font-weight: 700;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	button:hover:not(:disabled) {
		background: #e87500;
		border-color: #e87500;
	}

	button:focus-visible {
		outline: 2px solid #041e42;
		outline-offset: 3px;
	}

	button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
