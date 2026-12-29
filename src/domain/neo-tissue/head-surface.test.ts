import { describe, expect, it } from "vitest";

import { validateDisplayMesh } from "./head-surface";

describe("MediaPipe display head mesh validation", () => {
  it("accepts a finite triangle with a real normal", () => {
    expect(validateDisplayMesh(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array([0, 1, 2]))).toBe(true);
  });

  it("rejects degenerate triangles and invalid indices", () => {
    expect(validateDisplayMesh(new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]), new Uint32Array([0, 1, 2]))).toBe(false);
    expect(validateDisplayMesh(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array([0, 1, 3]))).toBe(false);
  });
});
