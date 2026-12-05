import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { clinic } from '../src/config/clinic';
import { demoStaff } from '../src/config/demo';
import { addDays, isoWeekday, todayIn } from '../src/lib/time';

/*
 * Screenshots for the README, taken from a running dev server with fresh
 * demo data:  npm run db:seed && npm run dev, then  npm run screenshots.
 * 1280×800 at 2× (retina), plus one phone-sized capture.
 */
const base = process.env.BASE_URL ?? 'http://localhost:4321';
const out = 'docs/screenshots';
mkdirSync(out, { recursive: true });

// The browser's own language decides how date inputs are written (07/12/2026, not 12/07/2026).
const browser = await chromium.launch({ args: ['--lang=es-MX'] });
const desktop = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  locale: 'es-MX',
  reducedMotion: 'reduce', // no smooth scrolling halfway through a capture
});
const page = await desktop.newPage();

async function shot(name: string, target: Page = page) {
  // The dev server adds Astro's toolbar to every page; it is not part of the app.
  await target.addStyleTag({ content: 'astro-dev-toolbar { display: none !important; }' });
  await target.screenshot({ path: `${out}/${name}.png` });
  console.log(`saved ${out}/${name}.png`);
}

// Public site
await page.goto(`${base}/`);
await shot('home');

await page.goto(`${base}/agendar?servicio=1`);
await page.locator('#dia a').nth(1).click();
await page.locator('label:has(input[name="time"])').nth(2).click();
await page.getByLabel('Nombre completo').fill('Ana Torres Medina');
await page.getByLabel('Correo electrónico').fill('ana.torres@example.com');
await page.getByRole('checkbox').check();
await page
  .locator('#dia')
  .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 96));
await page.mouse.move(0, 0);
await shot('booking');

await page.getByRole('button', { name: 'Confirmar cita' }).click();
await page.getByRole('heading', { name: '¡Tu cita está confirmada!' }).waitFor();
await shot('confirmation');

// Staff panel
await page.goto(`${base}/panel/login`);
await page.getByLabel('Correo').fill(demoStaff.email);
await page.getByLabel('Contraseña').fill(demoStaff.password);
await page.getByRole('button', { name: 'Entrar' }).click();
await page.waitForURL(/\/panel\/agenda/);

// Next week: upcoming appointments, pending and confirmed.
const today = todayIn(clinic.timeZone);
const nextMonday = addDays(today, 8 - isoWeekday(today));
await page.goto(`${base}/panel/agenda?vista=semana&fecha=${nextMonday}`);
await shot('agenda');

await page.goto(`${base}/panel/reportes`);
await shot('reports');

await page.goto(`${base}/panel/correos`);
await page.locator('details summary').first().click();
await shot('inbox');

// Phone
const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'es-MX',
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
});
const phonePage = await phone.newPage();
// The first free day is already selected: jump to the day picker and the times below it.
await phonePage.goto(`${base}/agendar?servicio=1#dia`);
await shot('booking-phone', phonePage);

await browser.close();
