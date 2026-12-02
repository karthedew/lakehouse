import type { Cookies } from '@sveltejs/kit';
import { getConfig, publicOrigin } from './config';

export const SESSION_COOKIE = 'lakehouse_session';
export type CookieOptions = Parameters<Cookies['set']>[2];

/** Whether cookies for `origin` are `Secure` (and therefore `__Host-` prefixed). */
export function isSecureOrigin(origin: string): boolean {
	return origin.startsWith('https:');
}

/** The cookie name for `origin`: `__Host-` prefixed on https. */
export function cookieName(base: string, origin: string): string {
	return isSecureOrigin(origin) ? `__Host-${base}` : base;
}

/**
 * Options for every set and delete. `secure` is always explicit: SvelteKit's default would mark
 * cookies `Secure` on `http://127.0.0.1`, where browsers then drop them.
 */
export function cookieOptions(
	origin: string,
	{ httpOnly = true, maxAge }: { httpOnly?: boolean; maxAge?: number } = {}
): CookieOptions {
	const options: CookieOptions = {
		path: '/',
		httpOnly,
		sameSite: 'lax',
		secure: isSecureOrigin(origin)
	};
	if (maxAge !== undefined) options.maxAge = maxAge;
	return options;
}

/** The cookie jar of a request, for the public origin. */
export function requestCookies(event: { cookies: Cookies; url: URL }): CookieJar {
	return new CookieJar(event.cookies, publicOrigin(getConfig(), event.url));
}

/** The web's cookies for one request, named and configured for the public origin. */
export class CookieJar {
	readonly #cookies: Cookies;
	readonly #origin: string;

	constructor(cookies: Cookies, origin: string) {
		this.#cookies = cookies;
		this.#origin = origin;
	}

	get(base: string): string | undefined {
		return this.#cookies.get(cookieName(base, this.#origin));
	}

	set(base: string, value: string, maxAgeSeconds: number, httpOnly = true): void {
		this.#cookies.set(
			cookieName(base, this.#origin),
			value,
			cookieOptions(this.#origin, { httpOnly, maxAge: maxAgeSeconds })
		);
	}

	delete(base: string, httpOnly = true): void {
		this.#cookies.delete(cookieName(base, this.#origin), cookieOptions(this.#origin, { httpOnly }));
	}

	session(): string | undefined {
		return this.get(SESSION_COOKIE);
	}

	setSession(id: string, maxAgeSeconds: number): void {
		this.set(SESSION_COOKIE, id, maxAgeSeconds);
	}

	deleteSession(): void {
		this.delete(SESSION_COOKIE);
	}

	/**
	 * The `set-cookie` value that deletes the session cookie, for an answer `handle` returns
	 * without `resolve()`: SvelteKit adds this request's cookie writes only to answers from
	 * `resolve()` and to thrown redirects.
	 */
	sessionDeletionHeader(): string {
		return this.#cookies.serialize(
			cookieName(SESSION_COOKIE, this.#origin),
			'',
			cookieOptions(this.#origin, { maxAge: 0 })
		);
	}
}
