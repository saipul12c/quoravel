import { expect, test, type Page } from '@playwright/test';

async function loginAsDemo(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@quoravel.dev');
  await page.getByLabel('Password').fill('password');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.locator('.user-pill')).toContainText('Halo, Demo User');
}

test('beranda SSR tampil dan island counter ter-hidrasi', async ({ page }) => {
  await loginAsDemo(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ekosistem Quoravel' })).toBeVisible();

  const island = page.locator('[data-island="counter"]');
  const value = island.locator('.counter-value strong');
  await expect(value).toHaveText('0');

  await island.getByRole('button', { name: '+' }).click();
  await expect(value).toHaveText('1');

  await island.getByRole('button', { name: 'Reset' }).click();
  await expect(value).toHaveText('0');
});

test('form todo dengan CSRF menyimpan data', async ({ page }) => {
  await loginAsDemo(page);
  await page.goto('/');
  const title = `E2E todo ${Date.now()}`;

  await page.getByPlaceholder('Mis. Menulis dokumentasi').fill(title);
  await page.getByRole('button', { name: 'Simpan' }).click();

  await expect(page.locator('.alert-success')).toContainText('Todo ditambahkan');
  await expect(page.locator('[data-island="todo-list"]')).toContainText(title);
});

test('login dan logout berbasis sesi', async ({ page }) => {
  await loginAsDemo(page);

  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page.getByRole('link', { name: 'Masuk' })).toBeVisible();
});

test('island todo memanggil Server Action lewat bridge', async ({ page }) => {
  await loginAsDemo(page);
  await page.goto('/');
  const item = page.locator('[data-island="todo-list"] li').first();
  await expect(item).toBeVisible();

  const before = await item.getAttribute('class');
  await item.locator('button').first().click();

  await expect
    .poll(async () => page.locator('[data-island="todo-list"] li').first().getAttribute('class'))
    .not.toBe(before);
});
