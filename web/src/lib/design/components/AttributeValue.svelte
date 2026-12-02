<script lang="ts">
	import { attributeView, LIST_PREVIEW } from '$lib/attributes';
	import Self from './AttributeValue.svelte';

	interface Props {
		value: unknown;
		/** How deep this value is nested; deep values are shown as compact JSON. */
		depth?: number;
	}

	let { value, depth = 0 }: Props = $props();

	const MAX_DEPTH = 3;
	const view = $derived(attributeView(value));
</script>

{#if view.kind === 'empty'}
	<span class="text-app-muted">—</span>
{:else if view.kind === 'text'}
	{#if view.code}<code>{view.text}</code>{:else}<span class="wrap-anywhere">{view.text}</span>{/if}
{:else if view.kind === 'block'}
	<pre
		class="m-0 max-h-72 overflow-auto rounded-md bg-app-code p-3 text-xs whitespace-pre-wrap">{view.text}</pre>
{:else if view.kind === 'list'}
	{#snippet chips(items: string[])}
		{#each items as item, index (index)}
			<code class="rounded-sm bg-app-code px-1.5 py-0.5 text-xs break-all">{item}</code>
		{/each}
	{/snippet}
	<div class="flex flex-wrap items-center gap-1">
		{@render chips(view.items.slice(0, LIST_PREVIEW))}
	</div>
	{#if view.hidden > 0}
		<details class="mt-1.5">
			<summary class="cursor-pointer text-xs font-semibold text-brand-strong"
				>Show all {view.items.length} values</summary
			>
			<div class="mt-1.5 flex flex-wrap items-center gap-1">
				{@render chips(view.items.slice(LIST_PREVIEW))}
			</div>
		</details>
	{/if}
{:else if depth >= MAX_DEPTH}
	<code class="text-xs break-all">{JSON.stringify(value)}</code>
{:else}
	<dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
		{#each view.fields as [key, field] (key)}
			<dt class="text-app-muted">{key}</dt>
			<dd class="m-0 min-w-0"><Self value={field} depth={depth + 1} /></dd>
		{/each}
	</dl>
{/if}
