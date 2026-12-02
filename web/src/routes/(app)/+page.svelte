<script lang="ts">
	import { Database } from '@lucide/svelte';
	import EmptyState from '$design/components/EmptyState.svelte';
	import SortTable from '$design/components/SortTable.svelte';
	import { catalogPath } from '$lib/paths';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{pageTitle('Catalogs')}</title></svelte:head>

<h1 class="text-2xl font-semibold">Catalogs</h1>
<p class="mt-1 text-sm text-app-muted">The Polaris catalogs your principal can read.</p>

{#if data.catalogs.length === 0}
	<div class="mt-6">
		<EmptyState
			title="No catalogs to show"
			detail="Your principal has no access to a catalog yet. Ask a catalog administrator for a role."
		/>
	</div>
{:else}
	<div class="mt-6 rounded-md border border-app-line">
		<SortTable label="Catalogs" columns={[{ key: 'name', label: 'Name' }]} sort={data.sort}>
			{#each data.catalogs as catalog (catalog.name)}
				<tr class="hover:bg-app-sidebar-hover">
					<th scope="row" class="border-t border-app-line px-4 py-2 font-normal">
						<a
							href={catalogPath(catalog.name)}
							class="inline-flex items-center gap-2 font-semibold text-app-fg no-underline hover:underline"
						>
							<Database size={16} class="shrink-0 text-brand-strong" aria-hidden="true" />
							<span class="wrap-anywhere">{catalog.name}</span>
						</a>
					</th>
				</tr>
			{/each}
		</SortTable>
	</div>
{/if}
