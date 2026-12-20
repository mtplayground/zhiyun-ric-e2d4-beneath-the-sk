import { expect, test, type Locator } from "@playwright/test";

async function expectLetterboxed(head: Locator) {
  await expect(head).toBeVisible();
  await expect(head).toHaveAttribute("data-surface", "shaded-skin");
  const meshAspect = Number(await head.getAttribute("data-mesh-aspect"));
  expect(meshAspect).toBeGreaterThan(0);
  const box = await head.boundingBox();
  expect(box).toBeTruthy();
  const viewAspect = box!.width / box!.height;
  expect(Math.abs(viewAspect - meshAspect) / meshAspect).toBeLessThan(0.15);
}

test("MediaPipe mode shows a shaded head and restores the FaceCap mesh", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /FaceCap \+ XPBD/ })).toBeChecked();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);
  await expect(page.getByTestId("facecap-mesh")).toBeVisible();

  await page.getByRole("radio", { name: /MediaPipe tissue/ }).check();
  await expect(page.getByTestId("phoneme-timeline")).toBeVisible();
  await expect(page.getByTestId("landmark-controls")).toBeVisible();
  await expect(page.getByTestId("physics-control-panel")).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "T", exact: true })).toBeVisible();

  const heads = page.getByTestId("shaded-head");
  await expect(heads).toHaveCount(2);
  for (const head of await heads.all()) await expectLetterboxed(head);

  await expect(page.getByTestId("landmark-handle-10")).toHaveAttribute("data-color", "amber");
  await expect(page.getByTestId("landmark-handle-159")).toHaveAttribute("data-color", "amber");
  await expect(page.getByTestId("landmark-handle-61")).toHaveAttribute("data-color", "yellow");
  await expect(page.getByTestId("landmark-handle-13")).toHaveAttribute("data-color", "green");
  await expect(page.getByTestId("landmark-handle-14")).toHaveAttribute("data-color", "green");

  const mouth = page.getByTestId("landmark-handle-61");
  await expect(mouth).toBeVisible();
  await expect.poll(async () => mouth.getAttribute("data-x")).not.toBeNull();
  const restX = await mouth.getAttribute("data-x");

  await page.getByLabel("Phoneme text").fill("A");
  await page.getByTestId("phoneme-build").click();
  const cues = page.getByTestId("phoneme-cues");
  await expect(cues).toContainText("rest 0.09s");
  await expect(cues).toContainText("A 0.16s");
  await expect(cues).toContainText("rest 0.09s");

  const play = page.getByTestId("phoneme-play");
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await expect(play).toHaveText("Playing");
  await expect.poll(async () => mouth.getAttribute("data-x"), { timeout: 2000 }).not.toBe(restX);

  await page.getByTestId("phoneme-clear").click();
  await expect(play).toHaveAttribute("aria-pressed", "false");
  await expect(cues.locator("li")).toHaveCount(0);
  await expect.poll(async () => mouth.getAttribute("data-x")).toBe(restX);

  await page.getByRole("radio", { name: /FaceCap \+ XPBD/ }).check();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);
  await expect(page.getByTestId("landmark-controls")).toHaveCount(0);
  await expect(page.getByTestId("shaded-head")).toHaveCount(0);
  await expect(page.getByTestId("facecap-mesh")).toBeVisible();
  await expect(page.getByTestId("facecap-mesh")).toHaveAttribute("data-loaded", "true");
});
