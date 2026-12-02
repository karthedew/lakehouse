/** The document title of a page. */
export function pageTitle(...parts: string[]): string {
	return [...parts.filter(Boolean), 'Lakehouse'].join(' · ');
}
