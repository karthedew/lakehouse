import type { Config } from './config';
import { UpstreamError, type RepositoryAccess } from './polaris';

/** The reference a repository is read at; at most one field is set. */
export interface Ref {
	branch?: string;
	tag?: string;
	snapshot?: string;
}

export interface NamedSnapshot {
	name: string;
	snapshot: string;
}

export interface SnapshotInfo {
	id: string;
	message: string;
	writtenAt: string | null;
	metadata: Record<string, unknown>;
}

export interface RepositoryInspection {
	branches: NamedSnapshot[];
	tags: NamedSnapshot[];
	ref: { kind: 'branch' | 'tag' | 'snapshot'; name: string };
	snapshot: string;
	history: SnapshotInfo[];
	historyTruncated: boolean;
	/** The repository's own key-value metadata, outside of any snapshot. */
	metadata: Record<string, unknown>;
}

export interface ArrayNode {
	kind: 'array';
	name: string;
	shape: number[];
	dtype: string;
	chunks: number[];
	dimensions: (string | null)[] | null;
	attributes: Record<string, unknown>;
	sample?: { values?: unknown[]; index?: string; error?: string } | null;
}

export interface GroupNode {
	kind: 'group';
	name: string;
	attributes: Record<string, unknown>;
}

export interface NodesInspection {
	ref: RepositoryInspection['ref'];
	snapshot: string;
	path: string;
	group?: {
		attributes: Record<string, unknown>;
		children: (ArrayNode | GroupNode)[];
		truncated: boolean;
	};
	array?: ArrayNode;
}

/** A client of the Icechunk inspector service, which reads a repository with vended credentials. */
export class Inspector {
	readonly #config: Pick<Config, 'inspectorUrl' | 'timeoutMs'>;
	readonly #fetch: typeof fetch;

	constructor(config: Pick<Config, 'inspectorUrl' | 'timeoutMs'>, fetcher: typeof fetch = fetch) {
		this.#config = config;
		this.#fetch = fetcher;
	}

	repository(access: RepositoryAccess, ref: Ref): Promise<RepositoryInspection> {
		return this.#post('/repository', { access, ref }) as Promise<RepositoryInspection>;
	}

	nodes(access: RepositoryAccess, ref: Ref, path: string): Promise<NodesInspection> {
		return this.#post('/nodes', { access, ref, path }) as Promise<NodesInspection>;
	}

	async #post(path: string, body: unknown): Promise<unknown> {
		const response = await this.#fetch(`${this.#config.inspectorUrl}${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(this.#config.timeoutMs)
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new UpstreamError('inspector', response.status, path);
		}
		return response.json();
	}
}
