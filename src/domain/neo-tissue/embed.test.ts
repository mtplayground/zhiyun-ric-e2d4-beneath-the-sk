import { afterEach, describe, expect, it } from "vitest";

import {
  embedFaceCapOnTissue,
  evaluateFaceCapOffsets,
  getNeoTissuePoseInput,
  setNeoTissuePoseInput,
} from "@/domain/neo-tissue/embed";

describe("Face Cap skin wrapped on MediaPipe tissue", () => {
  afterEach(() => {
    setNeoTissuePoseInput({ jawAngle: 0, landmarkTargets: null });
  });

  it("exposes one pose input of jaw angle plus landmark targets", () => {
    const targets = new Float64Array([0.1, 0.2, 0.3]);
    setNeoTissuePoseInput({ jawAngle: 0.4, landmarkTargets: targets });
    const pose = getNeoTissuePoseInput();
    expect(pose.jawAngle).toBe(0.4);
    expect(pose.landmarkTargets).toEqual(targets);
    expect(Object.keys(pose).sort()).toEqual(["jawAngle", "landmarkTargets"]);
  });

  it("leaves the Face Cap skin unchanged when the tissue is at rest and follows a moved landmark", () => {
    const skin = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const triangles = new Uint32Array([0, 1, 2]);
    const face = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const embedding = embedFaceCapOnTissue(face, skin, triangles);
    const restOffsets = evaluateFaceCapOffsets(embedding, skin, face);
    for (let index = 0; index < restOffsets.length; index += 1) expect(restOffsets[index]).toBeCloseTo(0, 5);

    const moved = skin.slice();
    moved[0] += 0.2;
    moved[3] += 0.2;
    moved[6] += 0.2;
    const offsets = evaluateFaceCapOffsets(embedding, moved, face);
    expect(Math.abs(offsets[0]) + Math.abs(offsets[3]) + Math.abs(offsets[6])).toBeGreaterThan(1e-4);
  });
});
