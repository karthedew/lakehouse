import { randomUUID } from 'node:crypto';
import { error, json, redirect, type Cookies } from '@sveltejs/kit';
import { getConfig, publicOrigin } from './config';
import { CookieJar } from './cookies';
import { Inspector } from './inspector';
import { PolarisClient, UpstreamError } from './polaris';
import { loginPath, safeReturnTo } from './return-to';
import { sessionStore } from './sessions';

export interface GuardEvent {
	cookies: Cookies;
	locals: App.Locals;
	url: URL;
	fetch: typeof fetch;
}

const clients = new WeakMap<App.Locals, PolarisClient>();

/** The Polaris client of this request, acting as the signed-in principal. */
export function polaris(event: GuardEvent): PolarisClient {
	const existing = clients.get(event.locals);
	if (existing !== undefined) return existing;
	const config = getConfig();
	const origin = publicOrigin(config, event.url);
	const sessionId = new CookieJar(event.cookies, origin).session();
	const token = sessionId === undefined ? undefined : sessionStore().token(sessionId);
	const user = sessionId === undefined ? undefined : sessionStore().user(sessionId);
	if (token === undefined || user === undefined) endSession(event);
	const client = new PolarisClient({ config, token, realm: user.realm });
	clients.set(event.locals, client);
	return client;
}

export function inspector(): Inspector {
	return new Inspector(getConfig());
}

/** Await a read; a failure becomes the matching error page, or a new sign-in for a 401. */
export async function guarded<T>(event: GuardEvent, read: Promise<T>): Promise<T> {
	try {
		return await read;
	} catch (failure) {
		fail(event, failure);
	}
}

/** Turn an upstream failure into an error page. The upstream's own words are never shown. */
export function fail(event: GuardEvent, failure: unknown): never {
	if (!(failure instanceof UpstreamError)) {
		if (
			failure instanceof Error &&
			(failure.name === 'TimeoutError' || failure.name === 'TypeError')
		) {
			const id = log(event, failure.name, 503);
			error(503, { message: "The lakehouse service isn't responding.", id });
		}
		throw failure;
	}
	const { status } = failure;
	if (status === 401 && failure.service === 'polaris') endSession(event);
	if (status === 403) error(403, { message: "You don't have permission to see this." });
	if (status === 404) error(404, { message: "Not found, or you don't have access." });
	if (status >= 400 && status < 500) error(400, { message: 'That request is not valid.' });
	const id = log(event, failure.message, status);
	if (status === 503) error(503, { message: "The lakehouse service isn't responding.", id });
	error(500, { message: 'Something went wrong.', id });
}

/**
 * A failure as a small JSON answer for a script, never the upstream's own answer: the explorer's
 * tree fetch reads the status only.
 */
export function failureResponse(event: GuardEvent, failure: unknown): Response {
	if (!(failure instanceof UpstreamError)) throw failure;
	const { status } = failure;
	if (status === 401) {
		const jar = new CookieJar(event.cookies, publicOrigin(getConfig(), event.url));
		const sessionId = jar.session();
		if (sessionId !== undefined) {
			sessionStore().delete(sessionId);
			jar.deleteSession();
		}
		return failureJson(401, 'UNAUTHENTICATED');
	}
	if (status === 403) return failureJson(403, 'FORBIDDEN');
	if (status === 404) return failureJson(404, 'NOT_FOUND');
	if (status >= 400 && status < 500) return failureJson(400, 'BAD_REQUEST');
	log(event, failure.message, status);
	return failureJson(status === 503 ? 503 : 500, status === 503 ? 'UNAVAILABLE' : 'INTERNAL');
}

export function failureJson(status: number, code: string): Response {
	return json({ code }, { status, headers: { 'cache-control': 'private, no-store' } });
}

function endSession(event: GuardEvent): never {
	const origin = publicOrigin(getConfig(), event.url);
	const jar = new CookieJar(event.cookies, origin);
	const sessionId = jar.session();
	if (sessionId !== undefined) {
		sessionStore().delete(sessionId);
		jar.deleteSession();
	}
	redirect(
		303,
		loginPath({
			status: 'expired',
			returnTo: safeReturnTo(event.url.pathname + event.url.search, origin)
		})
	);
}

function log(event: GuardEvent, cause: string, status: number): string {
	const id = randomUUID();
	console.error('lakehouse-web upstream call failed', {
		id,
		status,
		path: event.url.pathname,
		cause
	});
	return id;
}
