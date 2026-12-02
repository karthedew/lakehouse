import { getConfig } from '$lib/server/config';
import type { LayoutServerLoad } from './$types';

export const load = (({ locals }) => {
	// hooks.server.ts lets only signed-in requests reach this group.
	const user = locals.user!;
	return {
		user: { name: user.name, subject: user.subject, realm: user.realm },
		organizations: getConfig().realms.map((name) => ({
			name,
			signedIn: user.realms.includes(name)
		}))
	};
}) satisfies LayoutServerLoad;
