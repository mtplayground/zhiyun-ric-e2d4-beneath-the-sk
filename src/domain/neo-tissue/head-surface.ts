export type Vec3 = [number, number, number];

export type DisplayEye = {
  landmarkIds: readonly number[];
  center: Vec3;
  scleraRadius: number;
  irisLift: number;
  irisRadius: number;
};

export type DisplayHeadGeometry = {
  faceVertexCount: number;
  positions: Float32Array;
  indices: Uint32Array;
  ears: { positions: Float32Array; indices: Uint32Array };
  eyes: readonly DisplayEye[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  /** Width divided by height, including the rigid cranium and ears. */
  meshAspect: number;
};

/** Reject malformed display meshes before Three.js receives them. */
export function validateDisplayMesh(positions: ArrayLike<number>, indices: ArrayLike<number>) {
  if (positions.length % 3 !== 0 || indices.length % 3 !== 0) return false;
  for (let i = 0; i < positions.length; i += 1) if (!Number.isFinite(positions[i])) return false;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (![a, b, c].every(Number.isInteger) || a < 0 || b < 0 || c < 0 || a >= positions.length / 3 || b >= positions.length / 3 || c >= positions.length / 3) return false;
    const n = cross(subtract(at(positions, b), at(positions, a)), subtract(at(positions, c), at(positions, a)));
    if (dot(n, n) < 1e-12) return false;
  }
  return true;
}

const RIGHT_EYE = [33, 133, 159, 145, 160, 144, 158, 153] as const;
const LEFT_EYE = [263, 362, 386, 374, 387, 373, 385, 380] as const;
const EAR_LANDMARKS = [234, 454] as const;

/** Close the MediaPipe face mask with a rigid cranium, ears, and display eyes. */
export function buildDisplayHead(
  facePositions: ArrayLike<number>,
  faceTriangles: ArrayLike<number>,
): DisplayHeadGeometry {
  const faceVertexCount = facePositions.length / 3;
  if (faceVertexCount !== 468 || !Number.isInteger(faceVertexCount)) {
    throw new Error("Display head requires 468 MediaPipe landmarks");
  }
  const loop = longestBoundaryLoop(faceTriangles, faceVertexCount);
  if (loop.length < 8) throw new Error("Face boundary is not a closed mask");

  const positions = Array.from(facePositions, (value) => Number(value));
  const indices = Array.from(faceTriangles, (value) => Number(value));
  const bounds = boundsOf(facePositions, faceVertexCount);
  const width = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const height = Math.max(bounds.maxY - bounds.minY, 1e-6);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  // The reference closes the face mask with a broad spherical shell. Keep the
  // seam at the MediaPipe boundary and use an elliptical dome so the crown
  // remains rounded instead of collapsing into a pointed pole.
  const crownY = bounds.maxY + height * 0.34;
  const backZ = bounds.minZ - width * 0.52;
  const center: Vec3 = [cx, cy + height * 0.04, (bounds.minZ + backZ) / 2];
  const ringCount = 10;
  let previous = loop.slice();

  for (let ring = 1; ring < ringCount; ring += 1) {
    const t = ring / ringCount;
    const next: number[] = [];
    const dome = Math.sin((Math.PI / 2) * t);
    const scale = Math.cos((Math.PI / 2) * t) * 0.18 + 0.82 * (1 - dome);
    for (const landmarkId of loop) {
      const point = at(facePositions, landmarkId);
      const lateral = (point[0] - cx) * scale;
      const y = point[1] * (1 - dome) + (crownY - height * 0.04) * dome;
      const z = point[2] * (1 - dome) + backZ * dome;
      next.push(positions.length / 3);
      positions.push(cx + lateral, y, z);
    }
    appendStrip(indices, positions, previous, next, center);
    previous = next;
  }

  const pole = positions.length / 3;
  positions.push(cx, crownY, backZ * 0.52 + bounds.minZ * 0.48);
  for (let index = 0; index < previous.length; index += 1) {
    pushOutward(indices, positions, previous[index], previous[(index + 1) % previous.length], pole, center);
  }

  const ears = buildEars(facePositions);
  const eyes = [eyeFrom(facePositions, RIGHT_EYE), eyeFrom(facePositions, LEFT_EYE)];
  const box = boundsOf(positions, positions.length / 3);
  include(box, ears.positions);
  for (const eye of eyes) {
    expand(box, eye.center, eye.scleraRadius);
  }

  const result = {
    faceVertexCount,
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
    ears,
    eyes,
    minX: box.minX,
    maxX: box.maxX,
    minY: box.minY,
    maxY: box.maxY,
    minZ: box.minZ,
    maxZ: box.maxZ,
    meshAspect: Math.max(box.maxX - box.minX, 1e-6) / Math.max(box.maxY - box.minY, 1e-6),
  };
  if (!validateDisplayMesh(result.positions, result.indices) || !validateDisplayMesh(result.ears.positions, result.ears.indices)) {
    throw new Error("Display head contains degenerate triangles");
  }
  return result;
}

/** Copy solved face landmarks onto the display mesh and leave the cranium rigid. */
export function applyFaceSkin(rest: Float32Array, faceVertexCount: number, skin: ArrayLike<number>) {
  const next = rest.slice();
  const count = Math.min(faceVertexCount, Math.floor(skin.length / 3));
  for (let index = 0; index < count * 3; index += 1) next[index] = skin[index];
  return next;
}

export function letterboxSize(meshAspect: number) {
  if (meshAspect >= 1) return { width: "100%", maxHeight: "100%", aspectRatio: String(meshAspect) };
  return { height: "100%", maxWidth: "100%", aspectRatio: String(meshAspect) };
}

export function markerColor(group: string, landmarkId: number) {
  if (landmarkId === 13 || landmarkId === 14) return { name: "green", hex: "#16a34a" };
  if (group === "mouth-corners" || group === "upper-lip" || group === "lower-lip") {
    return { name: "yellow", hex: "#facc15" };
  }
  if (group === "forehead" || group === "brows" || group === "eyelids" || group === "eye-corners") {
    return { name: "amber", hex: "#f59e0b" };
  }
  return { name: "sand", hex: "#fdba74" };
}

function eyeFrom(face: ArrayLike<number>, landmarkIds: readonly number[]): DisplayEye {
  const points = landmarkIds.map((id) => at(face, id));
  const center = average(points);
  let radius = 0;
  for (const point of points) radius = Math.max(radius, distance(point, center));
  const scleraRadius = Math.max(radius * 0.62, 0.004);
  return {
    landmarkIds,
    center: [center[0], center[1], center[2] + scleraRadius * 0.2],
    scleraRadius,
    irisLift: scleraRadius * 0.78,
    irisRadius: scleraRadius * 0.46,
  };
}

function buildEars(face: ArrayLike<number>) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const landmarkId of EAR_LANDMARKS) {
    const anchor = at(face, landmarkId);
    addEar(positions, indices, anchor, anchor[0] >= 0 ? 1 : -1);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

function addEar(positions: number[], indices: number[], anchor: Vec3, outward: number) {
  const segments = 12;
  // Keep the inner ear rim on the landmark plane so it stays seated while the face poses.
  // The inner rim overlaps the facial boundary so ears remain seated while
  // landmarks move, rather than floating beside the cranium.
  const center: Vec3 = [anchor[0] + outward * 0.003, anchor[1] - 0.004, anchor[2]];
  const base = positions.length / 3;
  positions.push(center[0] + outward * 0.004, center[1], center[2]);
  for (let step = 0; step < segments; step += 1) {
    const angle = (step / segments) * Math.PI * 2;
    positions.push(
      center[0] + outward * 0.0035,
      center[1] + Math.cos(angle) * 0.02,
      center[2] + Math.sin(angle) * 0.011,
    );
  }
  const back = positions.length / 3;
  positions.push(center[0] - outward * 0.002, center[1], center[2] - 0.008);
  const focus: Vec3 = [center[0] + outward * 0.02, center[1], center[2]];
  for (let step = 0; step < segments; step += 1) {
    const rim = base + 1 + step;
    const next = base + 1 + ((step + 1) % segments);
    pushOutward(indices, positions, base, outward > 0 ? rim : next, outward > 0 ? next : rim, focus);
    pushOutward(indices, positions, outward > 0 ? rim : next, outward > 0 ? next : rim, back, focus);
  }
}

function appendStrip(
  indices: number[],
  positions: number[],
  inner: readonly number[],
  outer: readonly number[],
  center: Vec3,
) {
  for (let index = 0; index < inner.length; index += 1) {
    const a = inner[index];
    const b = inner[(index + 1) % inner.length];
    const c = outer[(index + 1) % outer.length];
    const d = outer[index];
    pushOutward(indices, positions, a, b, c, center);
    pushOutward(indices, positions, a, c, d, center);
  }
}

function pushOutward(
  indices: number[],
  positions: number[],
  a: number,
  b: number,
  c: number,
  center: Vec3,
) {
  const pa = xyz(positions, a);
  const pb = xyz(positions, b);
  const pc = xyz(positions, c);
  const normal = cross(subtract(pb, pa), subtract(pc, pa));
  const mid: Vec3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
  if (dot(normal, subtract(mid, center)) < 0) indices.push(a, c, b);
  else indices.push(a, b, c);
}

function longestBoundaryLoop(triangles: ArrayLike<number>, vertexCount: number) {
  const shared = new Map<string, number>();
  const directed: Array<[number, number]> = [];
  const add = (a: number, b: number) => {
    shared.set(edgeKey(a, b), (shared.get(edgeKey(a, b)) ?? 0) + 1);
    directed.push([a, b]);
  };
  for (let face = 0; face < triangles.length; face += 3) {
    add(triangles[face], triangles[face + 1]);
    add(triangles[face + 1], triangles[face + 2]);
    add(triangles[face + 2], triangles[face]);
  }
  const next = new Map<number, number[]>();
  for (const [a, b] of directed) {
    if (shared.get(edgeKey(a, b)) !== 1) continue;
    const list = next.get(a) ?? [];
    list.push(b);
    next.set(a, list);
  }
  const unused = new Set<string>();
  for (const [a, targets] of next) {
    for (const b of targets) unused.add(a + ":" + b);
  }
  let best: number[] = [];
  for (const token of Array.from(unused)) {
    if (!unused.has(token)) continue;
    const start = Number(token.split(":")[0]);
    const loop = [start];
    let current = start;
    for (let guard = 0; guard < vertexCount + 4; guard += 1) {
      const choice = (next.get(current) ?? []).find((candidate) => unused.has(current + ":" + candidate));
      if (choice === undefined) break;
      unused.delete(current + ":" + choice);
      if (choice === start) break;
      loop.push(choice);
      current = choice;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

function edgeKey(a: number, b: number) {
  return a < b ? a + ":" + b : b + ":" + a;
}

type Box = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

function boundsOf(values: ArrayLike<number>, count: number): Box {
  const box: Box = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  for (let index = 0; index < count; index += 1) {
    const point = at(values, index);
    box.minX = Math.min(box.minX, point[0]);
    box.maxX = Math.max(box.maxX, point[0]);
    box.minY = Math.min(box.minY, point[1]);
    box.maxY = Math.max(box.maxY, point[1]);
    box.minZ = Math.min(box.minZ, point[2]);
    box.maxZ = Math.max(box.maxZ, point[2]);
  }
  return box;
}

function include(box: Box, values: ArrayLike<number>) {
  for (let index = 0; index < values.length / 3; index += 1) expand(box, at(values, index), 0);
}

function expand(box: Box, point: Vec3, radius: number) {
  box.minX = Math.min(box.minX, point[0] - radius);
  box.maxX = Math.max(box.maxX, point[0] + radius);
  box.minY = Math.min(box.minY, point[1] - radius);
  box.maxY = Math.max(box.maxY, point[1] + radius);
  box.minZ = Math.min(box.minZ, point[2] - radius);
  box.maxZ = Math.max(box.maxZ, point[2] + radius);
}

function at(values: ArrayLike<number>, index: number): Vec3 {
  return [values[index * 3], values[index * 3 + 1], values[index * 3 + 2]];
}

function xyz(values: number[], index: number): Vec3 {
  return [values[index * 3], values[index * 3 + 1], values[index * 3 + 2]];
}

function average(points: Vec3[]): Vec3 {
  const sum = points.reduce<Vec3>((acc, point) => [acc[0] + point[0], acc[1] + point[1], acc[2] + point[2]], [0, 0, 0]);
  return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
