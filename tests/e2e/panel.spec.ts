import { expect, test } from '@playwright/test';
import { demoStaff } from '../../src/config/demo';
import { bookAppointment, newPatient, staffSession } from './helpers';

test.describe('without a session', () => {
  test('the panel sends visitors to the login page', async ({ page }) => {
    await page.goto('/panel/reportes');
    await expect(page).toHaveURL(/\/panel\/login\?volver=%2Fpanel%2Freportes/);
  });

  test('a wrong password gets a message that reveals nothing', async ({ page }) => {
    await page.goto('/panel/login');
    await page.getByLabel('Correo').fill(demoStaff.email);
    await page.getByLabel('Contraseña').fill('not-the-password');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
  });
});

test.describe('with the demo account', () => {
  test.use({ storageState: staffSession });

  test('a new booking reaches the clinic inbox', async ({ page, browser }) => {
    const patient = newPatient('buzon');
    // The patient books in their own browser, without the staff session.
    const patientPage = await (await browser.newContext()).newPage();
    await bookAppointment(patientPage, patient, 1);

    await page.goto('/panel/correos');
    const email = page.locator('details', { hasText: patient.email });
    await expect(email).toHaveCount(1);
    await email.locator('summary').click();
    await expect(email.getByText(/Confirmación/)).toBeVisible();
    // The private link is masked in the inbox.
    await expect(email.getByText(/\/cita\/[A-Za-z0-9_-]{43}/)).toHaveCount(0);
  });

  test('the reports page summarizes the past weeks', async ({ page }) => {
    await page.goto('/panel/reportes');
    await expect(page.getByRole('heading', { name: 'Reportes' })).toBeVisible();
    await expect(page.getByText('Citas atendidas', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Últimas 4 semanas' }).click();
    await expect(page.getByRole('link', { name: 'Últimas 4 semanas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('figure').first().locator('ul > li')).toHaveCount(4);
  });
});
