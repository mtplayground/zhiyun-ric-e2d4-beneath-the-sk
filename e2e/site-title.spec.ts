import { expect, test } from '@playwright/test';

test('main heading and browser tab show the exact site title', async ({ page }) => {
  const title = 'Beneath the Skin: A Facial Simulation';

  await page.goto('/');

  await expect(page).toHaveTitle(title);
  const heading = page.getByRole('heading', {
    level: 1,
    name: title,
    exact: true,
  });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveText(title);
});
