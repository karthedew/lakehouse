/** Sorting of the browse tables: the column and order are in the page's address. */

export interface Sort {
	/** The key of the sorted column. */
	sort: string;
	order: 'asc' | 'desc';
}

/** Read a table's sort from the address; an unknown column uses the first one, ascending. */
export function readSort(url: URL, columns: readonly string[]): Sort {
	const sort = url.searchParams.get('sort');
	return {
		sort: sort !== null && columns.includes(sort) ? sort : columns[0],
		order: url.searchParams.get('order') === 'desc' ? 'desc' : 'asc'
	};
}

/** The address that sorts by `column`: ascending first, descending when it is already ascending. */
export function sortHref(url: URL, current: Sort, column: string): string {
	const target = new URL(url);
	target.searchParams.set('sort', column);
	target.searchParams.set(
		'order',
		current.sort === column && current.order === 'asc' ? 'desc' : 'asc'
	);
	return target.pathname + target.search;
}

/** A sorted copy of `rows`; rows without a value for the column come last, ties go by name. */
export function sortRows<T extends { name: string }>(
	rows: readonly T[],
	sort: Sort,
	value: (row: T, column: string) => string | null
): T[] {
	const direction = sort.order === 'asc' ? 1 : -1;
	return [...rows].sort((a, b) => {
		const left = value(a, sort.sort);
		const right = value(b, sort.sort);
		if (left === null && right !== null) return 1;
		if (left !== null && right === null) return -1;
		const compared = (left ?? '').localeCompare(right ?? '', 'en', { numeric: true });
		return compared !== 0 ? compared * direction : a.name.localeCompare(b.name, 'en');
	});
}
