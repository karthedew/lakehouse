<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { Check, ChevronDown, GitBranch, GitCommitHorizontal, Tag } from '@lucide/svelte';
	import { HeaderMenu } from './header-menu.svelte';

	interface Named {
		name: string;
		snapshot: string;
	}

	interface Props {
		branches: readonly Named[];
		tags: readonly Named[];
		/** The reference the page shows. */
		selected: { kind: 'branch' | 'tag' | 'snapshot'; name: string };
		/** The address that shows a branch or tag. */
		href: (kind: 'branch' | 'tag', name: string) => string;
	}

	let { branches, tags, selected, href }: Props = $props();

	const menu = new HeaderMenu();
	afterNavigate(menu.close);

	/** Typed text narrows both lists; filtering needs scripts, the full lists do not. */
	let filter = $state('');
	const matches = (list: readonly Named[]) =>
		list.filter(({ name }) => name.toLowerCase().includes(filter.trim().toLowerCase()));
	const shownBranches = $derived(matches(branches));
	const shownTags = $derived(matches(tags));
	const SelectedIcon = $derived(
		selected.kind === 'branch' ? GitBranch : selected.kind === 'tag' ? Tag : GitCommitHorizontal
	);
</script>

<svelte:window onkeydown={menu.keydown} onclick={menu.clickOutside} />

{#snippet group(kind: 'branch' | 'tag', title: string, list: readonly Named[])}
	<p class="m-0 px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-app-muted uppercase">
		{title}
	</p>
	{#if list.length === 0}
		<p class="m-0 px-3 py-1.5 text-sm text-app-muted">
			{filter.trim() === '' ? 'None' : 'No match'}
		</p>
	{:else}
		<ul class="m-0 list-none p-0">
			{#each list as item (item.name)}
				{@const current = selected.kind === kind && selected.name === item.name}
				<li>
					<a
						href={href(kind, item.name)}
						aria-current={current ? 'true' : undefined}
						class={[
							'flex items-center gap-2 px-3 py-1.5 text-sm no-underline hover:bg-app-sidebar-hover',
							current ? 'font-semibold text-app-fg' : 'text-app-fg'
						]}
					>
						<span class="grid size-4 shrink-0 place-items-center">
							{#if current}<Check size={14} class="text-brand-strong" aria-hidden="true" />{/if}
						</span>
						<span class="min-w-0 flex-1 wrap-anywhere">{item.name}</span>
						<code class="shrink-0 text-xs text-app-muted">{item.snapshot.slice(0, 8)}</code>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<details
	bind:open={menu.open}
	bind:this={menu.details}
	onfocusout={menu.focusOut}
	class="relative inline-block"
>
	<summary
		class="no-marker inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-md border border-app-line-strong bg-app-card px-3 text-sm font-semibold text-app-fg hover:border-brand-strong"
	>
		<SelectedIcon size={15} class="shrink-0 text-app-muted" aria-hidden="true" />
		<span class="sr-only">Switch branch or tag. Current {selected.kind}:</span>
		<span class="max-w-64 truncate"
			>{selected.kind === 'snapshot' ? selected.name.slice(0, 12) : selected.name}</span
		>
		<ChevronDown size={14} class="shrink-0 text-app-muted" aria-hidden="true" />
	</summary>
	<div
		class="absolute top-full left-0 z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-app-line bg-app-raised shadow-menu"
	>
		<div class="border-b border-app-line p-2">
			<label class="sr-only" for="ref-filter">Filter branches and tags</label>
			<input
				id="ref-filter"
				type="search"
				bind:value={filter}
				placeholder="Search branches and tags"
				autocomplete="off"
				spellcheck="false"
				class="h-9 w-full rounded-md border border-app-line bg-app-card px-3 text-sm text-app-fg"
			/>
		</div>
		<div class="max-h-80 overflow-y-auto pb-2">
			{@render group('branch', 'Branches', shownBranches)}
			{@render group('tag', 'Tags', shownTags)}
		</div>
	</div>
</details>
