import { describe, expect, it } from "vitest";

import {
  JAW_LANDMARK_ID,
  REFERENCE_CONTROL_LANDMARKS,
  dragEnabledForMode,
  jawAngleFromChinDrop,
  targetOnViewPlane,
  viewPlaneTargetFromPointer,
  writeLandmarkTarget,
} from "@/components/viewport/landmark-drag";

describe("landmark view-plane dragging", () => {
  it("covers mouth, lips, eyelids, eye corners, brows, forehead, and the jaw", () => {
    const groups = new Set(REFERENCE_CONTROL_LANDMARKS.map((landmark) => landmark.group));
    expect(groups).toEqual(
      new Set(["mouth-corners", "upper-lip", "lower-lip", "eyelids", "eye-corners", "brows", "forehead", "jaw"]),
    );
  });

  it("is disabled for the FaceCap and XPBD mode", () => {
    expect(dragEnabledForMode("facecap-xpbd")).toBe(false);
    expect(dragEnabledForMode("mediapipe-tissue")).toBe(true);
  });

  it("sets the muscle target on the view plane and keeps it after release", () => {
    const rest: [number, number, number] = [0.01, -0.02, 0.05];
    const dropped = viewPlaneTargetFromPointer(rest, { minX: -0.1, maxX: 0.1, minY: -0.1, maxY: 0.1 }, 10, 20, 100, 100);
    expect(dropped[2]).toBe(rest[2]);
    expect(dropped).toEqual(targetOnViewPlane(rest, dropped[0], dropped[1]));
    const restPositions = new Float64Array(468 * 3);
    restPositions[61 * 3 + 2] = rest[2];
    const held = writeLandmarkTarget(null, restPositions, 61, dropped);
    const released = writeLandmarkTarget(held, restPositions, 61, dropped);
    expect(released[61 * 3]).toBe(dropped[0]);
    expect(released[61 * 3 + 1]).toBe(dropped[1]);
    expect(released[61 * 3 + 2]).toBe(rest[2]);
  });

  it("opens the jaw from a downward chin drop and leaves that angle in place", () => {
    const angle = jawAngleFromChinDrop(-0.09, -0.11);
    expect(angle).toBeGreaterThan(0);
    expect(jawAngleFromChinDrop(-0.09, -0.11)).toBe(angle);
    expect(JAW_LANDMARK_ID).toBe(152);
  });
});
