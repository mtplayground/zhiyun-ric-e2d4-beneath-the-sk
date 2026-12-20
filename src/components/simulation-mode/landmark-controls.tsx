import { useEffect, useId, useRef, useSyncExternalStore } from "react";

import {
  JAW_LANDMARK_ID,
  REFERENCE_CONTROL_LANDMARKS,
  jawAngleFromChinDrop,
  writeLandmarkTarget,
  dragEnabledForMode,
  type Vec3,
} from "@/components/viewport/landmark-drag";
import { ShadedHeadCanvas } from "@/components/viewport/neo-tissue-runtime";
import { parseCanonicalFaceObj } from "@/domain/neo-tissue/build-body";
import {
  getNeoTissuePoseInput,
  getNeoTissueViewFailure,
  setNeoTissuePoseInput,
  subscribeNeoTissueViewFailure,
} from "@/domain/neo-tissue/embed";
import { markerColor } from "@/domain/neo-tissue/head-surface";

const CANONICAL_FACE_URL = "/data/canonical_face_model.obj";

export default function LandmarkControls({ mode }: { mode: string }) {
  const enabled = dragEnabledForMode(mode);
  const labelId = useId();
  const restRef = useRef<Float64Array | null>(null);
  const pointerToTarget = useRef<
    ((rest: Vec3, localX: number, localY: number, width: number, height: number) => Vec3) | null
  >(null);
  const failure = useSyncExternalStore(subscribeNeoTissueViewFailure, getNeoTissueViewFailure, getNeoTissueViewFailure);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    fetch(CANONICAL_FACE_URL)
      .then((response) => {
        if (!response.ok) throw new Error("Reference landmarks failed to load");
        return response.text();
      })
      .then((objText) => {
        if (!cancelled) restRef.current = parseCanonicalFaceObj(objText).positions;
      })
      .catch(() => {
        if (!cancelled) restRef.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled) return null;

  function dropTarget(landmarkId: number, localX: number, localY: number, width: number, height: number) {
    const rest = restRef.current;
    const project = pointerToTarget.current;
    if (!rest || !project) return;
    const restPoint: Vec3 = [rest[landmarkId * 3], rest[landmarkId * 3 + 1], rest[landmarkId * 3 + 2]];
    const target = project(restPoint, localX, localY, width, height);
    const pose = getNeoTissuePoseInput();
    const landmarkTargets = writeLandmarkTarget(pose.landmarkTargets, rest, landmarkId, target);
    const jawAngle = landmarkId === JAW_LANDMARK_ID ? jawAngleFromChinDrop(restPoint[1], target[1]) : pose.jawAngle;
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
        className="relative flex h-56 items-center justify-center overflow-hidden rounded-md border border-border bg-background"
        data-testid="landmark-drag-view"
        aria-labelledby={labelId}
      >
        <ShadedHeadCanvas
          interactive
          onViewPlane={(project) => {
            pointerToTarget.current = project;
          }}
        >
          {REFERENCE_CONTROL_LANDMARKS.map((landmark) => {
            const color = markerColor(landmark.group, landmark.id);
            return (
              <button
                key={landmark.id}
                type="button"
                data-testid={"landmark-handle-" + landmark.id}
                data-group={landmark.group}
                data-color={color.name}
                aria-label={landmark.label}
                className="absolute z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/30"
                style={{ left: "50%", top: "50%", background: color.hex }}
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
          })}
        </ShadedHeadCanvas>
      </div>
    </div>
  );
}
