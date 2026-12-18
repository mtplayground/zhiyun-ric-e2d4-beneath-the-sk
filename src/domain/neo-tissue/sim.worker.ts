import type { NeoTissueModel } from "@/domain/neo-tissue/model";
import {
  createNeoTissueState,
  solveNeoTissueFrame,
  NEO_TISSUE_WORKER_ITERATIONS,
  type NeoTissueFrame,
  type NeoTissueState,
} from "@/domain/neo-tissue/solver";

export type NeoTissueWorkerRequest =
  | { type: "init"; model: NeoTissueModel }
  | { type: "step"; frame: NeoTissueFrame }
  | { type: "stop" };

export type NeoTissueWorkerResponse =
  | { type: "ready" }
  | { type: "pose"; positions: Float64Array; accepted: boolean }
  | { type: "error"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<NeoTissueWorkerRequest>) => void) | null;
  postMessage(message: NeoTissueWorkerResponse, transfer?: Transferable[]): void;
  close(): void;
};

let model: NeoTissueModel | null = null;
let state: NeoTissueState | null = null;

scope.onmessage = ({ data }) => {
  try {
    if (data.type === "init") {
      model = data.model;
      state = createNeoTissueState(data.model);
      scope.postMessage({ type: "ready" });
      return;
    }
    if (data.type === "stop") {
      scope.close();
      return;
    }
    if (!model || !state) throw new Error("Neo-tissue worker is not initialized");
    const result = solveNeoTissueFrame(model, state, data.frame, NEO_TISSUE_WORKER_ITERATIONS);
    const positions = result.positions.slice();
    scope.postMessage({ type: "pose", positions, accepted: result.accepted }, [positions.buffer]);
  } catch (error) {
    const positions = state ? state.lastValidPositions.slice() : new Float64Array();
    scope.postMessage({
      type: "pose",
      positions,
      accepted: false,
    });
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
