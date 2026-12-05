import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { staffSession } from './helpers';

/*
 * Automated accessibility checks (axe-core) against WCAG 2.1 A and AA. They
 * catch about a third of real problems (contrast, labels, landmarks, ARIA
 * misuse); keyboard and screen reader checks still need a person.
 */
async function expectNoViolations(page: Page, path: string) {
  await page.goto(path);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `Accessibility problems on ${path}`).toEqual([]);
}

const publicPages = [
  '/',
  '/agendar',
  '/agendar?servicio=1',
  '/aviso-de-privacidad',
  '/panel/login',
  `/cita/${'x'.repeat(43)}`,
];
for (const path of publicPages) {
  test(`public page ${path} has no detectable accessibility problems`, async ({ page }) => {
    await expectNoViolations(page, path);
  });
}

test.describe('panel', () => {
  test.use({ storageState: staffSession });
  const panelPages = [
    '/panel/agenda',
    '/panel/agenda?vista=semana',
    '/panel/pacientes',
    '/panel/pacientes/1',
    '/panel/reportes',
    '/panel/correos',
    '/panel/configuracion',
  ];
  for (const path of panelPages) {
    test(`panel page ${path} has no detectable accessibility problems`, async ({ page }) => {
      await expectNoViolations(page, path);
    });
  }
});
