import { error } from '@sveltejs/kit';
import { namespaceLevels } from '$lib/paths';
import { loadTrail } from '$lib/server/explorer';
import { fail, guarded, inspector, polaris } from '$lib/server/guard';
import type { NodesInspection, Ref, RepositoryInspection } from '$lib/server/inspector';
import { UpstreamError } from '$lib/server/polaris';
import type { PageServerLoad } from './$types';

/** Why the contents of a registered repository cannot be shown. */
type Unavailable = 'no-data-access' | 'not-initialized';

const MAX_PARAMETER_LENGTH = 1024;

export const load = (async (event) => {
	const { catalog, repository: name } = event.params;
	const namespace = namespaceLevels(event.params.path);
	const client = polaris(event);
	const ref = selectedRef(event.url);
	const path = parameter(event.url, 'path') ?? '';

	const [repository, access, trail] = await guarded(
		event,
		Promise.all([
			client.repository(catalog, namespace, name),
			client.access(catalog, namespace, name),
			loadTrail(client, catalog, event.params.path)
		])
	);
	const base = { catalog, namespace, repository, ref, path, trail, tab: selectedTab(event.url) };
	if (access === null) {
		return { ...base, unavailable: 'no-data-access' as Unavailable, inspection: null, nodes: null };
	}

	let inspection: RepositoryInspection;
	let nodes: NodesInspection;
	try {
		[inspection, nodes] = await Promise.all([
			inspector().repository(access, ref),
			inspector().nodes(access, ref, path)
		]);
	} catch (failure) {
		if (failure instanceof UpstreamError && failure.service === 'inspector') {
			// Nothing was written at the registered location yet, or the reference or path is gone.
			if (failure.status === 404 && isDefault(ref, path)) {
				return {
					...base,
					unavailable: 'not-initialized' as Unavailable,
					inspection: null,
					nodes: null
				};
			}
			if (failure.status === 404)
				error(404, { message: 'That branch, tag, snapshot or path does not exist.' });
			if (failure.status === 422) error(400, { message: 'That request is not valid.' });
		}
		fail(event, failure);
	}
	return { ...base, unavailable: null, inspection, nodes };
}) satisfies PageServerLoad;

const TABS = ['contents', 'attributes', 'history', 'metadata'] as const;

/** The tab of the body; an unknown one shows the contents. */
function selectedTab(url: URL): (typeof TABS)[number] {
	const tab = url.searchParams.get('tab');
	return TABS.find((known) => known === tab) ?? 'contents';
}

function selectedRef(url: URL): Ref {
	const ref: Ref = {};
	for (const key of ['branch', 'tag', 'snapshot'] as const) {
		const value = parameter(url, key);
		if (value !== undefined) ref[key] = value;
	}
	if (Object.keys(ref).length > 1)
		error(400, { message: 'Select only one of branch, tag and snapshot.' });
	return ref;
}

function parameter(url: URL, key: string): string | undefined {
	const value = url.searchParams.get(key);
	if (value === null || value === '') return undefined;
	if (value.length > MAX_PARAMETER_LENGTH) error(400, { message: 'That request is not valid.' });
	return value;
}

function isDefault(ref: Ref, path: string): boolean {
	return Object.keys(ref).length === 0 && path === '';
}
