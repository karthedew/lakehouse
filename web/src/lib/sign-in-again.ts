/** The sign-in page for a session that ended while the page was open. */
export function expiredLoginPath(returnTo: string): string {
	return `/login?status=expired&returnTo=${encodeURIComponent(returnTo)}`;
}

/** Leave for the sign-in page, to come back to this page afterwards. */
export function signInAgain(): void {
	location.assign(expiredLoginPath(location.pathname + location.search));
}
