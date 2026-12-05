import { expect, test as setup } from '@playwright/test';
import { demoStaff } from '../../src/config/demo';
import { staffSession } from './helpers';

// The panel's public demo account, the same one the login page shows.
setup('sign in to the staff panel', async ({ page }) => {
  await page.goto('/panel/login');
  await page.getByLabel('Correo').fill(demoStaff.email);
  await page.getByLabel('Contraseña').fill(demoStaff.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/panel\/agenda/);
  await page.context().storageState({ path: staffSession });
});
