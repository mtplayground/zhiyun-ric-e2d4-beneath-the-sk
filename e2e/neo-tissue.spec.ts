import { expect, test } from "@playwright/test";

test("MediaPipe mode adds tissue controls and restores the FaceCap solver", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /FaceCap + XPBD/ })).toBeChecked();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);

  await page.getByRole("radio", { name: /MediaPipe tissue/ }).check();
  await expect(page.getByTestId("phoneme-timeline")).toBeVisible();
  await expect(page.getByTestId("landmark-controls")).toBeVisible();
  await expect(page.getByTestId("physics-control-panel")).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "T", exact: true })).toBeVisible();

  await page.getByRole("radio", { name: /FaceCap + XPBD/ }).check();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);
  await expect(page.getByTestId("landmark-controls")).toHaveCount(0);
});
