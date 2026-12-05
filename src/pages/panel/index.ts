import type { APIRoute } from 'astro';

export const prerender = false;

/** `/panel` has no page of its own: the agenda is the panel's home. */
export const GET: APIRoute = ({ redirect }) => redirect('/panel/agenda', 302);
