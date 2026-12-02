<script lang="ts">
	import { page } from '$app/state';
	import Explorer from '$design/components/Explorer.svelte';
	import { explorerCurrent } from '$lib/explorer';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/**
	 * Where the page is in the tree. An error page stands in the catalog alone: the namespace or
	 * repository its address names may not exist.
	 */
	const current = $derived(explorerCurrent(page.error ? null : page.route.id, page.params));
	/** The root from this layout and, on namespace and repository pages, the page's trail. */
	const levels = $derived([data.root, ...(page.data.trail ?? [])]);
</script>

<!--
	The explorer follows the content, so the skip link and the keyboard reach the page first;
	from lg it is drawn in its own column on the left, where it stays in view as the page scrolls.
-->
<div class="grid gap-x-1 bg-app-sidebar p-workspace-gap lg:grid-cols-explorer">
	<div class="min-h-workspace min-w-0 rounded-card bg-app-card lg:col-start-2 lg:row-start-1">
		<div class="p-4 sm:p-6">{@render children()}</div>
	</div>
	<div class="hidden min-w-0 lg:col-start-1 lg:row-start-1 lg:block">
		{#key data.catalog}
			<Explorer catalogs={data.catalogs} catalog={data.catalog} {levels} {current} />
		{/key}
	</div>
</div>
