import type { APIRoute } from 'astro';
import { deleteSession, SESSION_COOKIE } from '../../db/queries/auth';

export const prerender = false;

/**
 * Log out. A POST, not a link: a GET could be triggered by any page that
 * embeds the URL (an <img>, a prefetch), logging people out by surprise.
 */
export const POST: APIRoute = async ({ cookies, redirect }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(token); // the session dies on the server, not just the cookie
  cookies.delete(SESSION_COOKIE, { path: '/' });
  return redirect('/panel/login', 303);
};
