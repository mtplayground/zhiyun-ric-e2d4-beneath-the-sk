import { SIMULATION_MODES, useSimulationMode } from '@/state/simulation-mode';
import LandmarkControls from '@/components/simulation-mode/landmark-controls';
import PhonemeTimeline from '@/components/simulation-mode/phoneme-timeline';

const emptySlots = [
  {
    id: 'landmark-dragging',
    title: 'Landmark dragging',
    testId: 'landmark-dragging-slot',
  },
  {
    id: 'phoneme-timeline',
    title: 'Phoneme timeline',
    testId: 'phoneme-timeline-slot',
  },
] as const;

export default function SimulationModeSwitch() {
  const mode = useSimulationMode((state) => state.mode);
  const setMode = useSimulationMode((state) => state.setMode);

  return (
    <section
      aria-labelledby="simulation-mode-title"
      data-testid="simulation-mode-switch"
      className="grid gap-4 rounded-md border border-border bg-card p-4"
    >
      <div className="grid gap-1">
        <h2 id="simulation-mode-title" className="text-sm font-medium">
          Simulation mode
        </h2>
        <p className="text-xs text-muted-foreground">
          Switching mode keeps the other mode&apos;s settings. The page does not
          reload.
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label="Simulation mode"
        className="grid gap-2 sm:grid-cols-2"
      >
        {SIMULATION_MODES.map((option) => {
          const selected = mode === option.id;

          return (
            <label
              key={option.id}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-secondary/50 p-3"
            >
              <input
                type="radio"
                name="simulation-mode"
                value={option.id}
                checked={selected}
                className="mt-1"
                onChange={() => setMode(option.id)}
              />
              <span className="grid gap-1">
                <span className="text-sm font-medium">{option.label}</span>
                <span className="text-xs text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {mode === 'mediapipe-tissue' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {emptySlots.map((slot) => (
            <section
              key={slot.id}
              aria-label={slot.title}
              data-testid={slot.testId}
              data-slot="active"
              className="grid min-h-24 content-start gap-1 rounded-md border border-dashed border-border bg-secondary/40 p-3"
            >
              <h3 className="text-sm font-medium">{slot.title}</h3>
              {slot.id === 'landmark-dragging' ? (
                <LandmarkControls mode={mode} />
              ) : (
                <PhonemeTimeline mode={mode} />
              )}
            </section>
          ))}
        </div>
      ) : null}
    </section>
  );
}
