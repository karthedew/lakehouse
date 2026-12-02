/**
 * How a value is shown: as text, a block of long or multi-line text, a list or nested fields.
 */
export type AttributeView =
	| { kind: 'empty' }
	| { kind: 'text'; text: string; code: boolean }
	| { kind: 'block'; text: string }
	| { kind: 'list'; items: string[]; hidden: number }
	| { kind: 'fields'; fields: [string, unknown][] };

/** Lists longer than this are shortened, with the rest behind "show all". */
export const LIST_PREVIEW = 8;

/** Text longer than this, or with line breaks, is shown as a scrolling block. */
export const BLOCK_LENGTH = 240;

/**
 * Describe an attribute value for display. Scalars become text; an array of scalars becomes a
 * list of values, shortened when long; anything nested becomes named fields shown recursively.
 */
export function attributeView(value: unknown, preview = LIST_PREVIEW): AttributeView {
	if (value === null || value === undefined || value === '') return { kind: 'empty' };
	if (typeof value === 'string') {
		return value.includes('\n') || value.length > BLOCK_LENGTH
			? { kind: 'block', text: value }
			: { kind: 'text', text: value, code: false };
	}
	if (typeof value === 'number' || typeof value === 'boolean') {
		return { kind: 'text', text: String(value), code: true };
	}
	if (Array.isArray(value)) {
		if (value.length === 0) return { kind: 'empty' };
		if (value.every(isScalar)) {
			const items = value.map((item) => (item === null ? '—' : String(item)));
			return { kind: 'list', items, hidden: Math.max(0, items.length - preview) };
		}
		return { kind: 'fields', fields: value.map((item, index) => [`[${index}]`, item]) };
	}
	if (typeof value === 'object') {
		const fields = Object.entries(value as Record<string, unknown>);
		return fields.length === 0 ? { kind: 'empty' } : { kind: 'fields', fields };
	}
	return { kind: 'text', text: String(value), code: true };
}

function isScalar(value: unknown): boolean {
	return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}
