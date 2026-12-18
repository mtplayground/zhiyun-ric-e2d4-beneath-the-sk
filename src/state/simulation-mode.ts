import { create } from 'zustand';

export const SIMULATION_MODES = [
  {
    id: 'facecap-xpbd',
    label: 'FaceCap + XPBD',
    description: 'FaceCap kinematic poses plus XPBD soft tissue',
  },
  {
    id: 'mediapipe-tissue',
    label: 'MediaPipe tissue',
    description: 'MediaPipe landmark tissue',
  },
] as const;

export type SimulationMode = (typeof SIMULATION_MODES)[number]['id'];

export const DEFAULT_SIMULATION_MODE: SimulationMode = 'facecap-xpbd';

const simulationModeIds = new Set<string>(
  SIMULATION_MODES.map((mode) => mode.id),
);

export function isSimulationMode(value: string): value is SimulationMode {
  return simulationModeIds.has(value);
}

export type SimulationModeState = {
  mode: SimulationMode;
  setMode: (mode: SimulationMode) => void;
};

export const useSimulationMode = create<SimulationModeState>((set) => ({
  mode: DEFAULT_SIMULATION_MODE,
  setMode: (mode) => {
    if (!isSimulationMode(mode)) {
      return;
    }

    set({ mode });
  },
}));
