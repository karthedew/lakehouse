import { redirect, text } from '@sveltejs/kit';
import { getConfig, publicOrigin } from '$lib/server/config';
import { CookieJar } from '$lib/server/cookies';
import { loginPath } from '$lib/server/return-to';
import { sessionStore } from '$lib/server/sessions';
import type { RequestHandler } from './$types';

/**
 * A plain form POST from the web's own pages. SvelteKit checks the origin of form bodies only,
 * and only in builds, so this checks every request: a bodiless POST from another origin of the
 * same site carries the Lax session cookie too.
 */
export const POST: RequestHandler = ({ cookies, request, url }) => {
	const origin = publicOrigin(getConfig(), url);
	if (request.headers.get('origin') !== origin) {
		return text('Cross-site logout requests are forbidden', { status: 403 });
	}
	const jar = new CookieJar(cookies, origin);
	const sessionId = jar.session();
	if (sessionId !== undefined) {
		sessionStore().delete(sessionId);
		jar.deleteSession();
	}
	redirect(303, loginPath({ status: 'signed-out' }));
};
