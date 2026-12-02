import { describe, expect, it } from 'vitest';
import { attributeView } from './attributes';

describe('attributeView', () => {
	it('shows scalars as text and marks numbers and booleans as code', () => {
		expect(attributeView('degrees')).toEqual({ kind: 'text', text: 'degrees', code: false });
		expect(attributeView(1)).toEqual({ kind: 'text', text: '1', code: true });
		expect(attributeView(false)).toEqual({ kind: 'text', text: 'false', code: true });
	});

	it('shows multi-line and long text as a block', () => {
		expect(attributeView('a\nb')).toEqual({ kind: 'block', text: 'a\nb' });
		expect(attributeView('x'.repeat(300))).toMatchObject({ kind: 'block' });
	});

	it('treats null, an empty string, an empty list and an empty object as empty', () => {
		for (const value of [null, undefined, '', [], {}]) {
			expect(attributeView(value)).toEqual({ kind: 'empty' });
		}
	});

	it('lists arrays of scalars and counts what a long list hides', () => {
		expect(attributeView([1, 'a', null])).toEqual({
			kind: 'list',
			items: ['1', 'a', '—'],
			hidden: 0
		});
		const long = attributeView(Array.from({ length: 20 }, (_, index) => index));
		expect(long).toMatchObject({ kind: 'list', hidden: 12 });
	});

	it('shows objects and arrays of non-scalars as named fields', () => {
		expect(attributeView({ a: 1 })).toEqual({ kind: 'fields', fields: [['a', 1]] });
		expect(attributeView([{ a: 1 }, [2]])).toEqual({
			kind: 'fields',
			fields: [
				['[0]', { a: 1 }],
				['[1]', [2]]
			]
		});
	});
});
