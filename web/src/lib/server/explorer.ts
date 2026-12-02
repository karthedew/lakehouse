import { explorerLevel, pathPrefixes, type ExplorerLevel, type TrailLevel } from '../explorer';
import type { PolarisClient } from './polaris';
import { UpstreamError } from './polaris';

/**
 * One level of the explorer's tree: the namespaces directly under `parent` (dotted, empty for
 * the catalog root) and, in a namespace, its Icechunk repositories.
 */
export async function loadLevel(
	client: PolarisClient,
	catalog: string,
	parent: string
): Promise<ExplorerLevel> {
	const namespace = parent === '' ? [] : parent.split('.');
	const [namespaces, repositories] = await Promise.all([
		client.namespaces(catalog, namespace),
		parent === '' ? [] : client.repositories(catalog, namespace)
	]);
	return explorerLevel(catalog, parent, namespaces, repositories);
}

/**
 * The levels on the way to a namespace, from its first segment down to itself, for the explorer
 * to open. A level that cannot be loaded is failed, so the page still renders; an ended session
 * is not swallowed.
 */
export async function loadTrail(
	client: PolarisClient,
	catalog: string,
	path: string
): Promise<TrailLevel[]> {
	return Promise.all(
		pathPrefixes(path).map(async (prefix): Promise<TrailLevel> => {
			try {
				return await loadLevel(client, catalog, prefix);
			} catch (failure) {
				if (failure instanceof UpstreamError && failure.status !== 401) {
					return { parent: prefix, failed: true };
				}
				throw failure;
			}
		})
	);
}
