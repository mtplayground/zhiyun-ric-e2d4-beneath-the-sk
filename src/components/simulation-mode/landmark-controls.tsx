import { useEffect, useId, useState, useSyncExternalStore } from "react";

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
import {
  canonicalFaceSurfacePath,
  getNeoTissuePoseInput,
  getNeoTissueViewFailure,
  reportNeoTissueViewFailure,
  setNeoTissuePoseInput,
  subscribeNeoTissuePoseInput,
  subscribeNeoTissueViewFailure,
} from "@/domain/neo-tissue/embed";

const CANONICAL_FACE_URL = "/data/canonical_face_model.obj";

export default function LandmarkControls({ mode }: { mode: string }) {
  const enabled = dragEnabledForMode(mode);
  const labelId = useId();
  const [surface, setSurface] = useState<{ positions: Float64Array; triangles: Uint32Array } | null>(null);
  const failure = useSyncExternalStore(subscribeNeoTissueViewFailure, getNeoTissueViewFailure, getNeoTissueViewFailure);
  const pose = useSyncExternalStore(subscribeNeoTissuePoseInput, getNeoTissuePoseInput, getNeoTissuePoseInput);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    fetch(CANONICAL_FACE_URL)
      .then((response) => {
        if (!response.ok) throw new Error("Reference landmarks failed to load");
        return response.text();
      })
      .then((objText) => {
        if (cancelled) return;
        const parsed = parseCanonicalFaceObj(objText);
        setSurface({ positions: parsed.positions, triangles: parsed.triangles });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          reportNeoTissueViewFailure(error instanceof Error ? error.message : "Reference landmarks failed to load");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled) return null;

  const rest = surface?.positions ?? null;
  const ids = REFERENCE_CONTROL_LANDMARKS.map((landmark) => landmark.id);
  const bounds = rest ? boundsOf(rest, ids) : null;
  const shown =
    rest && pose.landmarkTargets && pose.landmarkTargets.length === rest.length ? pose.landmarkTargets : rest;
  const facePath = shown && surface && bounds ? canonicalFaceSurfacePath(shown, surface.triangles, bounds) : "";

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
      {failure ? (
        <p role="alert" data-testid="landmark-face-error">
          {failure}
        </p>
      ) : null}
      <div
        className="relative h-56 overflow-hidden rounded-md border border-border bg-background"
        data-testid="landmark-drag-view"
        aria-labelledby={labelId}
      >
        {facePath ? (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            data-testid="landmark-face-surface"
            aria-hidden="true"
          >
            <path d={facePath} fill="rgba(148,163,184,0.38)" stroke="rgba(226,232,240,0.72)" strokeWidth="0.35" />
          </svg>
        ) : null}
        {rest && shown && bounds
          ? REFERENCE_CONTROL_LANDMARKS.map((landmark) => {
              const x = shown[landmark.id * 3];
              const y = shown[landmark.id * 3 + 1];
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
