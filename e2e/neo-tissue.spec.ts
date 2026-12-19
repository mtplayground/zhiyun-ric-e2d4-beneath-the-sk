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
  await expect(page.getByTestId("landmark-face-surface")).toBeVisible();

  const mouth = page.getByTestId("landmark-handle-61");
  await expect(mouth).toBeVisible();
  const restLeft = await mouth.evaluate((element) => (element as HTMLElement).style.left);

  await page.getByLabel("Phoneme text").fill("i");
  await page.getByTestId("phoneme-build").click();
  const cues = page.getByTestId("phoneme-cues");
  await expect(cues).toContainText("rest 0.09s");
  await expect(cues).toContainText("I 0.16s");
  await expect(cues).toContainText("rest 0.09s");

  const posedLeft = await mouth.evaluate((element) => (element as HTMLElement).style.left);
  const play = page.getByTestId("phoneme-play");
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await expect(play).toHaveText("Playing");
  await expect
    .poll(async () => mouth.evaluate((element) => (element as HTMLElement).style.left), { timeout: 2000 })
    .not.toBe(posedLeft);

  await page.getByTestId("phoneme-clear").click();
  await expect(play).toHaveAttribute("aria-pressed", "false");
  await expect(cues.locator("li")).toHaveCount(0);
  await expect.poll(async () => mouth.evaluate((element) => (element as HTMLElement).style.left)).toBe(restLeft);

  await page.getByRole("radio", { name: /FaceCap + XPBD/ }).check();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);
  await expect(page.getByTestId("landmark-controls")).toHaveCount(0);
});
