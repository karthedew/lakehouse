<script lang="ts">
	import AttributeValue from './AttributeValue.svelte';

	interface Props {
		label: string;
		attributes: Record<string, unknown>;
	}

	let { label, attributes }: Props = $props();

	const entries = $derived(Object.entries(attributes).sort(([a], [b]) => a.localeCompare(b)));
</script>

<div class="overflow-x-auto rounded-md border border-app-line">
	<table class="w-full border-collapse text-sm" aria-label={label}>
		<thead>
			<tr class="bg-app-raised text-left">
				<th scope="col" class="w-64 border-b border-app-line px-4 py-2 font-semibold">Attribute</th>
				<th scope="col" class="border-b border-app-line px-4 py-2 font-semibold">Value</th>
			</tr>
		</thead>
		<tbody>
			{#each entries as [key, value] (key)}
				<tr>
					<th
						scope="row"
						class="border-t border-app-line px-4 py-2.5 text-left align-top font-medium wrap-anywhere"
						>{key}</th
					>
					<td class="border-t border-app-line px-4 py-2.5 align-top">
						<AttributeValue {value} />
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
