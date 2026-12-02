import { guarded, polaris } from '$lib/server/guard';
import { readSort, sortRows } from '$lib/sort';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	const catalogs = await guarded(event, polaris(event).catalogs());
	const sort = readSort(event.url, ['name']);
	return {
		sort,
		catalogs: sortRows(
			catalogs.map((name) => ({ name })),
			sort,
			(row) => row.name
		)
	};
}) satisfies PageServerLoad;
