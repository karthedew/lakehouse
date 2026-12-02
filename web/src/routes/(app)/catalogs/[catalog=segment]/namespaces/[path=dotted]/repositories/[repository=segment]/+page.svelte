<script lang="ts">
	import { Box, ChevronRight, Folder, House } from '@lucide/svelte';
	import AttributeTable from '$design/components/AttributeTable.svelte';
	import AttributeValue from '$design/components/AttributeValue.svelte';
	import Badge from '$design/components/Badge.svelte';
	import Breadcrumbs from '$design/components/Breadcrumbs.svelte';
	import Callout from '$design/components/Callout.svelte';
	import CopyText from '$design/components/CopyText.svelte';
	import EmptyState from '$design/components/EmptyState.svelte';
	import RefSelector from '$design/components/RefSelector.svelte';
	import SectionNav from '$design/components/SectionNav.svelte';
	import { formatCount, formatTimestamp } from '$lib/format';
	import { catalogPath, namespacePath, repositoryPath, type RefQuery } from '$lib/paths';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const crumbs = $derived([
		{ label: 'Catalogs', href: '/' },
		{ label: data.catalog, href: catalogPath(data.catalog) },
		...data.namespace.map((level, index) => ({
			label: level,
			href: namespacePath(data.catalog, data.namespace.slice(0, index + 1))
		})),
		{
			label: data.repository.name,
			href: repositoryPath(data.catalog, data.namespace, data.repository.name),
			current: true
		}
	]);

	/** The reference the links of this page keep: the one in the address, if any. */
	const current = $derived<RefQuery>(data.ref);
	const here = (query: RefQuery & { path?: string; tab?: string }) =>
		repositoryPath(data.catalog, data.namespace, data.repository.name, query);

	/** The groups on the way to the shown path. */
	const pathLevels = $derived(
		data.path === ''
			? []
			: data.path.split('/').map((name, index, all) => ({
					name,
					path: all.slice(0, index + 1).join('/')
				}))
	);
	const properties = $derived(Object.entries(data.repository.properties).sort());
	const selected = $derived(data.inspection?.ref);
	/** The group or array at the shown path: its attributes fill the Attributes tab. */
	const node = $derived(data.nodes?.array ?? data.nodes?.group);
	const attributeCount = $derived(node ? Object.keys(node.attributes).length : 0);
	const metadataCount = $derived(Object.keys(data.inspection?.metadata ?? {}).length);
	const nodeName = $derived(pathLevels.at(-1)?.name ?? 'the repository root');

	const tabs = $derived([
		{
			label: 'Contents',
			href: here({ ...current, path: data.path }),
			current: data.tab === 'contents'
		},
		{
			label: 'Attributes',
			href: here({ ...current, path: data.path, tab: 'attributes' }),
			current: data.tab === 'attributes',
			count: attributeCount
		},
		{
			label: 'History',
			href: here({ ...current, path: data.path, tab: 'history' }),
			current: data.tab === 'history',
			count: data.inspection?.history.length
		},
		{
			label: 'Metadata',
			href: here({ ...current, path: data.path, tab: 'metadata' }),
			current: data.tab === 'metadata',
			count: metadataCount
		}
	]);

	function shape(values: readonly number[]): string {
		return values.length === 0 ? 'scalar' : values.map((value) => formatCount(value)).join(' × ');
	}

	function dimensions(names: readonly (string | null)[] | null): string {
		return names?.map((name) => name ?? '—').join(', ') ?? '';
	}

	function isRecord(value: unknown): value is Record<string, unknown> {
		return typeof value === 'object' && value !== null && !Array.isArray(value);
	}

	/** A short text that tells one record from the next: its path, name or id, if it has one. */
	function recordLabel(value: unknown): string {
		if (!isRecord(value)) return '';
		for (const key of ['path', 'name', 'id', 'file_id']) {
			const field = value[key];
			if (typeof field === 'string' || typeof field === 'number') return String(field);
		}
		return '';
	}

	const cell = 'border-t border-app-line px-4 py-2 align-top';
</script>

<svelte:head
	><title>{pageTitle(data.repository.name, data.namespace.join('.'), data.catalog)}</title
	></svelte:head
>

<Breadcrumbs {crumbs} />
<div class="mt-3 flex flex-wrap items-center gap-3">
	<h1 class="m-0 text-2xl font-semibold wrap-anywhere">{data.repository.name}</h1>
	<Badge tone="accent">Icechunk</Badge>
</div>
<div class="mt-2 text-sm text-app-muted">
	<CopyText label="Copy the repository location" value={data.repository.location} />
</div>

{#if properties.length > 0}
	<dl class="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
		{#each properties as [key, value] (key)}
			<dt class="text-app-muted">{key}</dt>
			<dd class="m-0 wrap-anywhere">{value}</dd>
		{/each}
	</dl>
{/if}

{#if data.unavailable === 'no-data-access'}
	<div class="mt-6">
		<Callout kind="warn">
			You can see this registration, but your principal may not read its data. Ask for the
			<code>TABLE_READ_DATA</code> privilege to explore its contents.
		</Callout>
	</div>
{:else if data.unavailable === 'not-initialized'}
	<div class="mt-6">
		<Callout>
			This repository is registered in the catalog, but no Icechunk repository was written at its
			location yet.
		</Callout>
	</div>
{:else if data.inspection && data.nodes && selected}
	<!-- The reference and the place in the hierarchy apply to every tab below. -->
	<div class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
		<RefSelector
			branches={data.inspection.branches}
			tags={data.inspection.tags}
			{selected}
			href={(kind, name) => here({ [kind]: name, path: data.path, tab: data.tab })}
		/>
		<nav
			aria-label="Path in the repository"
			class="flex min-w-0 flex-wrap items-center gap-1 text-sm"
		>
			<a
				href={here({ ...current, tab: data.tab })}
				aria-label="Repository root"
				class="grid size-7 place-items-center rounded-md text-app-muted hover:bg-app-sidebar-hover hover:text-app-fg"
				><House size={15} aria-hidden="true" /></a
			>
			{#each pathLevels as level, index (level.path)}
				<ChevronRight size={14} class="shrink-0 text-app-muted" aria-hidden="true" />
				<a
					href={here({ ...current, path: level.path, tab: data.tab })}
					aria-current={index === pathLevels.length - 1 ? 'page' : undefined}
					class={[
						'wrap-anywhere no-underline hover:underline',
						index === pathLevels.length - 1 ? 'font-semibold text-app-fg' : 'text-app-muted'
					]}>{level.name}</a
				>
			{/each}
		</nav>
	</div>
	<p class="mt-2 mb-0 text-xs text-app-muted">
		Snapshot <code>{data.inspection.snapshot}</code>
	</p>

	<div class="border-b border-app-line">
		<SectionNav label="Repository" sections={tabs} />
	</div>

	<div class="mt-6">
		{#if data.tab === 'contents'}
			{#if data.nodes.array}
				{@const array = data.nodes.array}
				<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					{#each [['Shape', shape(array.shape)], ['Data type', array.dtype], ['Chunks', shape(array.chunks)], ['Dimensions', dimensions(array.dimensions) || '—']] as [label, value] (label)}
						<div class="rounded-lg border border-app-line px-4 py-3">
							<p class="m-0 text-xs font-semibold text-app-muted">{label}</p>
							<p class="m-0 mt-1 text-sm font-semibold wrap-anywhere tabular-nums">{value}</p>
						</div>
					{/each}
				</div>

				<h2 class="mt-8 mb-0 border-0 p-0 text-base font-semibold">Sample values</h2>
				{#if array.sample?.values}
					<p class="mt-1 mb-0 text-sm text-app-muted">The {array.sample.index}.</p>
					{#if array.sample.values.some(isRecord)}
						<!-- Records, such as JSON documents stored as text: one card each. -->
						<div class="mt-3 grid gap-2">
							{#each array.sample.values as value, index (index)}
								<details open={index === 0} class="rounded-md border border-app-line">
									<summary
										class="cursor-pointer px-4 py-2.5 text-sm font-semibold hover:bg-app-sidebar-hover"
									>
										Record {index}
										{#if recordLabel(value)}<span class="ml-2 font-normal text-app-muted"
												>{recordLabel(value)}</span
											>{/if}
									</summary>
									<div class="border-t border-app-line px-4 py-3 text-sm">
										<AttributeValue {value} />
									</div>
								</details>
							{/each}
						</div>
					{:else}
						<div class="mt-3 max-w-3xl overflow-x-auto rounded-md border border-app-line">
							<table class="w-full border-collapse text-sm" aria-label="Sample values">
								<thead>
									<tr class="bg-app-raised text-left">
										<th scope="col" class="w-24 border-b border-app-line px-4 py-2 font-semibold"
											>Index</th
										>
										<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold"
											>Value</th
										>
									</tr>
								</thead>
								<tbody>
									{#each array.sample.values as value, index (index)}
										<tr>
											<td class="{cell} text-app-muted tabular-nums">{index}</td>
											<td class="{cell} tabular-nums"><AttributeValue {value} /></td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				{:else if array.sample?.error}
					<p class="mt-1 mb-0 text-sm text-app-muted">
						A sample could not be read: {array.sample.error}
					</p>
				{:else}
					<p class="mt-1 mb-0 text-sm text-app-muted">This array is empty.</p>
				{/if}
			{:else if data.nodes.group}
				{@const group = data.nodes.group}
				{#if group.children.length === 0}
					<EmptyState title="This group is empty" />
				{:else}
					<div class="overflow-x-auto rounded-md border border-app-line">
						<table class="w-full border-collapse text-sm" aria-label="Contents of {nodeName}">
							<thead>
								<tr class="bg-app-raised text-left">
									<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold">Name</th>
									<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold">Type</th>
									<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold">Shape</th
									>
									<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold"
										>Data type</th
									>
									<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold"
										>Dimensions</th
									>
								</tr>
							</thead>
							<tbody>
								{#each group.children as child (child.name)}
									{@const childPath = data.path === '' ? child.name : `${data.path}/${child.name}`}
									<tr class="hover:bg-app-sidebar-hover">
										<th scope="row" class="{cell} text-left font-normal">
											<a
												href={here({ ...current, path: childPath })}
												class="inline-flex items-center gap-2 font-semibold text-app-fg no-underline hover:underline"
											>
												{#if child.kind === 'group'}
													<Folder size={16} class="shrink-0 text-brand-strong" aria-hidden="true" />
												{:else}
													<Box size={16} class="shrink-0 text-app-muted" aria-hidden="true" />
												{/if}
												<span class="wrap-anywhere">{child.name}</span>
											</a>
										</th>
										{#if child.kind === 'array'}
											<td class={cell}>Array</td>
											<td class="{cell} tabular-nums">{shape(child.shape)}</td>
											<td class={cell}><code>{child.dtype}</code></td>
											<td class={cell}>{dimensions(child.dimensions)}</td>
										{:else}
											<td class={cell}>Group</td>
											<td class="{cell} text-app-muted" colspan="3"></td>
										{/if}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					{#if group.truncated}
						<p class="mt-2 mb-0 text-sm text-app-muted">
							Only the first entries of this group are shown.
						</p>
					{/if}
				{/if}
			{/if}
		{:else if data.tab === 'attributes'}
			<p class="m-0 text-sm text-app-muted">
				Attributes of {data.nodes.array ? 'the array' : 'the group'}
				<strong class="text-app-fg">{nodeName}</strong>.
			</p>
			{#if node && attributeCount > 0}
				<div class="mt-4">
					<AttributeTable label="Attributes of {nodeName}" attributes={node.attributes} />
				</div>
			{:else}
				<div class="mt-4"><EmptyState title="No attributes here" /></div>
			{/if}
		{:else if data.tab === 'metadata'}
			<p class="m-0 text-sm text-app-muted">
				Icechunk keeps this metadata for the repository as a whole. It is not part of any snapshot,
				so it is the same on every branch and tag.
			</p>
			{#if metadataCount > 0}
				<div class="mt-4">
					<AttributeTable label="Repository metadata" attributes={data.inspection.metadata} />
				</div>
			{:else}
				<div class="mt-4"><EmptyState title="No repository metadata is set" /></div>
			{/if}
		{:else}
			<p class="m-0 text-sm text-app-muted">
				The snapshots that lead to the one shown, newest first. Select one to see the repository as
				it was.
			</p>
			<ol class="mt-4 list-none border-l border-app-line p-0 pl-5">
				{#each data.inspection.history as snapshot (snapshot.id)}
					{@const shown = snapshot.id === data.inspection.snapshot}
					<li class="relative pb-5 last:pb-0">
						<span
							class={[
								'absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2',
								shown ? 'border-brand-strong bg-brand-strong' : 'border-app-line-strong bg-app-card'
							]}
							aria-hidden="true"
						></span>
						<p class="m-0 text-sm font-semibold wrap-anywhere">
							{snapshot.message || '(no message)'}
							{#if shown}<Badge tone="ok">Shown</Badge>{/if}
						</p>
						<p class="m-0 mt-1 text-sm text-app-muted">
							<a
								href={here({ snapshot: snapshot.id, path: data.path })}
								class="text-app-fg underline underline-offset-2"><code>{snapshot.id}</code></a
							>
							{#if snapshot.writtenAt}· {formatTimestamp(snapshot.writtenAt)}{/if}
						</p>
						{#if Object.keys(snapshot.metadata).length > 0}
							<div class="mt-2 max-w-3xl text-sm"><AttributeValue value={snapshot.metadata} /></div>
						{/if}
					</li>
				{/each}
			</ol>
			{#if data.inspection.historyTruncated}
				<p class="mt-3 mb-0 text-sm text-app-muted">Only the most recent snapshots are shown.</p>
			{/if}
		{/if}
	</div>
{/if}
