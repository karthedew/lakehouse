import { guarded, polaris } from '$lib/server/guard';
import { readSort, sortRows } from '$lib/sort';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const { catalog } = event.params;
	const client = polaris(event);
	const { root } = await event.parent();
	const sort = readSort(event.url, ['name']);
	return {
		sort,
		namespaces: sortRows(root.namespaces, sort, (row) => row.name),
		details: await guarded(event, client.catalogDetails(catalog))
	};
}) satisfies PageServerLoad;
