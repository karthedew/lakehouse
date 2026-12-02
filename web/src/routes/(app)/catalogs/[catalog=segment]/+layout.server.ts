import { loadLevel } from '$lib/server/explorer';
import { guarded, polaris } from '$lib/server/guard';
import type { LayoutServerLoad } from './$types';

/**
 * Every page of a catalog: the catalogs the principal can open and the root of this catalog's
 * tree, for the explorer. A catalog the principal cannot read answers 403 here.
 */
export const load = (async (event) => {
	const client = polaris(event);
	const catalog = event.params.catalog;
	const [catalogs, root] = await Promise.all([
		guarded(event, client.catalogs()),
		guarded(event, loadLevel(client, catalog, ''))
	]);
	return { catalog, catalogs, root };
}) satisfies LayoutServerLoad;
