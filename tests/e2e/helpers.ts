import { expect, type Page } from '@playwright/test';

export const staffSession = 'tests/e2e/.auth/staff.json';

/** A unique, made-up patient for one test. */
export function newPatient(label: string) {
  const id = `${label}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  return { fullName: `Paciente Prueba ${label}`, email: `${id}@example.com` };
}

/**
 * Opens the booking page with a service chosen, on the n-th day that has free
 * slots. Tests run in parallel, so each one that books uses its own day:
 * otherwise they would compete for the same slot.
 */
export async function openBookingForm(page: Page, day = 0, service = 'Consulta general') {
  await page.goto('/agendar');
  await page.getByRole('link', { name: new RegExp(service) }).click();
  await page.locator('#dia a').nth(day).click();
  await expect(page.getByRole('button', { name: 'Confirmar cita' })).toBeVisible();
}

/** Picks the first free time (the radio buttons are visually hidden behind their labels). */
export async function pickFirstTime(page: Page): Promise<string> {
  const label = page.locator('label:has(input[name="time"])').first();
  await label.click();
  return (await label.textContent())?.trim() ?? '';
}

export async function fillPatient(page: Page, patient: { fullName: string; email: string }) {
  await page.getByLabel('Nombre completo').fill(patient.fullName);
  await page.getByLabel('Correo electrónico').fill(patient.email);
  await page.getByRole('checkbox').check();
}

/** Books the first free slot and waits for the confirmation page. */
export async function bookAppointment(
  page: Page,
  patient: { fullName: string; email: string },
  day: number,
) {
  await openBookingForm(page, day);
  await pickFirstTime(page);
  await fillPatient(page, patient);
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByRole('heading', { name: '¡Tu cita está confirmada!' })).toBeVisible();
}
