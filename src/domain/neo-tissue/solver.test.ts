import { describe, expect, it } from "vitest";

import { GENERIC_FIBRE_SET, HILL_FIBRE } from "@/domain/neo-tissue/anatomy";
import { syntheticTetModel } from "@/domain/neo-tissue/model";
import {
  NEO_TISSUE_FALLBACK_ITERATIONS,
  createNeoTissueState,
  solveNeoTissueFrame,
  solveNeoTissueFrameOnMainThread,
} from "@/domain/neo-tissue/solver";

describe("stable neo-Hookean neo-tissue solve", () => {
  it("keeps the neutral pose at rest when gravity is off and attachments have no error", () => {
    const model = syntheticTetModel();
    const state = createNeoTissueState(model);
    const result = solveNeoTissueFrame(model, state, { dt: 0.01, gravityEnabled: false });

    expect(result.accepted).toBe(true);
    expect(HILL_FIBRE.defaultActivation).toBe(0);
    expect(GENERIC_FIBRE_SET.length).toBeGreaterThan(0);
    for (let index = 0; index < model.restPositions.length; index += 1) {
      expect(result.positions[index]).toBeCloseTo(model.restPositions[index], 8);
    }
  });

  it("lets gravity sag the tissue and soft targets pull a jaw node", () => {
    const model = syntheticTetModel();
    const gravity = createNeoTissueState(model);
    const sagged = solveNeoTissueFrame(model, gravity, { dt: 0.01, gravityEnabled: true });
    const meanRest = (model.restPositions[1] + model.restPositions[4] + model.restPositions[7] + model.restPositions[10]) / 4;
    const meanNext = (sagged.positions[1] + sagged.positions[4] + sagged.positions[7] + sagged.positions[10]) / 4;
    expect(sagged.accepted).toBe(true);
    expect(meanNext).toBeLessThan(meanRest);

    const pulled = createNeoTissueState(model);
    const jawTargets = model.restPositions.slice();
    jawTargets[7] += 0.005;
    const landmarkTargets = model.restPositions.slice();
    landmarkTargets[7] += 0.005;
    const raised = solveNeoTissueFrame(model, pulled, {
      dt: 0.01,
      gravityEnabled: false,
      jawTargets,
      landmarkTargets,
    });
    expect(raised.positions[7]).toBeGreaterThan(model.restPositions[7]);
  });

  it("rejects a non-finite solve and returns the last valid pose", () => {
    const model = syntheticTetModel();
    const state = createNeoTissueState(model);
    solveNeoTissueFrame(model, state, { dt: 0.01, gravityEnabled: false });
    state.positions[0] = Number.NaN;
    const result = solveNeoTissueFrame(model, state, { dt: 0.01, gravityEnabled: true });

    expect(result.accepted).toBe(false);
    expect(result.positions[0]).toBeCloseTo(model.restPositions[0], 8);
    expect(Number.isFinite(result.positions[1])).toBe(true);

    const fallback = solveNeoTissueFrameOnMainThread(model, createNeoTissueState(model), {
      dt: Number.NaN,
      gravityEnabled: false,
    });
    expect(fallback.accepted).toBe(false);
    expect(NEO_TISSUE_FALLBACK_ITERATIONS).toBeLessThan(4);
    expect(fallback.positions[1]).toBeCloseTo(model.restPositions[1], 8);
  });
});
