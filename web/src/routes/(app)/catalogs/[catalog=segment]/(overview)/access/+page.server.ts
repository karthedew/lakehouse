import { guarded, polaris } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

export const load = (async (event) => {
	return { roles: await guarded(event, polaris(event).catalogAccess(event.params.catalog)) };
}) satisfies PageServerLoad;
