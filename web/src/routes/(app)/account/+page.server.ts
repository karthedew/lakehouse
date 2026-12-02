import { guarded, polaris } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

/** Who is signed in comes from the session; the catalogs show what the principal can open. */
export const load = (async (event) => {
	const user = event.locals.user!;
	return {
		expiresAt: user.expiresAt,
		signedInAt: user.signedInAt,
		catalogs: await guarded(event, polaris(event).catalogs())
	};
}) satisfies PageServerLoad;
