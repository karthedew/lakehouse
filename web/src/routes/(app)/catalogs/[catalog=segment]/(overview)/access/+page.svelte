<script lang="ts">
	import Callout from '$design/components/Callout.svelte';
	import EmptyState from '$design/components/EmptyState.svelte';
	import { pageTitle } from '$lib/title';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{pageTitle('Access', data.catalog)}</title></svelte:head>

<p class="m-0 text-sm text-app-muted">
	Polaris grants privileges to catalog roles. A principal gets them through a principal role that
	holds the catalog role.
</p>

{#if data.roles === null}
	<div class="mt-5">
		<Callout>
			Your principal may not read this catalog's access configuration. A catalog administrator can.
		</Callout>
	</div>
{:else if data.roles.length === 0}
	<div class="mt-5"><EmptyState title="This catalog has no catalog roles" /></div>
{:else}
	<ul class="mt-5 grid list-none gap-3 p-0">
		{#each data.roles as role (role.role)}
			<li class="rounded-lg border border-app-line p-4 text-sm">
				<h2 class="m-0 border-0 p-0 text-base font-semibold wrap-anywhere">{role.role}</h2>
				<p class="mt-2 mb-0 text-app-muted">
					Held by:
					{#if role.principalRoles.length === 0}
						no principal role
					{:else}
						{#each role.principalRoles as holder, index (holder)}{index > 0 ? ', ' : ''}<code
								>{holder}</code
							>{/each}
					{/if}
				</p>
				{#if role.grants.length === 0}
					<p class="mt-2 mb-0 text-app-muted">No grants.</p>
				{:else}
					<ul class="mt-2 mb-0 grid list-none gap-1 p-0">
						{#each role.grants as grant (grant)}
							<li class="wrap-anywhere"><code>{grant}</code></li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
