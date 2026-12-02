import type { Config } from './config';

/** A Polaris or inspector call that did not succeed. The body is never kept. */
export class UpstreamError extends Error {
	readonly status: number;
	readonly service: 'polaris' | 'inspector';

	constructor(service: 'polaris' | 'inspector', status: number, summary: string) {
		super(`${service} ${summary}: HTTP ${status}`);
		this.name = 'UpstreamError';
		this.service = service;
		this.status = status;
	}
}

export interface SignIn {
	token: string;
	/** ISO 8601 UTC. */
	expiresAt: string;
}

export interface Repository {
	name: string;
	location: string;
	properties: Record<string, string>;
}

/** A repository root with the read-only storage configuration Polaris vended for it. */
export interface RepositoryAccess {
	location: string;
	config: Record<string, string>;
}

export interface CatalogDetails {
	type: string | null;
	baseLocation: string | null;
	storageType: string | null;
	allowedLocations: string[];
	/** ISO 8601 UTC. */
	createdAt: string | null;
}

export interface CatalogRoleAccess {
	role: string;
	/** Each grant as text, such as `TABLE_READ_DATA on namespace gps`. */
	grants: string[];
	principalRoles: string[];
}

interface Grant {
	type?: string;
	privilege?: string;
	namespace?: string[];
	tableName?: string;
	viewName?: string;
	policyName?: string;
}

export interface NamespaceContents {
	namespaces: string[][];
	repositories: string[];
	/** Iceberg tables. */
	tables: string[];
	/** Iceberg views. */
	views: string[];
	/** Generic Tables of a format other than `icechunk`. */
	genericTables: string[];
}

/** Polaris separates namespace levels with the unit separator in paths and query values. */
const LEVEL_SEPARATOR = '\u001f';
const DELEGATION_HEADER = 'Polaris-Icechunk-Repository-Access-Delegation';
const MAX_PAGES = 50;

type Fetch = typeof fetch;

interface ClientOptions {
	config: Pick<Config, 'polarisUrl' | 'timeoutMs' | 'catalogs'>;
	/** The Polaris realm the principal signed in to. */
	realm: string;
	token: string;
	fetch?: Fetch;
}

/**
 * Trade a principal's client id and secret for an access token (OAuth client credentials).
 * Returns `null` when Polaris rejects the credentials.
 */
export async function signIn(
	config: Pick<Config, 'polarisUrl' | 'timeoutMs'>,
	realm: string,
	clientId: string,
	clientSecret: string,
	fetcher: Fetch = fetch
): Promise<SignIn | null> {
	const response = await fetcher(`${config.polarisUrl}/api/catalog/v1/oauth/tokens`, {
		method: 'POST',
		headers: {
			'content-type': 'application/x-www-form-urlencoded',
			accept: 'application/json',
			'polaris-realm': realm
		},
		body: new URLSearchParams({
			grant_type: 'client_credentials',
			client_id: clientId,
			client_secret: clientSecret,
			scope: 'PRINCIPAL_ROLE:ALL'
		}),
		signal: AbortSignal.timeout(config.timeoutMs)
	});
	if (response.status === 400 || response.status === 401) return null;
	if (!response.ok) throw new UpstreamError('polaris', response.status, 'sign-in');
	const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
	if (typeof body.access_token !== 'string' || body.access_token === '') {
		throw new UpstreamError('polaris', 502, 'sign-in answered without a token');
	}
	const seconds =
		typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
	return {
		token: body.access_token,
		expiresAt: new Date(Date.now() + seconds * 1000).toISOString()
	};
}

/** A read-only Polaris client that acts as the signed-in principal. */
export class PolarisClient {
	readonly #config: ClientOptions['config'];
	readonly #token: string;
	readonly #realm: string;
	readonly #fetch: Fetch;

	constructor({ config, token, realm, fetch: fetcher = fetch }: ClientOptions) {
		this.#config = config;
		this.#realm = realm;
		this.#token = token;
		this.#fetch = fetcher;
	}

	/**
	 * The catalogs the principal can open. Listing catalogs needs a service-level privilege that
	 * ordinary principals lack; they get the configured catalogs they are allowed to read.
	 */
	async catalogs(): Promise<string[]> {
		const listed = await this.#get('/api/management/v1/catalogs', 'list catalogs', [403]);
		if (listed !== null) {
			const catalogs = (listed as { catalogs?: { name?: unknown }[] }).catalogs ?? [];
			return catalogs
				.map((catalog) => catalog.name)
				.filter((name): name is string => typeof name === 'string')
				.sort();
		}
		const visible = await Promise.all(
			this.#config.catalogs.map(async (catalog) =>
				(await this.#get(
					`/api/catalog/v1/${segment(catalog)}/namespaces`,
					'list namespaces',
					[403, 404]
				)) === null
					? null
					: catalog
			)
		);
		return visible.filter((catalog): catalog is string => catalog !== null).sort();
	}

	/** The direct children of a namespace, or the top-level namespaces of the catalog. */
	async namespaces(catalog: string, parent: readonly string[] = []): Promise<string[][]> {
		const query: Record<string, string> =
			parent.length === 0 ? {} : { parent: parent.join(LEVEL_SEPARATOR) };
		return this.#pages<string[]>(
			`/api/catalog/v1/${segment(catalog)}/namespaces`,
			'namespaces',
			'list namespaces',
			query
		);
	}

	/**
	 * Everything directly inside a namespace. Each kind needs its own list privilege; a kind the
	 * principal may not list is left out, and the call fails only when none may be listed.
	 */
	async contents(catalog: string, namespace: readonly string[]): Promise<NamespaceContents> {
		const base = `/api/catalog/v1/${segment(catalog)}/namespaces/${levels(namespace)}`;
		const polaris = `/api/catalog/polaris/v1/${segment(catalog)}/namespaces/${levels(namespace)}`;
		const names = (identifiers: { name: string }[] | null) =>
			(identifiers ?? []).map((identifier) => identifier.name).sort();
		const identifiers = (path: string, summary: string) =>
			allowed(this.#pages<{ name: string }>(path, 'identifiers', summary));
		const [namespaces, repositories, tables, views, generic] = await Promise.all([
			allowed(this.namespaces(catalog, namespace)),
			identifiers(`${polaris}/icechunk-repositories`, 'list Icechunk repositories'),
			identifiers(`${base}/tables`, 'list tables'),
			identifiers(`${base}/views`, 'list views'),
			identifiers(`${polaris}/generic-tables`, 'list generic tables')
		]);
		if ([namespaces, repositories, tables, views, generic].every((listing) => listing === null)) {
			throw new UpstreamError('polaris', 403, 'list namespace contents');
		}
		const repositoryNames = names(repositories);
		return {
			namespaces: namespaces ?? [],
			repositories: repositoryNames,
			tables: names(tables),
			views: names(views),
			// A repository is a Generic Table of the icechunk format: it is listed above.
			genericTables: names(generic).filter((name) => !repositoryNames.includes(name))
		};
	}

	/** The Icechunk repositories of a namespace; none when the principal may not list them. */
	async repositories(catalog: string, namespace: readonly string[]): Promise<string[]> {
		const listed = await allowed(
			this.#pages<{ name: string }>(
				`/api/catalog/polaris/v1/${segment(catalog)}/namespaces/${levels(namespace)}/icechunk-repositories`,
				'identifiers',
				'list Icechunk repositories'
			)
		);
		return (listed ?? []).map((identifier) => identifier.name).sort();
	}

	/**
	 * What the management API says about a catalog, or `null` when the principal may not read it
	 * there (most principals may not).
	 */
	async catalogDetails(catalog: string): Promise<CatalogDetails | null> {
		const body = (await this.#get(
			`/api/management/v1/catalogs/${segment(catalog)}`,
			'read catalog',
			[403, 404]
		)) as {
			type?: string;
			properties?: Record<string, string>;
			storageConfigInfo?: { storageType?: string; allowedLocations?: string[] };
			createTimestamp?: number;
		} | null;
		if (body === null) return null;
		return {
			type: body.type ?? null,
			baseLocation: body.properties?.['default-base-location'] ?? null,
			storageType: body.storageConfigInfo?.storageType ?? null,
			allowedLocations: body.storageConfigInfo?.allowedLocations ?? [],
			createdAt:
				typeof body.createTimestamp === 'number'
					? new Date(body.createTimestamp).toISOString()
					: null
		};
	}

	/**
	 * The catalog roles of a catalog with their grants and the principal roles that hold them, or
	 * `null` when the principal may not read the access configuration.
	 */
	async catalogAccess(catalog: string): Promise<CatalogRoleAccess[] | null> {
		const base = `/api/management/v1/catalogs/${segment(catalog)}/catalog-roles`;
		const listed = (await this.#get(base, 'list catalog roles', [403, 404])) as {
			roles?: { name: string }[];
		} | null;
		if (listed === null) return null;
		const roles = (listed.roles ?? []).map((role) => role.name).sort();
		return Promise.all(
			roles.map(async (role) => {
				const [grants, holders] = await Promise.all([
					this.#get(`${base}/${segment(role)}/grants`, 'list grants', [403, 404]),
					this.#get(`${base}/${segment(role)}/principal-roles`, 'list principal roles', [403, 404])
				]);
				return {
					role,
					grants: ((grants as { grants?: Grant[] } | null)?.grants ?? []).map(describeGrant).sort(),
					principalRoles: ((holders as { roles?: { name: string }[] } | null)?.roles ?? [])
						.map((holder) => holder.name)
						.sort()
				};
			})
		);
	}

	async repository(
		catalog: string,
		namespace: readonly string[],
		name: string
	): Promise<Repository> {
		const body = (await this.#get(
			this.#repositoryPath(catalog, namespace, name),
			'load Icechunk repository'
		)) as { repository: Repository };
		return {
			name: body.repository.name,
			location: body.repository.location,
			properties: body.repository.properties ?? {}
		};
	}

	/**
	 * Read-only storage credentials for a repository. Returns `null` when the principal may read
	 * the registration but not the data (HTTP 403), or when the storage vends no credentials.
	 */
	async access(
		catalog: string,
		namespace: readonly string[],
		name: string
	): Promise<RepositoryAccess | null> {
		const body = (await this.#get(
			`${this.#repositoryPath(catalog, namespace, name)}?access-mode=read`,
			'load Icechunk repository credentials',
			[403],
			{ [DELEGATION_HEADER]: 'vended-credentials' }
		)) as {
			'storage-access-configs'?: { prefix: string; config: Record<string, string> }[];
		} | null;
		const vended = body?.['storage-access-configs']?.[0];
		return vended === undefined ? null : { location: vended.prefix, config: vended.config };
	}

	#repositoryPath(catalog: string, namespace: readonly string[], name: string): string {
		return `/api/catalog/polaris/v1/${segment(catalog)}/namespaces/${levels(namespace)}/icechunk-repositories/${segment(name)}`;
	}

	/** Every page of a listing, following `next-page-token`. */
	async #pages<T>(
		path: string,
		key: string,
		summary: string,
		query: Record<string, string> = {}
	): Promise<T[]> {
		const items: T[] = [];
		let token: string | undefined;
		for (let page = 0; page < MAX_PAGES; page += 1) {
			const parameters = new URLSearchParams(query);
			if (token !== undefined) parameters.set('pageToken', token);
			const search = parameters.size === 0 ? '' : `?${parameters}`;
			const body = (await this.#get(`${path}${search}`, summary)) as Record<string, unknown>;
			items.push(...((body[key] as T[] | undefined) ?? []));
			const next = body['next-page-token'];
			if (typeof next !== 'string' || next === '') break;
			token = next;
		}
		return items;
	}

	/** GET a JSON document; a status in `absent` answers `null` instead of failing. */
	async #get(
		path: string,
		summary: string,
		absent: readonly number[] = [],
		headers: Record<string, string> = {}
	): Promise<unknown> {
		const response = await this.#fetch(`${this.#config.polarisUrl}${path}`, {
			headers: {
				accept: 'application/json',
				authorization: `Bearer ${this.#token}`,
				'polaris-realm': this.#realm,
				...headers
			},
			signal: AbortSignal.timeout(this.#config.timeoutMs)
		});
		if (absent.includes(response.status)) {
			await response.body?.cancel();
			return null;
		}
		if (!response.ok) {
			await response.body?.cancel();
			throw new UpstreamError('polaris', response.status, summary);
		}
		return response.json();
	}
}

function describeGrant(grant: Grant): string {
	const privilege = grant.privilege ?? 'UNKNOWN';
	const namespace = (grant.namespace ?? []).join('.');
	const leaf = grant.tableName ?? grant.viewName ?? grant.policyName;
	if (grant.type === 'catalog' || grant.type === undefined) return `${privilege} on the catalog`;
	if (leaf !== undefined) return `${privilege} on ${grant.type} ${namespace}.${leaf}`;
	return `${privilege} on ${grant.type} ${namespace}`;
}

/** The listing, or `null` when the principal may not make it (HTTP 403). */
async function allowed<T>(listing: Promise<T>): Promise<T | null> {
	try {
		return await listing;
	} catch (failure) {
		if (failure instanceof UpstreamError && failure.status === 403) return null;
		throw failure;
	}
}

function segment(value: string): string {
	return encodeURIComponent(value);
}

function levels(namespace: readonly string[]): string {
	return encodeURIComponent(namespace.join(LEVEL_SEPARATOR));
}
