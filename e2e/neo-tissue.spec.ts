import { expect, test, type Locator, type Page } from "@playwright/test";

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

  const landmarkHead = page.getByTestId("landmark-drag-view").getByTestId("shaded-head");
  const viewportHead = page.getByTestId("three-viewport").getByTestId("shaded-head");
  await expect.poll(async () => landmarkHead.getAttribute("data-view-yaw")).toBe("0.000");
  await expect.poll(async () => viewportHead.getAttribute("data-view-yaw")).toBe("0.000");
  const mouthBoxBefore = await mouth.boundingBox();
  const mouthWorldX = await mouth.getAttribute("data-x");
  await dragAcrossHead(page, landmarkHead);
  await expect.poll(async () => Math.abs(Number(await landmarkHead.getAttribute("data-view-yaw"))), { timeout: 2000 }).toBeGreaterThan(0.08);
  await expect.poll(async () => mouth.getAttribute("data-x")).toBe(mouthWorldX);
  const mouthBoxAfter = await mouth.boundingBox();
  expect(mouthBoxBefore && mouthBoxAfter).toBeTruthy();
  expect(Math.hypot(mouthBoxAfter!.x - mouthBoxBefore!.x, mouthBoxAfter!.y - mouthBoxBefore!.y)).toBeGreaterThan(4);
  const headBox = await landmarkHead.boundingBox();
  expect(headBox).toBeTruthy();
  const handleX = mouthBoxAfter!.x + mouthBoxAfter!.width / 2;
  const handleY = mouthBoxAfter!.y + mouthBoxAfter!.height / 2;
  expect(handleX).toBeGreaterThan(headBox!.x);
  expect(handleX).toBeLessThan(headBox!.x + headBox!.width);
  expect(handleY).toBeGreaterThan(headBox!.y);
  expect(handleY).toBeLessThan(headBox!.y + headBox!.height);

  await dragAcrossHead(page, viewportHead);
  await expect.poll(async () => Math.abs(Number(await viewportHead.getAttribute("data-view-yaw"))), { timeout: 2000 }).toBeGreaterThan(0.08);

  await page.getByRole("radio", { name: /FaceCap \+ XPBD/ }).check();
  await expect(page.getByTestId("physics-control-panel")).toBeVisible();
  await expect(page.getByTestId("phoneme-timeline")).toHaveCount(0);
  await expect(page.getByTestId("landmark-controls")).toHaveCount(0);
  await expect(page.getByTestId("shaded-head")).toHaveCount(0);
  await expect(page.getByTestId("facecap-mesh")).toBeVisible();
  await expect(page.getByTestId("facecap-mesh")).toHaveAttribute("data-loaded", "true");
});

async function dragAcrossHead(page: Page, head: Locator) {
  const box = await head.boundingBox();
  expect(box).toBeTruthy();
  const y = box!.y + box!.height * 0.18;
  await page.mouse.move(box!.x + box!.width * 0.72, y);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.16, y, { steps: 12 });
  await page.mouse.up();
}
