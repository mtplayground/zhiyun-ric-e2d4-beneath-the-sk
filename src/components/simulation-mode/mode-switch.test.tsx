import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import SimulationModeSwitch from '@/components/simulation-mode/mode-switch';
import {
  DEFAULT_SIMULATION_MODE,
  useSimulationMode,
} from '@/state/simulation-mode';

vi.mock('@/state/simulation-mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/state/simulation-mode')>();
  return {
    ...actual,
    useSimulationMode: Object.assign(
      (select: (state: ReturnType<typeof actual.useSimulationMode.getState>) => unknown) =>
        select(actual.useSimulationMode.getState()),
      actual.useSimulationMode,
    ),
  };
});

afterEach(() => {
  useSimulationMode.setState({ mode: DEFAULT_SIMULATION_MODE });
});

describe('simulation mode switch', () => {
  it('offers the current solver as the selected default and hides MediaPipe slots', () => {
    const html = renderToStaticMarkup(<SimulationModeSwitch />);

    expect(html).toContain('FaceCap + XPBD');
    expect(html).toContain('MediaPipe tissue');
    expect(html).toContain('value="facecap-xpbd"');
    expect(html).toContain('checked');
    expect(html).not.toContain('data-testid="landmark-dragging-slot"');
    expect(html).not.toContain('data-testid="phoneme-timeline-slot"');
  });

  it('shows empty landmark dragging and phoneme timeline slots only in MediaPipe tissue mode', () => {
    useSimulationMode.setState({ mode: 'mediapipe-tissue' });
    const html = renderToStaticMarkup(<SimulationModeSwitch />);

    expect(html).toContain('data-testid="landmark-dragging-slot"');
    expect(html).toContain('data-testid="phoneme-timeline-slot"');
    expect(html).toContain('Landmark dragging');
    expect(html).toContain('Phoneme timeline');
    expect(html).toContain('data-testid="phoneme-timeline"');
  });
});
