import type { DisplayHeadGeometry } from "@/domain/neo-tissue/head-surface";
export type NeoTissuePoseInput = {
  jawAngle: number;
  landmarkTargets: Float64Array | null;
};

const neutralPoseInput: NeoTissuePoseInput = {
  jawAngle: 0,
  landmarkTargets: null,
};

let poseInput: NeoTissuePoseInput = neutralPoseInput;
const poseListeners = new Set<() => void>();

/** Shared pose input for later landmark and phoneme controls. */
export function getNeoTissuePoseInput(): NeoTissuePoseInput {
  return poseInput;
}

export function setNeoTissuePoseInput(next: NeoTissuePoseInput) {
  if (!Number.isFinite(next.jawAngle)) {
    throw new Error("Jaw angle must be finite");
  }
  if (next.landmarkTargets && !Array.from(next.landmarkTargets).every(Number.isFinite)) {
    throw new Error("Landmark targets must be finite");
  }
  poseInput = {
    jawAngle: next.jawAngle,
    landmarkTargets: next.landmarkTargets ? Float64Array.from(next.landmarkTargets) : null,
  };
  poseListeners.forEach((listener) => listener());
}

export function subscribeNeoTissuePoseInput(listener: () => void) {
  poseListeners.add(listener);
  return () => poseListeners.delete(listener);
}

let viewFailure: string | null = null;
const viewFailureListeners = new Set<() => void>();

/** Shared tissue-view failure for the landmark panel and the main viewport. */
export function getNeoTissueViewFailure() {
  return viewFailure;
}

export function reportNeoTissueViewFailure(message: string | null) {
  if (viewFailure === message) return;
  viewFailure = message;
  viewFailureListeners.forEach((listener) => listener());
}

export function subscribeNeoTissueViewFailure(listener: () => void) {
  viewFailureListeners.add(listener);
  return () => viewFailureListeners.delete(listener);
}

let displayHead: DisplayHeadGeometry | null = null;
let displaySkin: Float64Array | null = null;
const displayListeners = new Set<() => void>();

/** Last successfully built display head. A failed rebuild keeps this mesh. */
export function getDisplayHead() {
  return displayHead;
}

/** Solved face landmarks. The cranium does not follow this buffer. */
export function getNeoTissueSkin() {
  return displaySkin;
}

export function publishDisplayHead(head: DisplayHeadGeometry) {
  displayHead = head;
  displayListeners.forEach((listener) => listener());
}

export function publishNeoTissueSkin(skin: ArrayLike<number>) {
  if (!displaySkin || displaySkin.length !== skin.length) {
    displaySkin = Float64Array.from(skin);
    displayListeners.forEach((listener) => listener());
    return;
  }
  for (let index = 0; index < skin.length; index += 1) displaySkin[index] = skin[index];
}

export function subscribeDisplayHead(listener: () => void) {
  displayListeners.add(listener);
  return () => displayListeners.delete(listener);
}

export type FaceViewBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/** Project the canonical face triangles into the landmark panel's view plane. */
export function canonicalFaceSurfacePath(
  positions: ArrayLike<number>,
  triangles: ArrayLike<number>,
  bounds: FaceViewBounds,
): string {
  const width = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const height = Math.max(bounds.maxY - bounds.minY, 1e-6);
  let path = "";
  for (let face = 0; face < triangles.length; face += 3) {
    const corners = [triangles[face], triangles[face + 1], triangles[face + 2]];
    const points = corners.map((id) => {
      const x = ((positions[id * 3] - bounds.minX) / width) * 100;
      const y = ((bounds.maxY - positions[id * 3 + 1]) / height) * 100;
      return x.toFixed(2) + "," + y.toFixed(2);
    });
    path += "M" + points[0] + "L" + points[1] + "L" + points[2] + "Z";
  }
  return path;
}

/** True when wrapped offsets stay near the rest Face Cap skin already framed by the camera. */
export function wrappedFaceStaysInCamera(offsets: ArrayLike<number>, faceLocal: ArrayLike<number>) {
  if (offsets.length !== faceLocal.length || offsets.length < 3 || offsets.length % 3 !== 0) return false;
  const count = faceLocal.length / 3;
  let centerX = 0;
  let centerY = 0;
  let centerZ = 0;
  for (let index = 0; index < count; index += 1) {
    centerX += faceLocal[index * 3];
    centerY += faceLocal[index * 3 + 1];
    centerZ += faceLocal[index * 3 + 2];
  }
  centerX /= count;
  centerY /= count;
  centerZ /= count;
  let radiusSquared = 0;
  for (let index = 0; index < count; index += 1) {
    const dx = faceLocal[index * 3] - centerX;
    const dy = faceLocal[index * 3 + 1] - centerY;
    const dz = faceLocal[index * 3 + 2] - centerZ;
    radiusSquared += dx * dx + dy * dy + dz * dz;
  }
  const radius = Math.sqrt(radiusSquared / count);
  if (!(radius > 0)) return false;
  const limit = radius * 0.2;
  for (let index = 0; index < offsets.length; index += 1) {
    if (!Number.isFinite(offsets[index]) || Math.abs(offsets[index]) > limit) return false;
  }
  return true;
}

export type FaceCapTissueEmbedding = {
  vertexCount: number;
  triangles: Uint32Array;
  weights: Float32Array;
  residual: Float32Array;
  scale: number;
  translation: [number, number, number];
};

export function embedFaceCapOnTissue(
  faceLocal: ArrayLike<number>,
  skinRest: ArrayLike<number>,
  surfaceTriangles: ArrayLike<number>,
): FaceCapTissueEmbedding {
  if (faceLocal.length % 3 !== 0 || skinRest.length < 9 || surfaceTriangles.length < 3) {
    throw new Error("Face Cap skin or MediaPipe tissue surface is incomplete");
  }
  const faceCount = faceLocal.length / 3;
  const faceCentroid = centroid(faceLocal, faceCount);
  const skinCount = skinRest.length / 3;
  const skinCentroid = centroid(skinRest, skinCount);
  const faceRadius = radius(faceLocal, faceCount, faceCentroid);
  const skinRadius = radius(skinRest, skinCount, skinCentroid);
  if (!(faceRadius > 0) || !(skinRadius > 0)) {
    throw new Error("Cannot wrap a degenerate Face Cap skin onto the tissue");
  }
  const scale = skinRadius / faceRadius;
  const translation: [number, number, number] = [
    skinCentroid[0] - faceCentroid[0] * scale,
    skinCentroid[1] - faceCentroid[1] * scale,
    skinCentroid[2] - faceCentroid[2] * scale,
  ];
  const triangles = new Uint32Array(faceCount * 3);
  const weights = new Float32Array(faceCount * 3);
  const residual = new Float32Array(faceCount * 3);
  for (let vertex = 0; vertex < faceCount; vertex += 1) {
    const mapped = mappedPoint(faceLocal, vertex, scale, translation);
    let bestDistance = Number.POSITIVE_INFINITY;
    let bestTriangle = 0;
    let bestWeights: [number, number, number] = [1, 0, 0];
    let bestPoint: [number, number, number] = [0, 0, 0];
    for (let face = 0; face < surfaceTriangles.length; face += 3) {
      const ids = [surfaceTriangles[face], surfaceTriangles[face + 1], surfaceTriangles[face + 2]];
      const hit = closestOnTriangle(mapped, point(skinRest, ids[0]), point(skinRest, ids[1]), point(skinRest, ids[2]));
      const distance = lengthSquared(subtract(mapped, hit.point));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestTriangle = face;
        bestWeights = hit.weights;
        bestPoint = hit.point;
      }
    }
    triangles[vertex * 3] = surfaceTriangles[bestTriangle];
    triangles[vertex * 3 + 1] = surfaceTriangles[bestTriangle + 1];
    triangles[vertex * 3 + 2] = surfaceTriangles[bestTriangle + 2];
    weights.set(bestWeights, vertex * 3);
    const offset = subtract(mapped, bestPoint);
    residual.set(offset, vertex * 3);
  }
  return { vertexCount: faceCount, triangles, weights, residual, scale, translation };
}

export function evaluateFaceCapOffsets(
  embedding: FaceCapTissueEmbedding,
  skinSimulated: ArrayLike<number>,
  faceLocal: ArrayLike<number>,
): Float32Array {
  const offsets = new Float32Array(embedding.vertexCount * 3);
  for (let vertex = 0; vertex < embedding.vertexCount; vertex += 1) {
    const base = vertex * 3;
    const simulated: [number, number, number] = [0, 0, 0];
    for (let corner = 0; corner < 3; corner += 1) {
      const landmark = embedding.triangles[base + corner];
      const weight = embedding.weights[base + corner];
      simulated[0] += weight * skinSimulated[landmark * 3];
      simulated[1] += weight * skinSimulated[landmark * 3 + 1];
      simulated[2] += weight * skinSimulated[landmark * 3 + 2];
    }
    const wrapped = [
      simulated[0] + embedding.residual[base],
      simulated[1] + embedding.residual[base + 1],
      simulated[2] + embedding.residual[base + 2],
    ];
    const local = [
      (wrapped[0] - embedding.translation[0]) / embedding.scale,
      (wrapped[1] - embedding.translation[1]) / embedding.scale,
      (wrapped[2] - embedding.translation[2]) / embedding.scale,
    ];
    offsets[base] = local[0] - faceLocal[base];
    offsets[base + 1] = local[1] - faceLocal[base + 1];
    offsets[base + 2] = local[2] - faceLocal[base + 2];
  }
  return offsets;
}

function centroid(values: ArrayLike<number>, count: number): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  for (let index = 0; index < count; index += 1) {
    sum[0] += values[index * 3];
    sum[1] += values[index * 3 + 1];
    sum[2] += values[index * 3 + 2];
  }
  return [sum[0] / count, sum[1] / count, sum[2] / count];
}

function radius(values: ArrayLike<number>, count: number, center: [number, number, number]) {
  let sum = 0;
  for (let index = 0; index < count; index += 1) {
    sum += lengthSquared(subtract(point(values, index), center));
  }
  return Math.sqrt(sum / count);
}

function mappedPoint(
  values: ArrayLike<number>,
  index: number,
  scale: number,
  translation: [number, number, number],
): [number, number, number] {
  return [
    values[index * 3] * scale + translation[0],
    values[index * 3 + 1] * scale + translation[1],
    values[index * 3 + 2] * scale + translation[2],
  ];
}

function point(values: ArrayLike<number>, index: number): [number, number, number] {
  return [values[index * 3], values[index * 3 + 1], values[index * 3 + 2]];
}

function subtract(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(a: [number, number, number], factor: number): [number, number, number] {
  return [a[0] * factor, a[1] * factor, a[2] * factor];
}

function dot(a: [number, number, number], b: [number, number, number]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function lengthSquared(a: [number, number, number]) {
  return dot(a, a);
}

function closestOnTriangle(
  p: [number, number, number],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
): { point: [number, number, number]; weights: [number, number, number] } {
  const ab = subtract(b, a);
  const ac = subtract(c, a);
  const ap = subtract(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return { point: a, weights: [1, 0, 0] };
  const bp = subtract(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return { point: b, weights: [0, 1, 0] };
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return { point: add(a, scale(ab, v)), weights: [1 - v, v, 0] };
  }
  const cp = subtract(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return { point: c, weights: [0, 0, 1] };
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return { point: add(a, scale(ac, w)), weights: [1 - w, 0, w] };
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return { point: add(b, scale(subtract(c, b), w)), weights: [0, 1 - w, w] };
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return { point: add(a, add(scale(ab, v), scale(ac, w))), weights: [1 - v - w, v, w] };
}
