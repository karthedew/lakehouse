import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';

/** A missing or invalid setting. The message names the variable, never its value. */
export class ConfigError extends Error {
	readonly variable: string;

	constructor(variable: string, problem: string) {
		super(`${variable} ${problem}`);
		this.name = 'ConfigError';
		this.variable = variable;
	}
}

export interface Config {
	/** The public origin, e.g. `http://localhost:3000`; `null` in `vite dev`. */
	origin: string | null;
	/** The Polaris origin; the client appends `/api/catalog` and `/api/management`. */
	polarisUrl: string;
	/**
	 * The organizations people can sign in to. Each one is a Polaris realm, with its own
	 * principals, roles and catalogs; the first is the default.
	 */
	realms: string[];
	/** The Icechunk inspector origin. */
	inspectorUrl: string;
	/**
	 * Catalogs to offer when the signed-in principal may not list catalogs. Each one is shown
	 * only if Polaris lets the principal read its configuration.
	 */
	catalogs: string[];
	timeoutMs: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_TIMEOUT_MS = 600_000;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,254}$/;

/** Parse the web's settings; an empty string counts as unset. */
export function parseConfig(
	source: Record<string, string | undefined>,
	options: { dev: boolean }
): Config {
	const read = (name: string): string | undefined => {
		const value = source[name];
		return value === undefined || value === '' ? undefined : value;
	};
	const required = (name: string): string => {
		const value = read(name);
		if (value === undefined) throw new ConfigError(name, 'is required');
		return value;
	};

	return {
		origin: options.dev ? null : httpOrigin('ORIGIN', required('ORIGIN')),
		polarisUrl: httpOrigin('POLARIS_URL', required('POLARIS_URL')),
		realms: realms(read('POLARIS_REALMS') ?? read('POLARIS_REALM') ?? 'POLARIS'),
		inspectorUrl: httpOrigin('INSPECTOR_URL', required('INSPECTOR_URL')),
		catalogs: (read('LAKEHOUSE_CATALOGS') ?? '')
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean)
			.map((entry) => name('LAKEHOUSE_CATALOGS', entry)),
		timeoutMs: timeout('LAKEHOUSE_WEB_TIMEOUT_MS', read('LAKEHOUSE_WEB_TIMEOUT_MS'))
	};
}

let memo: Config | undefined;

/** The settings of this process, read from `$env/dynamic/private` at first use. */
export function getConfig(): Config {
	memo ??= parseConfig(env, { dev });
	return memo;
}

/** Forget the memoized settings so the next `getConfig()` reads the environment again. */
export function resetConfig(): void {
	memo = undefined;
}

/** The origin browsers use: `ORIGIN`, or the request's own origin in `vite dev`. */
export function publicOrigin(config: Config, url: URL): string {
	return config.origin ?? url.origin;
}

function realms(value: string): string[] {
	const list = value
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean)
		.map((entry) => name('POLARIS_REALMS', entry));
	if (list.length === 0) throw new ConfigError('POLARIS_REALMS', 'must name at least one realm');
	return [...new Set(list)];
}

function httpOrigin(variable: string, value: string): string {
	if (/\s/.test(value)) throw new ConfigError(variable, 'must not contain whitespace');
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new ConfigError(variable, 'must be an absolute http(s) URL');
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new ConfigError(variable, 'must be an absolute http(s) URL');
	}
	if (url.username || url.password) throw new ConfigError(variable, 'must not contain credentials');
	if (url.pathname !== '/' || url.search || url.hash) {
		throw new ConfigError(variable, 'must be an origin without a path, query or fragment');
	}
	return url.origin;
}

function name(variable: string, value: string): string {
	if (!NAME.test(value)) throw new ConfigError(variable, 'has an invalid name');
	return value;
}

function timeout(variable: string, value: string | undefined): number {
	if (value === undefined) return DEFAULT_TIMEOUT_MS;
	const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN;
	if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_TIMEOUT_MS) {
		throw new ConfigError(
			variable,
			`must be a whole number of milliseconds from 1 to ${MAX_TIMEOUT_MS}`
		);
	}
	return parsed;
}
