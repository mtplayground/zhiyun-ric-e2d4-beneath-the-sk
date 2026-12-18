export type Vec3 = [number, number, number];

export type ReferenceLandmark = {
  id: number;
  label: string;
  group:
    | "mouth-corners"
    | "upper-lip"
    | "lower-lip"
    | "eyelids"
    | "eye-corners"
    | "brows"
    | "forehead"
    | "jaw";
};

/** Reference controls dragged in the MediaPipe view, not every mesh vertex. */
export const REFERENCE_CONTROL_LANDMARKS: readonly ReferenceLandmark[] = [
  { id: 61, label: "Mouth corner", group: "mouth-corners" },
  { id: 291, label: "Mouth corner", group: "mouth-corners" },
  { id: 0, label: "Upper lip", group: "upper-lip" },
  { id: 13, label: "Upper lip", group: "upper-lip" },
  { id: 17, label: "Lower lip", group: "lower-lip" },
  { id: 14, label: "Lower lip", group: "lower-lip" },
  { id: 159, label: "Upper eyelid", group: "eyelids" },
  { id: 145, label: "Lower eyelid", group: "eyelids" },
  { id: 386, label: "Upper eyelid", group: "eyelids" },
  { id: 374, label: "Lower eyelid", group: "eyelids" },
  { id: 33, label: "Eye corner", group: "eye-corners" },
  { id: 133, label: "Eye corner", group: "eye-corners" },
  { id: 263, label: "Eye corner", group: "eye-corners" },
  { id: 362, label: "Eye corner", group: "eye-corners" },
  { id: 70, label: "Brow", group: "brows" },
  { id: 105, label: "Brow", group: "brows" },
  { id: 107, label: "Brow", group: "brows" },
  { id: 300, label: "Brow", group: "brows" },
  { id: 334, label: "Brow", group: "brows" },
  { id: 336, label: "Brow", group: "brows" },
  { id: 10, label: "Forehead", group: "forehead" },
  { id: 67, label: "Forehead", group: "forehead" },
  { id: 297, label: "Forehead", group: "forehead" },
  { id: 151, label: "Forehead", group: "forehead" },
  { id: 152, label: "Jaw", group: "jaw" },
];

export const JAW_LANDMARK_ID = 152;

/** Chin drop, in metres, that opens the jaw by one radian. */
export const JAW_METRES_PER_RADIAN = 0.04;

export function dragEnabledForMode(mode: string) {
  return mode === "mediapipe-tissue";
}

export function targetOnViewPlane(rest: Vec3, viewX: number, viewY: number): Vec3 {
  return [viewX, viewY, rest[2]];
}

export function jawAngleFromChinDrop(restY: number, targetY: number) {
  return (restY - targetY) / JAW_METRES_PER_RADIAN;
}

export function writeLandmarkTarget(
  current: Float64Array | null,
  restPositions: ArrayLike<number>,
  landmarkId: number,
  target: Vec3,
): Float64Array {
  const next = current ? Float64Array.from(current) : Float64Array.from(restPositions);
  const offset = landmarkId * 3;
  next[offset] = target[0];
  next[offset + 1] = target[1];
  next[offset + 2] = target[2];
  return next;
}

export type ViewBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export function boundsOf(positions: ArrayLike<number>, ids: readonly number[]): ViewBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const id of ids) {
    const x = positions[id * 3];
    const y = positions[id * 3 + 1];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY };
}

/** Map a pointer position in the reference view to a view-plane target. Depth stays at rest. */
export function viewPlaneTargetFromPointer(
  rest: Vec3,
  bounds: ViewBounds,
  localX: number,
  localY: number,
  viewWidth: number,
  viewHeight: number,
): Vec3 {
  const width = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const height = Math.max(bounds.maxY - bounds.minY, 1e-6);
  const x = bounds.minX + (localX / Math.max(viewWidth, 1)) * width;
  const y = bounds.maxY - (localY / Math.max(viewHeight, 1)) * height;
  return targetOnViewPlane(rest, x, y);
}
