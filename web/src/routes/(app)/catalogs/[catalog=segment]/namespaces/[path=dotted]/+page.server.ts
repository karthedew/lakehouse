import { namespaceLevels } from '$lib/paths';
import { loadTrail } from '$lib/server/explorer';
import { guarded, polaris } from '$lib/server/guard';
import { readSort, sortRows } from '$lib/sort';
import type { PageServerLoad } from './$types';

/** How many repositories get their location looked up for the table. */
const LOCATION_LIMIT = 100;

interface Row {
	name: string;
	kind: 'Namespace' | 'Icechunk repository' | 'Iceberg table' | 'Iceberg view' | 'Generic table';
	location: string | null;
}

export const load = (async (event) => {
	const { catalog } = event.params;
	const namespace = namespaceLevels(event.params.path);
	const client = polaris(event);
	const [contents, trail] = await Promise.all([
		guarded(event, client.contents(catalog, namespace)),
		guarded(event, loadTrail(client, catalog, event.params.path))
	]);
	// A repository whose registration cannot be loaded is listed without its location.
	const locations = await Promise.all(
		contents.repositories.slice(0, LOCATION_LIMIT).map((name) =>
			client.repository(catalog, namespace, name).then(
				(repository) => repository.location,
				() => null
			)
		)
	);
	const rows: Row[] = [
		...contents.namespaces.map((levels) => ({
			name: levels[levels.length - 1],
			kind: 'Namespace' as const,
			location: null
		})),
		...contents.repositories.map((name, index) => ({
			name,
			kind: 'Icechunk repository' as const,
			location: locations[index] ?? null
		})),
		...contents.tables.map((name) => ({ name, kind: 'Iceberg table' as const, location: null })),
		...contents.views.map((name) => ({ name, kind: 'Iceberg view' as const, location: null })),
		...contents.genericTables.map((name) => ({
			name,
			kind: 'Generic table' as const,
			location: null
		}))
	];
	const sort = readSort(event.url, ['name', 'kind', 'location']);
	return {
		catalog,
		namespace,
		trail,
		sort,
		rows: sortRows(rows, sort, (row, column) =>
			column === 'kind' ? row.kind : column === 'location' ? row.location : row.name
		)
	};
}) satisfies PageServerLoad;
