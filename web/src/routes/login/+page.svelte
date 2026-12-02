<script lang="ts">
	import {
		ArrowRight,
		CircleAlert,
		CircleCheck,
		Clock,
		Database,
		GitBranch,
		Layers,
		Lock
	} from '@lucide/svelte';
	import AuthShell from '$design/components/AuthShell.svelte';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const STATUS_COPY = {
		'signed-out': { text: "You've signed out.", icon: CircleCheck, tone: 'text-app-success' },
		expired: {
			text: 'Your session ended. Sign in again to continue.',
			icon: Clock,
			tone: 'text-brand-strong'
		}
	} as const;
	const ERROR_COPY = {
		missing: 'Enter the client ID and the client secret.',
		rejected: "Polaris didn't accept this client ID and secret.",
		unavailable: "Polaris isn't responding. Try again in a moment."
	} as const;
	const FEATURES = [
		{ icon: Database, text: 'Browse the catalogs and namespaces you can read' },
		{ icon: Layers, text: 'Open an Icechunk repository: groups, arrays and attributes' },
		{ icon: GitBranch, text: 'Switch between branches, tags and snapshots' },
		{ icon: Lock, text: 'Read-only: Polaris decides what your principal can see' }
	];
</script>

<svelte:head><title>{pageTitle('Sign in')}</title></svelte:head>

<AuthShell>
	<h1>{data.organization ? `Sign in to ${data.organization}` : 'Sign in to the lakehouse'}</h1>
	<p class="mt-2 text-sm leading-6 text-app-muted">
		Use the client ID and client secret of your Polaris principal{data.organization
			? ' in this organization.'
			: '. You are signed in to every organization that accepts them.'}{data.adding
			? ' You stay signed in to the others.'
			: ''}
	</p>

	{#if form?.error}
		<div
			role="alert"
			class="mt-6 flex items-start gap-2.5 rounded-md border border-app-danger/35 bg-app-danger/10 px-3.5 py-3 text-sm"
		>
			<CircleAlert size={17} class="mt-0.5 shrink-0 text-app-danger" aria-hidden="true" />
			<p>{ERROR_COPY[form.error]}</p>
		</div>
	{:else if data.status}
		{@const status = STATUS_COPY[data.status]}
		{@const StatusIcon = status.icon}
		<div
			role="status"
			class="mt-6 flex items-start gap-2.5 rounded-md border border-app-note-line bg-app-note px-3.5 py-3 text-sm"
		>
			<StatusIcon size={17} class={['mt-0.5 shrink-0', status.tone]} aria-hidden="true" />
			<p>{status.text}</p>
		</div>
	{/if}

	<form method="POST" class="mt-7 grid gap-4">
		<input type="hidden" name="returnTo" value={data.returnTo} />
		{#if data.organization}
			<input type="hidden" name="organization" value={data.organization} />
		{/if}
		<label class="grid gap-1.5 text-sm font-semibold">
			Client ID
			<input
				name="clientId"
				value={form?.clientId ?? ''}
				required
				autocomplete="username"
				autocapitalize="none"
				spellcheck="false"
				class="h-11 rounded-md border border-app-line-strong bg-app-card px-3 font-normal text-app-fg"
			/>
		</label>
		<label class="grid gap-1.5 text-sm font-semibold">
			Client secret
			<input
				name="clientSecret"
				type="password"
				required
				autocomplete="current-password"
				class="h-11 rounded-md border border-app-line-strong bg-app-card px-3 font-normal text-app-fg"
			/>
		</label>
		<button
			type="submit"
			class="mt-1 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md border border-transparent bg-brand px-4 text-sm font-semibold text-brand-ink transition hover:brightness-95"
			>Sign in <ArrowRight size={16} aria-hidden="true" /></button
		>
	</form>

	{#snippet aside()}
		<ul class="grid gap-4 text-sm text-on-ink/85">
			{#each FEATURES as feature (feature.text)}
				{@const Icon = feature.icon}
				<li class="flex items-center gap-3">
					<span class="grid size-8 shrink-0 place-items-center rounded-md bg-on-ink/10 text-brand"
						><Icon size={16} aria-hidden="true" /></span
					>{feature.text}
				</li>
			{/each}
		</ul>
	{/snippet}
</AuthShell>
