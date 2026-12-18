import { useEffect, useId, useState } from "react";

import {
  JAW_LANDMARK_ID,
  REFERENCE_CONTROL_LANDMARKS,
  boundsOf,
  dragEnabledForMode,
  jawAngleFromChinDrop,
  viewPlaneTargetFromPointer,
  writeLandmarkTarget,
  type Vec3,
} from "@/components/viewport/landmark-drag";
import { parseCanonicalFaceObj } from "@/domain/neo-tissue/build-body";
import { getNeoTissuePoseInput, setNeoTissuePoseInput } from "@/domain/neo-tissue/embed";

const CANONICAL_FACE_URL = "/data/canonical_face_model.obj";

export default function LandmarkControls({ mode }: { mode: string }) {
  const enabled = dragEnabledForMode(mode);
  const labelId = useId();
  const [rest, setRest] = useState<Float64Array | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    fetch(CANONICAL_FACE_URL)
      .then((response) => {
        if (!response.ok) throw new Error("Reference landmarks failed to load");
        return response.text();
      })
      .then((objText) => {
        if (!cancelled) setRest(parseCanonicalFaceObj(objText).positions);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error instanceof Error ? error.message : "Reference landmarks failed to load");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled) return null;

  const ids = REFERENCE_CONTROL_LANDMARKS.map((landmark) => landmark.id);
  const bounds = rest ? boundsOf(rest, ids) : null;

  function dropTarget(landmarkId: number, localX: number, localY: number, width: number, height: number) {
    if (!enabled || !rest || !bounds) return;
    const restPoint: Vec3 = [rest[landmarkId * 3], rest[landmarkId * 3 + 1], rest[landmarkId * 3 + 2]];
    const target = viewPlaneTargetFromPointer(restPoint, bounds, localX, localY, width, height);
    const pose = getNeoTissuePoseInput();
    const landmarkTargets = writeLandmarkTarget(pose.landmarkTargets, rest, landmarkId, target);
    const jawAngle =
      landmarkId === JAW_LANDMARK_ID ? jawAngleFromChinDrop(restPoint[1], target[1]) : pose.jawAngle;
    setNeoTissuePoseInput({ jawAngle, landmarkTargets });
  }

  return (
    <div className="grid gap-2" data-testid="landmark-controls">
      <p id={labelId} className="text-xs text-muted-foreground">
        Drag a reference landmark on the view plane. The solver keeps the target where you release it.
      </p>
      {failure ? <p role="alert">{failure}</p> : null}
      <div
        className="relative h-56 rounded-md border border-border bg-background"
        data-testid="landmark-drag-view"
        aria-labelledby={labelId}
      >
        {rest && bounds
          ? REFERENCE_CONTROL_LANDMARKS.map((landmark) => {
              const x = rest[landmark.id * 3];
              const y = rest[landmark.id * 3 + 1];
              const left = ((x - bounds.minX) / Math.max(bounds.maxX - bounds.minX, 1e-6)) * 100;
              const top = ((bounds.maxY - y) / Math.max(bounds.maxY - bounds.minY, 1e-6)) * 100;
              return (
                <button
                  key={landmark.id}
                  type="button"
                  data-testid={"landmark-handle-" + landmark.id}
                  data-group={landmark.group}
                  aria-label={landmark.label}
                  className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-telemetry-cyan bg-telemetry-cyan/80"
                  style={{ left: left + "%", top: top + "%" }}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const view = event.currentTarget.parentElement?.getBoundingClientRect();
                    if (!view) return;
                    dropTarget(landmark.id, event.clientX - view.left, event.clientY - view.top, view.width, view.height);
                  }}
                  onPointerUp={(event) => {
                    const view = event.currentTarget.parentElement?.getBoundingClientRect();
                    if (!view) return;
                    dropTarget(landmark.id, event.clientX - view.left, event.clientY - view.top, view.width, view.height);
                  }}
                />
              );
            })
          : null}
      </div>
    </div>
  );
}
