// @ts-check
import { defineConfig } from 'astro/config';

import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

/*
 * Public URL of the site, needed for absolute links (canonical, Open Graph).
 * SITE_URL wins if set by hand; otherwise the production domain Vercel exposes
 * at build time; otherwise localhost for local development.
 */
const site = process.env.SITE_URL
  ? process.env.SITE_URL
  : process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:4321';

// https://astro.build/config
export default defineConfig({
  site,

  /*
   * Pages are prerendered to static HTML by default. A page or endpoint that
   * needs the database on every request opts out with
   * `export const prerender = false` and runs as a Vercel function.
   */
  adapter: vercel(),

  vite: {
    plugins: [tailwindcss()],
  },
});
