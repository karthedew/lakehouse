declare global {
	interface JSON {
		/**
		 * Text `JSON.stringify` writes as it is, such as an integer's own digits. It comes with the
		 * reviver's `context.source` (the JSON.parse source text access proposal), which Node
		 * implements; TypeScript's lib does not declare either yet.
		 */
		rawJSON(text: string): { readonly rawJSON: string };
	}
	namespace App {
		interface Error {
			message: string;
			/** A reference for the logs: the web's error id, or the API's request id. */
			id?: string;
			code?: string;
		}
		interface Locals {
			/** Plain data about the signed-in user; credentials never live here. */
			user: import('$lib/server/sessions').SessionUser | null;
		}
		interface PageData {
			/** Explorer levels on the way to a namespace or repository page, below the root. */
			trail?: import('$lib/explorer').TrailLevel[];
		}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
