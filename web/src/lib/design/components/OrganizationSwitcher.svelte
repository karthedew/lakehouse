<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { Building2, Check, ChevronDown, LogIn } from '@lucide/svelte';
	import { HeaderMenu } from './header-menu.svelte';

	interface Organization {
		name: string;
		/** Whether this browser is signed in to it. */
		signedIn: boolean;
	}

	interface Props {
		/** Every organization of the lakehouse: each is a Polaris realm. */
		organizations: readonly Organization[];
		current: string;
	}

	let { organizations, current }: Props = $props();

	const menu = new HeaderMenu();
	afterNavigate(menu.close);
</script>

<svelte:window onkeydown={menu.keydown} onclick={menu.clickOutside} />

{#if organizations.length > 1}
	<details
		bind:open={menu.open}
		bind:this={menu.details}
		onfocusout={menu.focusOut}
		class="relative shrink-0"
	>
		<summary
			class="no-marker inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-md border border-app-line px-3 text-sm font-semibold text-app-fg hover:border-brand-strong"
		>
			<Building2 size={15} class="shrink-0 text-app-muted" aria-hidden="true" />
			<span class="sr-only">Organization:</span>
			<span class="max-w-40 truncate">{current}</span>
			<ChevronDown size={14} class="shrink-0 text-app-muted" aria-hidden="true" />
		</summary>
		<div
			class="absolute top-full right-0 z-50 mt-2 w-72 overflow-hidden rounded-lg border border-app-line bg-app-raised shadow-menu max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:w-auto"
		>
			<p class="m-0 border-b border-app-line px-4 py-2.5 text-xs font-semibold text-app-muted">
				Organizations
			</p>
			<!-- A plain form per organization: switching works without scripts. -->
			<ul class="m-0 grid list-none gap-0.5 p-1.5">
				{#each organizations as organization (organization.name)}
					{@const isCurrent = organization.name === current}
					<li>
						<form method="POST" action="/switch" class="m-0">
							<input type="hidden" name="organization" value={organization.name} />
							<button
								type="submit"
								disabled={isCurrent}
								aria-current={isCurrent ? 'true' : undefined}
								class={[
									'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm text-app-fg',
									isCurrent ? 'font-semibold' : 'hover:bg-app-sidebar-hover'
								]}
							>
								<span class="grid size-4 shrink-0 place-items-center">
									{#if isCurrent}<Check
											size={14}
											class="text-brand-strong"
											aria-hidden="true"
										/>{/if}
								</span>
								<span class="min-w-0 flex-1 wrap-anywhere">{organization.name}</span>
								{#if !organization.signedIn}
									<span class="inline-flex shrink-0 items-center gap-1 text-xs text-app-muted"
										><LogIn size={13} aria-hidden="true" />Sign in</span
									>
								{/if}
							</button>
						</form>
					</li>
				{/each}
			</ul>
		</div>
	</details>
{:else}
	<span
		class="hidden max-w-56 truncate rounded-md border border-app-line px-2.5 py-1 text-sm text-app-muted sm:inline"
		title="Organization (Polaris realm)">{current}</span
	>
{/if}
