import { expect, test } from '@playwright/test';
import {
  bookAppointment,
  fillPatient,
  newPatient,
  openBookingForm,
  pickFirstTime,
} from './helpers';

test('a patient books an appointment and then cancels it', async ({ page }) => {
  await page.goto('/');
  await page.locator('a[href="/agendar"]').first().click();
  await expect(page).toHaveURL(/\/agendar/);

  const patient = newPatient('reserva');
  await bookAppointment(page, patient, 0);

  // The private link page shows the appointment and keeps the email half hidden.
  await expect(page).toHaveURL(/\/cita\/[A-Za-z0-9_-]{43}\?nueva=1$/);
  await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();
  await expect(page.getByText(patient.fullName)).toBeVisible();
  await expect(page.getByText(patient.email)).toHaveCount(0);

  await page.getByText('¿Necesitas cancelar?').click();
  await page.getByRole('button', { name: 'Sí, cancelar mi cita' }).click();
  await expect(page.getByRole('heading', { name: 'Cancelaste tu cita' })).toBeVisible();
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
  await expect(page.getByText('¿Necesitas cancelar?')).toHaveCount(0);
});

test('the server validates the form even without the browser checks', async ({ page }) => {
  await openBookingForm(page);
  await pickFirstTime(page);
  // Skip the browser's own validation to reach the server's.
  await page.locator('form[data-booking-form]').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
  await page.getByLabel('Nombre completo').fill('A');
  await page.getByLabel('Correo electrónico').fill('no-es-un-correo');
  await page.getByRole('button', { name: 'Confirmar cita' }).click();

  await expect(page.getByText('Escribe tu nombre completo.')).toBeVisible();
  await expect(page.getByText(/Escribe un correo válido/)).toBeVisible();
  await expect(page.getByText('Necesitamos que aceptes el aviso de privacidad.')).toBeVisible();
  await expect(page.getByLabel('Nombre completo')).toHaveAttribute('aria-invalid', 'true');
});

test('two patients cannot take the same slot', async ({ browser }) => {
  // Two separate browsers open the form on the same free slot...
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  for (const page of [first, second]) {
    await openBookingForm(page, 2, 'Chequeo preventivo');
    await pickFirstTime(page);
  }
  await fillPatient(first, newPatient('primero'));
  await fillPatient(second, newPatient('segundo'));

  // ...the first one books it...
  await first.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(first.getByRole('heading', { name: '¡Tu cita está confirmada!' })).toBeVisible();

  // ...and the second is told it is gone, instead of getting a double booking.
  await second.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(second.getByText(/ya no está disponible|acaba de reservar/)).toBeVisible();
  await expect(second).toHaveURL(/\/agendar/);
});

test('an unknown appointment link shows a clear message', async ({ page }) => {
  const response = await page.goto(`/cita/${'x'.repeat(43)}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'No encontramos esta cita' })).toBeVisible();
});

test('the booking page never scrolls sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/agendar?servicio=1');
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});
