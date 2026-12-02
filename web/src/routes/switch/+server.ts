import { redirect, text } from '@sveltejs/kit';
import { getConfig, publicOrigin } from '$lib/server/config';
import { CookieJar } from '$lib/server/cookies';
import { loginPath } from '$lib/server/return-to';
import { sessionStore } from '$lib/server/sessions';
import type { RequestHandler } from './$types';

/**
 * Show another organization. A session that is signed in to it switches at once; otherwise the
 * sign-in page asks for that organization's credentials, keeping the sign-ins it has. A plain
 * form POST from the web's own pages; the origin is checked as for logout.
 */
export const POST: RequestHandler = async ({ cookies, request, url }) => {
	const config = getConfig();
	const origin = publicOrigin(config, url);
	if (request.headers.get('origin') !== origin) {
		return text('Cross-site requests are forbidden', { status: 403 });
	}
	const asked = (await request.formData()).get('organization');
	const realm = config.realms.find((known) => known === asked);
	if (realm === undefined) return text('Unknown organization', { status: 400 });

	const sessionId = new CookieJar(cookies, origin).session();
	if (sessionId !== undefined && sessionStore().switch(sessionId, realm)) {
		// Catalogs differ between organizations: start at the list of this one's.
		redirect(303, '/');
	}
	redirect(303, loginPath({ organization: realm }));
};
