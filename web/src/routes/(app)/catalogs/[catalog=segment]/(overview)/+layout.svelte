<script lang="ts">
	import { page } from '$app/state';
	import Breadcrumbs from '$design/components/Breadcrumbs.svelte';
	import CopyIdentifier from '$design/components/CopyIdentifier.svelte';
	import SectionNav from '$design/components/SectionNav.svelte';
	import { catalogPath } from '$lib/paths';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const overview = '/(app)/catalogs/[catalog=segment]/(overview)';
	const sections = $derived([
		{ label: 'Overview', href: catalogPath(data.catalog), current: page.route.id === overview },
		{
			label: 'Access',
			href: `${catalogPath(data.catalog)}/access`,
			current: page.route.id === `${overview}/access`
		}
	]);
</script>

<Breadcrumbs
	crumbs={[
		{ label: 'Catalogs', href: '/' },
		{ label: data.catalog, href: catalogPath(data.catalog), current: true }
	]}
/>
<header class="mt-3 border-b border-app-line">
	<div class="relative flex min-w-0 items-start gap-2">
		<h1 class="m-0 min-w-0 text-xl leading-8 font-semibold wrap-anywhere">{data.catalog}</h1>
		<CopyIdentifier value={data.catalog} />
	</div>
	<SectionNav label="Catalog" {sections} />
</header>

<div class="mt-6">{@render children()}</div>
