<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/title';
</script>

<svelte:head><title>{pageTitle(String(page.status))}</title></svelte:head>

<p class="text-sm font-semibold text-app-muted">Error {page.status}</p>
<h1 class="mt-2 text-xl font-semibold">{page.error?.message ?? 'Something went wrong.'}</h1>
{#if page.error?.id}
	<p class="mt-3 text-sm text-app-muted">Reference: <code>{page.error.id}</code></p>
{/if}
<p class="mt-5">
	<a href="/" class="font-semibold text-app-fg underline underline-offset-2">Back to the catalogs</a
	>
</p>
