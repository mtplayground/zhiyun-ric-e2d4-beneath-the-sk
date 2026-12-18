import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { writeLandmarkTarget } from "@/components/viewport/landmark-drag";
import { phonemePoseMappings } from "@/domain/poses/pose-library";
import { createNeoTissueState, neoTissueIncrementalEnergy, solveNeoTissueFrame } from "@/domain/neo-tissue/solver";
import { syntheticTetModel } from "@/domain/neo-tissue/model";
import { DEFAULT_SIMULATION_MODE } from "@/state/simulation-mode";
import {
  referencePose,
  sampleTimeline,
  timelineFromPhonemes,
} from "@/domain/neo-tissue/visemes";

describe("neo-tissue mode acceptance", () => {
  it("decreases incremental energy on a gravity-only step", () => {
    const model = syntheticTetModel();
    const state = createNeoTissueState(model);
    const frame = { dt: 0.01, gravityEnabled: true, landmarkTargets: null, jawTargets: null, fibreActivation: 0 };
    const velocities = state.velocities.slice();
    const before = neoTissueIncrementalEnergy(model, state.positions.slice(), velocities, frame);
    const stepped = solveNeoTissueFrame(model, state, frame);
    const after = neoTissueIncrementalEnergy(model, stepped.positions, velocities, frame);
    expect(stepped.accepted).toBe(true);
    expect(after).toBeLessThan(before);
  });

  it("keeps the neutral pose at equilibrium when gravity is off", () => {
    const model = syntheticTetModel();
    const state = createNeoTissueState(model);
    const frame = { dt: 0.01, gravityEnabled: false, fibreActivation: 0 };
    const before = neoTissueIncrementalEnergy(model, state.positions, state.velocities, frame);
    const stepped = solveNeoTissueFrame(model, state, frame);
    const after = neoTissueIncrementalEnergy(model, stepped.positions, state.velocities, frame);
    expect(after).toBeCloseTo(before, 8);
    for (let index = 0; index < model.restPositions.length; index += 1) {
      expect(stepped.positions[index]).toBeCloseTo(model.restPositions[index], 8);
    }
  });

  it("changes only the dragged lip landmark target", () => {
    const rest = new Float64Array(468 * 3);
    rest[13 * 3] = 0.01;
    rest[13 * 3 + 1] = -0.02;
    rest[13 * 3 + 2] = 0.04;
    rest[14 * 3 + 1] = -0.03;
    const dropped: [number, number, number] = [0.02, -0.01, 0.04];
    const targets = writeLandmarkTarget(null, rest, 13, dropped);
    expect(targets[13 * 3]).toBe(dropped[0]);
    expect(targets[13 * 3 + 1]).toBe(dropped[1]);
    expect(targets[13 * 3 + 2]).toBe(rest[13 * 3 + 2]);
    for (let index = 0; index < targets.length; index += 1) {
      if (index === 13 * 3 || index === 13 * 3 + 1) continue;
      expect(targets[index]).toBe(rest[index]);
    }
  });

  it("reaches the T row between rest poses", () => {
    const cues = timelineFromPhonemes(["T"]);
    expect(cues.map((cue) => cue.name)).toEqual(["rest", "T", "rest"]);
    const atT = sampleTimeline(cues, cues[0].duration);
    const tRow = referencePose("T");
    expect(atT.jawDegrees).toBeCloseTo(tRow.jawDegrees, 5);
    expect(atT.spreadMm).toBeCloseTo(tRow.spreadMm, 5);
    expect(atT.protrudeMm).toBeCloseTo(tRow.protrudeMm, 5);
    expect(atT.closeMm).toBeCloseTo(tRow.closeMm, 5);
    expect(atT.tuckMm).toBeCloseTo(tRow.tuckMm, 5);
    expect(sampleTimeline(cues, 0).name).toBe("rest");
    expect(sampleTimeline(cues, cues.reduce((sum, cue) => sum + cue.duration, 0)).name).toBe("rest");
  });

  it("leaves the current FaceCap pose and XPBD descriptions in place", () => {
    expect(DEFAULT_SIMULATION_MODE).toBe("facecap-xpbd");
    const phonemeT = phonemePoseMappings.find((pose) => pose.id === "phoneme-t");
    expect(phonemeT?.weightsByProvider["kinematic-blendshape"]).toMatchObject({
      mouthUpperUpLeft: 0.16,
      mouthUpperUpRight: 0.16,
    });
    const xpbdTest = readFileSync(new URL("./../physics/xpbd-solver.test.ts", import.meta.url), "utf8");
    const lipTest = readFileSync(new URL("../../../e2e/lip-gap.spec.ts", import.meta.url), "utf8");
    expect(xpbdTest).toContain("describe");
    expect(lipTest).toContain("test");
    expect(lipTest).not.toContain("mediapipe-tissue");
    expect(xpbdTest).not.toContain("neo-tissue");
  });
});
