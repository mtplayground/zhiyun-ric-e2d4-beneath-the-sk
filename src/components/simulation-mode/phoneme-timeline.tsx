import { useEffect, useState } from "react";

import { parseCanonicalFaceObj } from "@/domain/neo-tissue/build-body";
import { setNeoTissuePoseInput } from "@/domain/neo-tissue/embed";
import {
  PHONEME_NAMES,
  REFERENCE_PHONEME_TABLE,
  parsePhonemeText,
  poseToJawRadians,
  poseToLandmarkTargets,
  referencePose,
  sampleTimeline,
  timelineDuration,
  timelineFromPhonemes,
  type PhonemeName,
  type TimelineCue,
  type VisemePose,
} from "@/domain/neo-tissue/visemes";

const fields = [
  ["jawDegrees", "Jaw deg"],
  ["spreadMm", "Spread mm"],
  ["protrudeMm", "Protrude mm"],
  ["closeMm", "Close mm"],
  ["tuckMm", "Tuck mm"],
] as const;

export default function PhonemeTimeline({ mode }: { mode: string }) {
  const [rows, setRows] = useState<VisemePose[]>(() => REFERENCE_PHONEME_TABLE.map((row) => ({ ...row })));
  const [cues, setCues] = useState<TimelineCue[]>([]);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<PhonemeName>("rest");
  const [playing, setPlaying] = useState(false);
  const [rest, setRest] = useState<Float64Array | null>(null);

  useEffect(() => {
    if (mode !== "mediapipe-tissue") return undefined;
    let cancelled = false;
    fetch("/data/canonical_face_model.obj")
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error("Phoneme preview mesh unavailable"))))
      .then((objText) => {
        if (!cancelled) setRest(parseCanonicalFaceObj(objText).positions);
      })
      .catch(() => {
        if (!cancelled) setRest(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  useEffect(() => {
    if (!playing || cues.length === 0) return undefined;
    const started = performance.now();
    const duration = timelineDuration(cues);
    let frame = 0;
    const tick = (now: number) => {
      const time = Math.min(duration, (now - started) / 1000);
      sendPose(sampleTimeline(cues, time), rest);
      if (time < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, cues, rest]);

  if (mode !== "mediapipe-tissue") return null;

  function sendPose(pose: VisemePose, positions: Float64Array | null) {
    setNeoTissuePoseInput({
      jawAngle: poseToJawRadians(pose),
      landmarkTargets: positions ? poseToLandmarkTargets(pose, positions) : null,
    });
  }

  function poseRest() {
    setPreview("rest");
    sendPose(referencePose("rest"), rest);
  }

  function edit(name: PhonemeName, key: (typeof fields)[number][0], value: number) {
    const next = rows.map((row) => (row.name === name ? { ...row, [key]: value } : row));
    setRows(next);
    const pose = next.find((row) => row.name === name) ?? referencePose(name);
    setPreview(name);
    sendPose(pose, rest);
  }

  return (
    <div className="grid gap-3" data-testid="phoneme-timeline">
      <p className="text-xs text-muted-foreground">
        Previewing {preview}. Vowels last 0.16 s and consonants 0.09 s, with rest at both ends.
      </p>
      <div className="max-h-64 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="p-1 text-left">Phoneme</th>
              {fields.map(([, label]) => (
                <th key={label} className="p-1 text-left">{label}</th>
              ))}
              <th className="p-1" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} data-phoneme={row.name}>
                <td className="p-1 font-mono">{row.name}</td>
                {fields.map(([key]) => (
                  <td key={key} className="p-1">
                    <input
                      aria-label={row.name + " " + key}
                      className="w-16 rounded border border-border bg-background px-1 py-0.5"
                      type="number"
                      step="0.1"
                      value={row[key]}
                      onChange={(event) => edit(row.name, key, Number(event.currentTarget.value))}
                    />
                  </td>
                ))}
                <td className="p-1">
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1"
                    onClick={() => {
                      setCues((current) => {
                        const middle = current.filter(
                          (cue, index) => cue.name !== "rest" || (index !== 0 && index !== current.length - 1),
                        );
                        return timelineFromPhonemes([...middle.map((cue) => cue.name), row.name], rows);
                      });
                      setPreview(row.name);
                      sendPose(row, rest);
                    }}
                  >
                    Add
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="grid gap-1 text-xs">
        Word or phoneme names
        <input
          aria-label="Phoneme text"
          className="rounded border border-border bg-background px-2 py-1"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="phoneme-build"
          className="rounded border border-border px-2 py-1 text-xs"
          onClick={() => {
            const next = timelineFromPhonemes(parsePhonemeText(text), rows);
            setCues(next);
            const posed = next.find((cue) => cue.name !== "rest")?.pose ?? referencePose("rest");
            setPreview(posed.name);
            sendPose(posed, rest);
          }}
        >
          Build timeline
        </button>
        <button
          type="button"
          data-testid="phoneme-play"
          className="rounded border border-border px-2 py-1 text-xs"
          aria-pressed={playing}
          onClick={() => setPlaying(true)}
          disabled={cues.length === 0 || playing}
        >
          {playing ? "Playing" : "Play"}
        </button>
        <button
          type="button"
          data-testid="phoneme-clear"
          className="rounded border border-border px-2 py-1 text-xs"
          onClick={() => {
            setCues([]);
            setPlaying(false);
            poseRest();
          }}
        >
          Clear
        </button>
      </div>
      <ol className="grid gap-1 font-mono text-xs" data-testid="phoneme-cues">
        {cues.map((cue, index) => (
          <li key={cue.name + "-" + index}>
            {cue.name} {cue.duration.toFixed(2)}s
          </li>
        ))}
      </ol>
      <p className="sr-only">{PHONEME_NAMES.join(" ")}</p>
    </div>
  );
}
