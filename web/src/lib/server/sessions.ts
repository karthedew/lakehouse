import { randomBytes } from 'node:crypto';
import { clearInterval, setInterval } from 'node:timers';

/** What a request knows about its signed-in user: plain data, no credentials. */
export interface SessionUser {
	subject: string;
	name: string;
	/** The organization the pages show: a Polaris realm. */
	realm: string;
	/** Every organization this session is signed in to, the current one included. */
	realms: string[];
	/** ISO 8601 UTC: when the sign-in to the current organization ends. */
	expiresAt: string;
	/** ISO 8601 UTC. */
	signedInAt: string;
}

/** A completed Polaris sign-in to one organization. */
export interface NewSession {
	/** The Polaris access token. */
	token: string;
	/** ISO 8601 UTC. */
	tokenExpiresAt: string;
	subject: string;
	name: string;
	realm: string;
}

export interface CreatedSession {
	id: string;
	maxAgeSeconds: number;
}

export type SessionErrorReason = 'capacity' | 'expired';

/** A session could not be created: the store is full or the token is (nearly) expired. */
export class SessionError extends Error {
	readonly reason: SessionErrorReason;

	constructor(reason: SessionErrorReason) {
		super(
			reason === 'capacity' ? 'the session store is full' : 'the Polaris token expires too soon'
		);
		this.name = 'SessionError';
		this.reason = reason;
	}
}

export interface SessionStore {
	/** Store a new session under a fresh random id; throws `SessionError`. */
	create(session: NewSession): CreatedSession;
	/**
	 * Sign a live session in to one more organization, or again to one it has, and show it.
	 * Returns `undefined` when the session is gone; throws `SessionError` for an expiring token.
	 */
	add(id: string, session: NewSession): CreatedSession | undefined;
	/** Show another organization the session is signed in to; false when it is not. */
	switch(id: string, realm: string): boolean;
	/** The plain user view of a live session, for its current organization. */
	user(id: string): SessionUser | undefined;
	/** The Polaris token for the current organization. Only the API guard calls this. */
	token(id: string): string | undefined;
	delete(id: string): void;
	/** Drop expired sign-ins and sessions; returns how many sessions were dropped. */
	sweep(): number;
	readonly size: number;
	/** Stop the sweep timer. */
	stop(): void;
}

export interface SessionStoreOptions {
	maxPerSubject?: number;
	maxTotal?: number;
	now?: () => number;
	/** 0 disables the background sweep. */
	sweepIntervalMs?: number;
}

/** Sign-ins end this long before the Polaris token, so no request carries an expiring token. */
export const EXPIRY_MARGIN_MS = 30_000;

/** An in-memory store. Sessions are per process and die on restart. */
export function createSessionStore(options: SessionStoreOptions = {}): SessionStore {
	return new MemorySessionStore(options);
}

declare global {
	// Anchored on globalThis so that Vite's module reloads keep everyone signed in.
	var lakehouseWebSessions: SessionStore | undefined;
}

/** The store of this process. */
export function sessionStore(): SessionStore {
	globalThis.lakehouseWebSessions ??= createSessionStore({ sweepIntervalMs: 60_000 });
	return globalThis.lakehouseWebSessions;
}

/** One organization's sign-in within a session. */
interface SignIn {
	token: string;
	expiresAt: number;
	subject: string;
	name: string;
	createdAt: number;
}

interface SessionRecord {
	id: string;
	/** The subject of the first sign-in, which the per-subject limit counts. */
	owner: string;
	/** Sign-ins by organization. */
	signIns: Map<string, SignIn>;
	current: string;
}

class MemorySessionStore implements SessionStore {
	readonly #records = new Map<string, SessionRecord>();
	/** Session ids per owner, oldest first. */
	readonly #byOwner = new Map<string, string[]>();
	readonly #maxPerSubject: number;
	readonly #maxTotal: number;
	readonly #now: () => number;
	readonly #timer: ReturnType<typeof setInterval> | undefined;

	constructor({
		maxPerSubject = 10,
		maxTotal = 10_000,
		now = Date.now,
		sweepIntervalMs = 0
	}: SessionStoreOptions) {
		this.#maxPerSubject = Math.max(1, maxPerSubject);
		this.#maxTotal = maxTotal;
		this.#now = now;
		if (sweepIntervalMs > 0) {
			this.#timer = setInterval(() => this.sweep(), sweepIntervalMs);
			this.#timer.unref();
		}
	}

	get size(): number {
		return this.#records.size;
	}

	create(session: NewSession): CreatedSession {
		const signIn = this.#signIn(session);
		const owner = `${session.realm}\n${session.subject}`;
		let owned = this.#owned(owner);
		while (owned.length >= this.#maxPerSubject) {
			this.delete(owned[0]);
			owned = this.#owned(owner);
		}
		if (this.#records.size >= this.#maxTotal) this.sweep();
		if (this.#records.size >= this.#maxTotal) throw new SessionError('capacity');

		let id = randomBytes(32).toString('base64url');
		while (this.#records.has(id)) id = randomBytes(32).toString('base64url');
		const record: SessionRecord = {
			id,
			owner,
			signIns: new Map([[session.realm, signIn]]),
			current: session.realm
		};
		this.#records.set(id, record);
		this.#byOwner.set(owner, [...this.#owned(owner), id]);
		return { id, maxAgeSeconds: this.#maxAge(record) };
	}

	add(id: string, session: NewSession): CreatedSession | undefined {
		const signIn = this.#signIn(session);
		const record = this.#live(id);
		if (record === undefined) return undefined;
		record.signIns.set(session.realm, signIn);
		record.current = session.realm;
		return { id, maxAgeSeconds: this.#maxAge(record) };
	}

	switch(id: string, realm: string): boolean {
		const record = this.#live(id);
		if (record === undefined || !record.signIns.has(realm)) return false;
		record.current = realm;
		return true;
	}

	user(id: string): SessionUser | undefined {
		const record = this.#live(id);
		if (record === undefined) return undefined;
		const signIn = record.signIns.get(record.current)!;
		return {
			subject: signIn.subject,
			name: signIn.name,
			realm: record.current,
			realms: [...record.signIns.keys()],
			expiresAt: new Date(signIn.expiresAt).toISOString(),
			signedInAt: new Date(signIn.createdAt).toISOString()
		};
	}

	token(id: string): string | undefined {
		const record = this.#live(id);
		return record?.signIns.get(record.current)?.token;
	}

	delete(id: string): void {
		const record = this.#records.get(id);
		if (record === undefined) return;
		this.#records.delete(id);
		const remaining = this.#owned(record.owner).filter((owned) => owned !== id);
		if (remaining.length === 0) this.#byOwner.delete(record.owner);
		else this.#byOwner.set(record.owner, remaining);
	}

	sweep(): number {
		let dropped = 0;
		for (const record of [...this.#records.values()]) {
			if (this.#live(record.id) === undefined) dropped += 1;
		}
		return dropped;
	}

	stop(): void {
		if (this.#timer !== undefined) clearInterval(this.#timer);
	}

	#signIn(session: NewSession): SignIn {
		const now = this.#now();
		const expiresAt = Date.parse(session.tokenExpiresAt) - EXPIRY_MARGIN_MS;
		if (!Number.isFinite(expiresAt) || expiresAt <= now) throw new SessionError('expired');
		return {
			token: session.token,
			expiresAt,
			subject: session.subject,
			name: session.name,
			createdAt: now
		};
	}

	/** The cookie lasts as long as the longest sign-in of the session. */
	#maxAge(record: SessionRecord): number {
		const latest = Math.max(...[...record.signIns.values()].map(({ expiresAt }) => expiresAt));
		return Math.max(1, Math.floor((latest - this.#now()) / 1000));
	}

	#owned(owner: string): string[] {
		return this.#byOwner.get(owner) ?? [];
	}

	/**
	 * The session with its expired sign-ins removed. When the current organization's sign-in
	 * ended, the session shows another one it still has; with none left, it is deleted.
	 */
	#live(id: string): SessionRecord | undefined {
		const record = this.#records.get(id);
		if (record === undefined) return undefined;
		const now = this.#now();
		for (const [realm, signIn] of [...record.signIns]) {
			if (signIn.expiresAt <= now) record.signIns.delete(realm);
		}
		if (record.signIns.size === 0) {
			this.delete(id);
			return undefined;
		}
		if (!record.signIns.has(record.current)) {
			record.current = record.signIns.keys().next().value!;
		}
		return record;
	}
}
