<script lang="ts">
	import { Boxes, Folder, Table } from '@lucide/svelte';
	import Badge from '$design/components/Badge.svelte';
	import Breadcrumbs from '$design/components/Breadcrumbs.svelte';
	import EmptyState from '$design/components/EmptyState.svelte';
	import SortTable from '$design/components/SortTable.svelte';
	import { catalogPath, namespacePath, repositoryPath } from '$lib/paths';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const crumbs = $derived([
		{ label: 'Catalogs', href: '/' },
		{ label: data.catalog, href: catalogPath(data.catalog) },
		...data.namespace.map((level, index) => ({
			label: level,
			href: namespacePath(data.catalog, data.namespace.slice(0, index + 1)),
			current: index === data.namespace.length - 1
		}))
	]);
	const columns = [
		{ key: 'name', label: 'Name' },
		{ key: 'kind', label: 'Kind', width: 'w-48' },
		{ key: 'location', label: 'Location', width: 'w-2/5' }
	];
	const cell = 'border-t border-app-line px-4 py-2 align-top';

	/** Where a row leads; other kinds of table are listed, not opened. */
	function href(row: (typeof data.rows)[number]): string | null {
		if (row.kind === 'Namespace') return namespacePath(data.catalog, [...data.namespace, row.name]);
		if (row.kind === 'Icechunk repository') {
			return repositoryPath(data.catalog, data.namespace, row.name);
		}
		return null;
	}
</script>

<svelte:head><title>{pageTitle(data.namespace.join('.'), data.catalog)}</title></svelte:head>

<Breadcrumbs {crumbs} />
<h1 class="mt-3 text-2xl font-semibold wrap-anywhere">{data.namespace.at(-1)}</h1>

{#if data.rows.length === 0}
	<div class="mt-6"><EmptyState title="This namespace is empty" /></div>
{:else}
	<div class="mt-6 rounded-md border border-app-line">
		<SortTable label="Contents of {data.namespace.join('.')}" {columns} sort={data.sort}>
			{#each data.rows as row (row.kind + row.name)}
				{@const target = href(row)}
				<tr class="hover:bg-app-sidebar-hover">
					<th scope="row" class="{cell} font-normal">
						<span class="inline-flex min-w-0 items-center gap-2">
							{#if row.kind === 'Namespace'}
								<Folder size={16} class="shrink-0 text-brand-strong" aria-hidden="true" />
							{:else if row.kind === 'Icechunk repository'}
								<Boxes size={16} class="shrink-0 text-brand-strong" aria-hidden="true" />
							{:else}
								<Table size={16} class="shrink-0 text-app-muted" aria-hidden="true" />
							{/if}
							{#if target}
								<a
									href={target}
									class="font-semibold wrap-anywhere text-app-fg no-underline hover:underline"
									>{row.name}</a
								>
							{:else}
								<span class="wrap-anywhere">{row.name}</span>
							{/if}
						</span>
					</th>
					<td class={cell}
						><Badge tone={row.kind === 'Icechunk repository' ? 'accent' : 'neutral'}
							>{row.kind}</Badge
						></td
					>
					<td class="{cell} wrap-anywhere text-app-muted"
						>{#if row.location}<code>{row.location}</code>{/if}</td
					>
				</tr>
			{/each}
		</SortTable>
	</div>
{/if}
