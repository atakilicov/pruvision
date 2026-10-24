import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn, signInAsAdmin } from './support';

test.describe('Sign-in (W01, UC-01)', () => {
  test('rejects a wrong password with a clear message', async ({ page }) => {
    await signIn(page, 'ayse@demo.edu.tr', 'Wrong-password-1');
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('E-mail or password is incorrect.');
    await expect(page.getByLabel('E-mail')).toHaveValue('ayse@demo.edu.tr');
  });

  test('keeps instructors out of the panel', async ({ page }) => {
    await signIn(page, 'kaya@demo.edu.tr');
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'Instructors and students use the PRUVISION mobile app',
    );
  });

  test('sends unauthenticated visitors to sign-in', async ({ page }) => {
    await page.goto('/users');
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});

test.describe('Institution Admin panel', () => {
  test('shows the dashboard (W02) and signs out', async ({ page }) => {
    await signInAsAdmin(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ayşe');
    await expect(page.getByText('Sessions today')).toBeVisible();
    await expect(page.getByText('Records verified')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Dashboard' }),
    ).toHaveAttribute('aria-current', 'page');
    await page.screenshot({ path: 'e2e/screenshots/w02-dashboard.png', fullPage: true });

    // Sign out sits in the account menu of the top ornaments (WD-16).
    await page.getByRole('button', { name: 'Ayşe Yılmaz' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('lists, filters and invites users (W03, UC-11)', async ({ page }) => {
    await signInAsAdmin(page);
    await page.getByRole('link', { name: 'Users & roles' }).click();
    const table = page.getByRole('table');
    await expect(table.getByRole('row', { name: /Elif Demir/ })).toContainText('Student');

    await page.getByRole('link', { name: 'Instructors' }).click();
    await expect(page).toHaveURL(/role=instructors/);
    await expect(table.getByRole('row', { name: /Dr\. Mehmet Kaya/ })).toBeVisible();
    await expect(table.getByText('Elif Demir')).toHaveCount(0);

    await page.getByRole('link', { name: 'All' }).click();
    await expect(page).toHaveURL(/\/users$/);
    await page.getByLabel('Search name, e-mail or member number').fill('22COMP1003');
    await page.getByLabel('Search name, e-mail or member number').press('Enter');
    await expect(table.getByRole('row')).toHaveCount(2); // header + Zeynep
    await expect(table).toContainText('Zeynep Arslan');

    const email = `new-${randomUUID().slice(0, 8)}@demo.edu.tr`;
    await page.getByRole('button', { name: 'Invite user' }).click();
    const dialog = page.getByRole('dialog', { name: 'Invite user' });
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog.getByText('Enter the person’s name.')).toBeVisible();
    await dialog.getByLabel('E-mail').fill('not-an-email');
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog.getByText('Enter an e-mail address.')).toBeVisible();
    await expect(dialog.getByLabel('E-mail')).toHaveValue('not-an-email');
    await dialog.getByLabel('Full name').fill('Deniz Yıldız');
    await dialog.getByLabel('E-mail').fill(email);
    await dialog.getByLabel('Instructor').check();
    await dialog.getByLabel('Student').uncheck();
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog).toBeHidden();

    await page.getByLabel('Search name, e-mail or member number').fill(email);
    await page.getByLabel('Search name, e-mail or member number').press('Enter');
    await expect(table.getByRole('row', { name: /Deniz Yıldız/ })).toContainText('Invited');
    await page.goto('/users');
    await page.screenshot({ path: 'e2e/screenshots/w03-users.png', fullPage: true });
  });
});
