/*
 * Session settings, kept apart from the database code so that modules which
 * only need the cookie name (the middleware) do not load the database client.
 */

/** How long a login lasts. */
export const SESSION_HOURS = 8;
export const SESSION_COOKIE = 'pulso_session';
