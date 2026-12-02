import { describe, expect, it } from 'vitest';
import { createSessionStore, SessionError, type NewSession } from './sessions';

const HOUR = 3_600_000;

function signIn(realm: string, now: number, overrides: Partial<NewSession> = {}): NewSession {
	return {
		token: `token-${realm}`,
		tokenExpiresAt: new Date(now + HOUR).toISOString(),
		subject: 'client-1',
		name: 'client-1',
		realm,
		...overrides
	};
}

describe('session store', () => {
	it('keeps one sign-in per organization and shows the last one signed in to', () => {
		const now = 1_000_000;
		const store = createSessionStore({ now: () => now });
		const { id } = store.create(signIn('Nebula', now));
		store.add(id, signIn('Raw', now));

		expect(store.user(id)).toMatchObject({ realm: 'Raw', realms: ['Nebula', 'Raw'] });
		expect(store.token(id)).toBe('token-Raw');
	});

	it('switches only to an organization the session is signed in to', () => {
		const now = 1_000_000;
		const store = createSessionStore({ now: () => now });
		const { id } = store.create(signIn('Nebula', now));
		store.add(id, signIn('Raw', now));

		expect(store.switch(id, 'Nebula')).toBe(true);
		expect(store.token(id)).toBe('token-Nebula');
		expect(store.switch(id, 'Elsewhere')).toBe(false);
		expect(store.user(id)?.realm).toBe('Nebula');
	});

	it('falls back to another organization when the current sign-in ends, then ends', () => {
		let now = 1_000_000;
		const store = createSessionStore({ now: () => now });
		const { id } = store.create(signIn('Nebula', now));
		store.add(id, signIn('Raw', now, { tokenExpiresAt: new Date(now + HOUR / 2).toISOString() }));

		now += HOUR / 2;
		expect(store.user(id)).toMatchObject({ realm: 'Nebula', realms: ['Nebula'] });
		now += HOUR;
		expect(store.user(id)).toBeUndefined();
		expect(store.size).toBe(0);
	});

	it('refuses a token that is about to expire and a sign-in to a session that is gone', () => {
		const now = 1_000_000;
		const store = createSessionStore({ now: () => now });
		expect(() =>
			store.create(signIn('Nebula', now, { tokenExpiresAt: new Date(now + 1000).toISOString() }))
		).toThrow(SessionError);
		expect(store.add('missing', signIn('Raw', now))).toBeUndefined();
	});

	it('drops the oldest session of a subject beyond its limit', () => {
		const now = 1_000_000;
		const store = createSessionStore({ now: () => now, maxPerSubject: 2 });
		const first = store.create(signIn('Nebula', now));
		store.create(signIn('Nebula', now));
		store.create(signIn('Nebula', now));

		expect(store.user(first.id)).toBeUndefined();
		expect(store.size).toBe(2);
	});
});
