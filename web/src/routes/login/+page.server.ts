import { fail, redirect } from '@sveltejs/kit';
import { getConfig, publicOrigin } from '$lib/server/config';
import { CookieJar } from '$lib/server/cookies';
import { signIn } from '$lib/server/polaris';
import { safeReturnTo } from '$lib/server/return-to';
import { SessionError, sessionStore } from '$lib/server/sessions';
import type { Actions, PageServerLoad } from './$types';

const STATUSES = ['signed-out', 'expired'] as const;
const MAX_FIELD_LENGTH = 512;

export const load = (({ locals, url }) => {
	const returnTo = safeReturnTo(url.searchParams.get('returnTo'), publicOrigin(getConfig(), url));
	const { realms } = getConfig();
	// A signed-in visitor comes here only to sign in to one more organization.
	const asked = url.searchParams.get('organization');
	const organization = realms.find((known) => known === asked) ?? null;
	if (
		locals.user !== null &&
		(organization === null || locals.user.realms.includes(organization))
	) {
		redirect(303, returnTo);
	}
	const status = url.searchParams.get('status');
	return {
		returnTo,
		status: STATUSES.find((known) => known === status) ?? null,
		/** The organization the visitor asked for, when they asked for one. */
		organization,
		/** Whether this sign-in adds an organization to a session that has others. */
		adding: locals.user !== null
	};
}) satisfies PageServerLoad;

export const actions = {
	/** Sign in as a Polaris principal. The secret is used once and never stored. */
	default: async ({ request, cookies, url, fetch }) => {
		const config = getConfig();
		const origin = publicOrigin(config, url);
		const form = await request.formData();
		const clientId = text(form.get('clientId'));
		const clientSecret = text(form.get('clientSecret'));
		const returnTo = safeReturnTo(text(form.get('returnTo')), origin);
		// Only a configured organization: the value becomes a header of the calls to Polaris.
		// It is set when the visitor asked for one organization; otherwise any will do.
		const asked = config.realms.find((known) => known === text(form.get('organization')));
		const organization = asked ?? null;
		if (clientId === '' || clientSecret === '') {
			return fail(400, { clientId, organization, error: 'missing' as const });
		}

		// Organizations are separate Polaris realms, each with its own principals. One sign-in
		// tries the credentials in every organization and opens each that accepts them.
		const attempts = await Promise.allSettled(
			config.realms.map((realm) => signIn(config, realm, clientId, clientSecret, fetch))
		);
		const entries = attempts.flatMap((attempt, index) =>
			attempt.status === 'fulfilled' && attempt.value !== null
				? [
						{
							token: attempt.value.token,
							tokenExpiresAt: attempt.value.expiresAt,
							subject: clientId,
							name: clientId,
							realm: config.realms[index]
						}
					]
				: []
		);
		const wanted = asked === undefined ? entries[0] : entries.find(({ realm }) => realm === asked);
		if (wanted === undefined) {
			const index = asked === undefined ? -1 : config.realms.indexOf(asked);
			const failed =
				index < 0
					? attempts.some(({ status }) => status === 'rejected')
					: attempts[index].status === 'rejected';
			return failed
				? fail(503, { clientId, organization, error: 'unavailable' as const })
				: fail(401, { clientId, organization, error: 'rejected' as const });
		}

		const jar = new CookieJar(cookies, origin);
		const store = sessionStore();
		let session;
		try {
			// A browser that is signed in already keeps its other organizations. The wanted
			// organization goes in last: the session shows the one added most recently.
			let id = jar.session();
			for (const entry of [...entries.filter((entry) => entry !== wanted), wanted]) {
				session = (id === undefined ? undefined : store.add(id, entry)) ?? store.create(entry);
				id = session.id;
			}
		} catch (failure) {
			if (failure instanceof SessionError) {
				return fail(503, { clientId, organization, error: 'unavailable' as const });
			}
			throw failure;
		}
		if (session === undefined) throw new Error('no organization was signed in to');
		jar.setSession(session.id, session.maxAgeSeconds);
		redirect(303, returnTo);
	}
} satisfies Actions;

function text(value: FormDataEntryValue | null): string {
	return typeof value === 'string' && value.length <= MAX_FIELD_LENGTH ? value.trim() : '';
}
