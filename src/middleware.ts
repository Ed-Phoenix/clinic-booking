import { defineMiddleware } from 'astro:middleware';
import { findUserBySessionToken, SESSION_COOKIE } from './db/queries/auth';

/*
 * Runs before every on-demand request. For the staff panel (and for actions,
 * which the panel's forms call) it reads the session cookie and puts the
 * user in `Astro.locals.user`. Panel pages without a user redirect to login.
 */

const LOGIN_PATH = '/panel/login';

const needsUser = (path: string) => path.startsWith('/panel') || path.startsWith('/_actions');

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  context.locals.user = null;

  // Prerendered pages run this at build time, where there are no cookies.
  if (context.isPrerendered || !needsUser(pathname)) return next();

  const token = context.cookies.get(SESSION_COOKIE)?.value;
  context.locals.user = token ? await findUserBySessionToken(token, new Date()) : null;

  if (pathname.startsWith('/panel')) {
    const isLogin = pathname === LOGIN_PATH;
    if (!context.locals.user && !isLogin) {
      const back = encodeURIComponent(pathname + context.url.search);
      return context.redirect(`${LOGIN_PATH}?volver=${back}`);
    }
    if (context.locals.user && isLogin) return context.redirect('/panel/agenda');
  }

  const response = await next();
  if (pathname.startsWith('/panel')) {
    // Private data: never stored by the browser cache or a CDN.
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('X-Robots-Tag', 'noindex');
  }
  return response;
});
