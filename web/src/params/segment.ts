import type { ParamMatcher } from '@sveltejs/kit';

/** One catalog, namespace level or repository name: no dots, slashes or control characters. */
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,254}$/;

export const match = ((param: string): boolean => SEGMENT.test(param)) satisfies ParamMatcher;
