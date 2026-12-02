<script lang="ts">
	import { LogOut } from '@lucide/svelte';
	import { formatTimestamp } from '$lib/format';
	import { catalogPath } from '$lib/paths';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{pageTitle('Account')}</title></svelte:head>

<h1>Account</h1>
<p class="mt-2 mb-0 text-sm text-app-muted">
	How the lakehouse knows you in this browser. The website only reads.
</p>

<div class="mt-6 grid items-start gap-4 lg:grid-cols-2">
	<section
		aria-labelledby="account-identity"
		class="rounded-card border border-app-line bg-app-card p-5"
	>
		<h2 id="account-identity" class="m-0 border-0 p-0 text-base font-semibold">Signed in</h2>
		<dl class="mt-3 mb-0 grid gap-3 text-sm">
			<div>
				<dt class="text-xs font-semibold text-app-muted">Polaris client ID</dt>
				<dd class="mono m-0 wrap-anywhere">{data.user.subject}</dd>
			</div>
			<div>
				<dt class="text-xs font-semibold text-app-muted">Organization (Polaris realm)</dt>
				<dd class="m-0 wrap-anywhere">{data.user.realm}</dd>
			</div>
			<div>
				<dt class="text-xs font-semibold text-app-muted">Signed in</dt>
				<dd class="m-0">{formatTimestamp(data.signedInAt)}</dd>
			</div>
			<div>
				<dt class="text-xs font-semibold text-app-muted">Session ends</dt>
				<dd class="m-0">{formatTimestamp(data.expiresAt)}</dd>
			</div>
		</dl>
		<form method="POST" action="/logout" class="mt-4 mb-0">
			<button
				type="submit"
				class="inline-flex h-9 items-center gap-2 rounded-md border border-app-line bg-app-card px-3 text-sm font-semibold text-app-fg hover:border-app-line-strong"
				><LogOut size={15} aria-hidden="true" />Sign out</button
			>
		</form>
	</section>

	<section
		aria-labelledby="account-catalogs"
		class="rounded-card border border-app-line bg-app-card p-5"
	>
		<h2 id="account-catalogs" class="m-0 border-0 p-0 text-base font-semibold">Catalogs</h2>
		{#if data.catalogs.length === 0}
			<p class="mt-3 mb-0 text-sm">Your principal can open no catalog yet.</p>
		{:else}
			<ul class="mt-3 mb-0 grid list-none gap-1 p-0 text-sm">
				{#each data.catalogs as catalog (catalog)}
					<li><a href={catalogPath(catalog)} class="underline underline-offset-2">{catalog}</a></li>
				{/each}
			</ul>
		{/if}
		<p class="mt-3 mb-0 text-sm text-app-muted">
			Polaris has no way for a principal to list its own roles. Each catalog's Access tab shows its
			roles to principals that may read them.
		</p>
	</section>
</div>
