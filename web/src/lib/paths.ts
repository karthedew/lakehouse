/** Paths of the explorer's pages. Names are URL-encoded; namespace levels are joined by dots. */

export interface RefQuery {
	branch?: string;
	tag?: string;
	snapshot?: string;
}

export function catalogPath(catalog: string): string {
	return `/catalogs/${encodeURIComponent(catalog)}`;
}

export function namespacePath(catalog: string, namespace: readonly string[]): string {
	return `${catalogPath(catalog)}/namespaces/${namespace.map(encodeURIComponent).join('.')}`;
}

export function repositoryPath(
	catalog: string,
	namespace: readonly string[],
	repository: string,
	query: RefQuery & { path?: string; tab?: string } = {}
): string {
	const parameters = new URLSearchParams();
	for (const key of ['branch', 'tag', 'snapshot', 'path', 'tab'] as const) {
		const value = query[key];
		if (value) parameters.set(key, value);
	}
	const search = parameters.size === 0 ? '' : `?${parameters}`;
	return `${namespacePath(catalog, namespace)}/repositories/${encodeURIComponent(repository)}${search}`;
}

/** The namespace levels of a dotted route parameter. */
export function namespaceLevels(dotted: string): string[] {
	return dotted.split('.').map(decodeURIComponent);
}
