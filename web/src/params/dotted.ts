import type { ParamMatcher } from '@sveltejs/kit';
import { match as isSegment } from './segment';

const MAX_LENGTH = 1024;

/** Namespace levels joined by dots, such as `gps` or `team.project`. */
export const match = ((param: string): boolean =>
	param.length <= MAX_LENGTH && param.split('.').every(isSegment)) satisfies ParamMatcher;
