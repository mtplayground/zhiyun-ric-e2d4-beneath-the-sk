import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  EYE_LANDMARK_IDS,
  FOREHEAD_LANDMARK_IDS,
  LIP_LANDMARK_IDS,
  MANDIBLE_LANDMARK_IDS,
  MEDIAPIPE_CANONICAL_FACE_LICENSE,
  MUSCLE_DEPTH_M,
  TISSUE_MATERIAL,
  TISSUE_THICKNESS_M,
  applyJawAngle,
  buildNeoTissueBody,
  dragSkinWithMuscles,
  tetrahedronVolume,
} from "@/domain/neo-tissue";

const objText = readFileSync(resolve(process.cwd(), "public/data/canonical_face_model.obj"), "utf8");
const licenseText = readFileSync(resolve(process.cwd(), "public/data/canonical_face_model.NOTICE"), "utf8");

describe("MediaPipe neo-tissue body", () => {
  const body = buildNeoTissueBody(objText);

  it("builds skin from canonical landmark ids in metres with +y up and +z out", () => {
    expect(body.landmarkCount).toBe(468);
    expect(body.skinPositions).toHaveLength(468 * 3);
    expect(body.coordinateSystem).toMatchObject({
      length: "m",
      mass: "kg",
      time: "s",
      up: "+y",
      outOfFace: "+z",
    });
    const y = (id: number) => body.skinPositions[id * 3 + 1];
    const z = (id: number) => body.skinPositions[id * 3 + 2];
    expect(y(10)).toBeGreaterThan(y(152));
    expect(z(4)).toBeGreaterThan(z(234));
    expect(Math.abs(body.skinPositions[0])).toBeLessThan(0.2);
    expect(body.material).toEqual(TISSUE_MATERIAL);
    expect(body.material.youngsModulusPa).toBe(15_000);
    expect(body.material.poissonRatio).toBe(0.45);
    expect(body.material.densityKgPerM3).toBe(1050);
  });

  it("keeps the MediaPipe license notice with the canonical asset", () => {
    expect(licenseText).toBe(MEDIAPIPE_CANONICAL_FACE_LICENSE);
    expect(body.licenseNotice).toContain("Apache License, Version 2.0");
    expect(body.licenseNotice).toContain("Copyright Google LLC");
  });

  it("generates a positive tetrahedral tissue layer and separate muscle layers", () => {
    expect(body.tissueTetrahedra.length).toBeGreaterThan(0);
    expect(body.tissueTetrahedra.length % 4).toBe(0);
    for (let index = 0; index < body.tissueTetrahedra.length; index += 4) {
      expect(
        tetrahedronVolume(
          body.tissueNodes,
          body.tissueTetrahedra[index],
          body.tissueTetrahedra[index + 1],
          body.tissueTetrahedra[index + 2],
          body.tissueTetrahedra[index + 3],
        ),
      ).toBeGreaterThan(0);
    }
    expect(body.muscles.map((muscle) => muscle.id)).toEqual([
      "orbicularis-oris",
      "orbicularis-oculi",
      "frontalis",
    ]);
    const attached = new Set(
      body.muscles.flatMap((muscle) => muscle.attachments.map((item) => item.landmarkId)),
    );
    for (const id of [...LIP_LANDMARK_IDS, ...EYE_LANDMARK_IDS, ...FOREHEAD_LANDMARK_IDS]) {
      expect(attached.has(id)).toBe(true);
    }
    for (const muscle of body.muscles) {
      expect(muscle.tetrahedra.length).toBeGreaterThan(0);
      for (const attachment of muscle.attachments) {
        const skin = attachment.skinNode * 3;
        const muscleNode = attachment.muscleNode * 3;
        const depth = Math.hypot(
          body.skinPositions[skin] - body.muscleNodes[muscleNode],
          body.skinPositions[skin + 1] - body.muscleNodes[muscleNode + 1],
          body.skinPositions[skin + 2] - body.muscleNodes[muscleNode + 2],
        );
        expect(depth).toBeGreaterThan(TISSUE_THICKNESS_M);
        expect(depth).toBeCloseTo(MUSCLE_DEPTH_M, 6);
      }
    }
    const publishedMuscles = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/anatomy/muscles.json"), "utf8"),
    );
    const publishedJaw = JSON.parse(readFileSync(resolve(process.cwd(), "public/anatomy/jaw.json"), "utf8"));
    const publishedMaterial = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/anatomy/material.json"), "utf8"),
    );
    expect(publishedMuscles["orbicularis-oris"].landmarkIds).toEqual([...LIP_LANDMARK_IDS]);
    expect(publishedMuscles["orbicularis-oculi"].landmarkIds).toEqual([...EYE_LANDMARK_IDS]);
    expect(publishedMuscles.frontalis.landmarkIds).toEqual([...FOREHEAD_LANDMARK_IDS]);
    expect(publishedJaw.mandibleLandmarkIds).toEqual([...MANDIBLE_LANDMARK_IDS]);
    expect(publishedMaterial.youngsModulusPa).toBe(15_000);
    expect(publishedMaterial.poissonRatio).toBe(0.45);
    expect(publishedMaterial.densityKgPerM3).toBe(1050);
  });

  it("opens the mouth about the jaw hinge and lets muscles drag only attached skin", () => {
    const restLipGap = Math.abs(body.skinPositions[13 * 3 + 1] - body.skinPositions[14 * 3 + 1]);
    const opened = applyJawAngle(body, 0.25);
    const openLipGap = Math.abs(opened[13 * 3 + 1] - opened[14 * 3 + 1]);
    expect(openLipGap).toBeGreaterThan(restLipGap);
    expect(opened[152 * 3 + 1]).toBeLessThan(body.skinPositions[152 * 3 + 1]);
    expect(opened[13 * 3 + 1]).toBe(body.skinPositions[13 * 3 + 1]);
    expect(body.skinPositions[152 * 3 + 1]).toBeCloseTo(-0.09403378, 5);

    const delta = new Float64Array(body.muscleOuterCount * 3);
    const lipMuscle = body.muscles[0].nodeIndices[0];
    delta[lipMuscle * 3 + 1] = 0.01;
    const dragged = dragSkinWithMuscles(body, delta);
    const lipId = LIP_LANDMARK_IDS[0];
    expect(dragged[lipId * 3 + 1]).toBeCloseTo(body.skinPositions[lipId * 3 + 1] + 0.01);
    expect(dragged[10 * 3 + 1]).toBeCloseTo(body.skinPositions[10 * 3 + 1]);
  });
});
