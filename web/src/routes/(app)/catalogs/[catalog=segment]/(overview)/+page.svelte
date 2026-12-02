<script lang="ts">
	import { Folder } from '@lucide/svelte';
	import EmptyState from '$design/components/EmptyState.svelte';
	import SortTable from '$design/components/SortTable.svelte';
	import { formatTimestamp } from '$lib/format';
	import { namespacePath } from '$lib/paths';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const cell = 'border-t border-app-line px-4 py-2 align-top';
</script>

<svelte:head><title>{pageTitle(data.catalog)}</title></svelte:head>

{#if data.details}
	<dl class="mb-6 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
		{#if data.details.type}
			<dt class="text-app-muted">Type</dt>
			<dd class="m-0">{data.details.type}</dd>
		{/if}
		{#if data.details.storageType}
			<dt class="text-app-muted">Storage</dt>
			<dd class="m-0">{data.details.storageType}</dd>
		{/if}
		{#if data.details.baseLocation}
			<dt class="text-app-muted">Base location</dt>
			<dd class="m-0 wrap-anywhere"><code>{data.details.baseLocation}</code></dd>
		{/if}
		{#if data.details.createdAt}
			<dt class="text-app-muted">Created</dt>
			<dd class="m-0">{formatTimestamp(data.details.createdAt)}</dd>
		{/if}
	</dl>
{/if}

<h2 class="text-sm font-semibold tracking-wide text-app-muted uppercase">Namespaces</h2>
{#if data.namespaces.length === 0}
	<div class="mt-3"><EmptyState title="This catalog has no namespaces" /></div>
{:else}
	<div class="mt-3 rounded-md border border-app-line">
		<SortTable label="Namespaces" columns={[{ key: 'name', label: 'Name' }]} sort={data.sort}>
			{#each data.namespaces as namespace (namespace.path)}
				<tr class="hover:bg-app-sidebar-hover">
					<th scope="row" class="{cell} font-normal">
						<a
							href={namespacePath(data.catalog, namespace.path.split('.'))}
							class="inline-flex items-center gap-2 font-semibold text-app-fg no-underline hover:underline"
						>
							<Folder size={16} class="shrink-0 text-brand-strong" aria-hidden="true" />
							<span class="wrap-anywhere">{namespace.name}</span>
						</a>
					</th>
				</tr>
			{/each}
		</SortTable>
	</div>
{/if}
