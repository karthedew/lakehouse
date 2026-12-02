<script lang="ts">
	import { page } from '$app/state';
	import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import { sortHref, type Sort } from '$lib/sort';
	import ScrollRegion from './ScrollRegion.svelte';

	interface Column {
		key: string;
		label: string;
		/** A Tailwind width class for the column; the first column takes the rest. */
		width?: string;
	}

	interface Props {
		label: string;
		columns: readonly Column[];
		sort: Sort;
		children: Snippet;
	}

	let { label, columns, sort, children }: Props = $props();
</script>

<ScrollRegion label="{label} table">
	<table class="w-full min-w-160 table-fixed border-collapse text-left text-sm" aria-label={label}>
		<colgroup>
			{#each columns as column (column.key)}<col class={column.width} />{/each}
		</colgroup>
		<thead>
			<tr class="bg-app-raised">
				{#each columns as column (column.key)}
					{@const selected = sort.sort === column.key}
					<th
						scope="col"
						aria-sort={selected ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}
						class="border-r border-b border-app-line px-4 py-2 font-semibold last:border-r-0"
					>
						<a
							href={sortHref(page.url, sort, column.key)}
							aria-label="Sort by {column.label} {selected && sort.order === 'asc'
								? 'descending'
								: 'ascending'}"
							class="inline-flex scroll-m-2 items-center gap-2 text-app-fg no-underline hover:underline"
						>
							{column.label}
							{#if selected && sort.order === 'asc'}<ArrowUp size={14} aria-hidden="true" />
							{:else if selected}<ArrowDown size={14} aria-hidden="true" />
							{:else}<ArrowUpDown size={14} class="text-app-muted" aria-hidden="true" />{/if}
						</a>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>{@render children()}</tbody>
	</table>
</ScrollRegion>
