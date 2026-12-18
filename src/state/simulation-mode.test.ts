import { beforeEach, describe, expect, it } from 'vitest';

import { useControlState } from '@/state/control-state';
import { usePhysicsState } from '@/state/physics-state';
import {
  DEFAULT_SIMULATION_MODE,
  useSimulationMode,
} from '@/state/simulation-mode';

const initialPhysics = usePhysicsState.getState();

describe('simulation mode', () => {
  beforeEach(() => {
    useSimulationMode.setState({ mode: DEFAULT_SIMULATION_MODE });
    useControlState.getState().resetToNeutral();
    usePhysicsState.setState(initialPhysics, true);
  });

  it('defaults to FaceCap kinematic poses plus XPBD soft tissue', () => {
    expect(useSimulationMode.getState().mode).toBe('facecap-xpbd');
  });

  it('switches mode without reloading or discarding the other mode settings', () => {
    useControlState.getState().setActivePose('Smile', {
      mode: 'preset',
      frameIndex: 4,
      activationValues: { mouthSmileLeft: 0.6 },
    });
    usePhysicsState.getState().setEnabled(true);
    usePhysicsState.getState().setDebugOverlay(true);
    usePhysicsState.getState().setSetting('damping', 8);
    const physicsBefore = usePhysicsState.getState();
    const controlBefore = {
      activePoseLabel: useControlState.getState().activePoseLabel,
      activeControlMode: useControlState.getState().activeControlMode,
      currentFrameIndex: useControlState.getState().currentFrameIndex,
      activationValues: useControlState.getState().activationValues,
    };

    useSimulationMode.getState().setMode('mediapipe-tissue');
    useSimulationMode.getState().setMode('facecap-xpbd');

    expect(useSimulationMode.getState().mode).toBe('facecap-xpbd');
    expect(useControlState.getState()).toMatchObject(controlBefore);
    expect(usePhysicsState.getState()).toMatchObject({
      enabled: physicsBefore.enabled,
      debugOverlay: physicsBefore.debugOverlay,
      preset: physicsBefore.preset,
      settings: physicsBefore.settings,
    });
  });

  it('ignores unknown modes', () => {
    useSimulationMode
      .getState()
      .setMode('unknown' as 'facecap-xpbd');

    expect(useSimulationMode.getState().mode).toBe('facecap-xpbd');
  });
});
