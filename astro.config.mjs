// @ts-check
import { defineConfig, envField, fontProviders } from 'astro/config';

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

  // Type-safe environment variables, validated by Astro. DATABASE_URL is a
  // secret: it is only readable on the server and never reaches the browser.
  env: {
    schema: {
      DATABASE_URL: envField.string({ context: 'server', access: 'secret' }),
      // Vercel sends it as a Bearer token on every cron request. Optional so
      // the site builds without it, but the cron endpoint refuses to run unset.
      CRON_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },

  // Downloaded at build time and served from our own domain: no requests to
  // Google Fonts, and size-adjusted fallbacks avoid layout shift.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Plus Jakarta Sans',
      cssVariable: '--font-jakarta',
      weights: ['200 800'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
  ],

  vite: {
    plugins: [tailwindcss()],
  },
});
