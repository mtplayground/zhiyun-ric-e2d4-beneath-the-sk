import {
  CANONICAL_CENTIMETRES_TO_METRES,
  JAW_HINGE_LANDMARK_IDS,
  MANDIBLE_LANDMARK_IDS,
  MUSCLE_DEFINITIONS,
  MUSCLE_DEPTH_M,
  MUSCLE_THICKNESS_M,
  TISSUE_MATERIAL,
  TISSUE_THICKNESS_M,
  type MuscleId,
} from "@/domain/neo-tissue/anatomy";
import { MEDIAPIPE_CANONICAL_FACE_LICENSE } from "@/domain/neo-tissue/license";

export type Vec3 = [number, number, number];

export type MuscleAttachment = {
  landmarkId: number;
  skinNode: number;
  muscleNode: number;
};

export type MuscleLayer = {
  id: MuscleId;
  name: string;
  region: string;
  landmarkIds: readonly number[];
  nodeIndices: number[];
  tetrahedra: Uint32Array;
  attachments: MuscleAttachment[];
};

export type NeoTissueBody = {
  coordinateSystem: {
    length: "m";
    mass: "kg";
    time: "s";
    up: "+y";
    outOfFace: "+z";
  };
  material: {
    youngsModulusPa: number;
    poissonRatio: number;
    densityKgPerM3: number;
  };
  licenseNotice: string;
  landmarkCount: number;
  skinPositions: Float64Array;
  tissueNodes: Float64Array;
  tissueTetrahedra: Uint32Array;
  muscleNodes: Float64Array;
  muscleOuterCount: number;
  muscles: MuscleLayer[];
  jaw: {
    axisOrigin: Vec3;
    axisDirection: Vec3;
    hingeLandmarkIds: readonly number[];
    mandibleLandmarkIds: readonly number[];
  };
};

type Surface = {
  positions: Float64Array;
  triangles: Uint32Array;
};

export function parseCanonicalFaceObj(objText: string): Surface {
  const positions: number[] = [];
  const triangles: number[] = [];

  for (const rawLine of objText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("v ")) {
      const parts = line.split(/\s+/);
      const scale = CANONICAL_CENTIMETRES_TO_METRES;
      positions.push(Number(parts[1]) * scale, Number(parts[2]) * scale, Number(parts[3]) * scale);
    } else if (line.startsWith("f ")) {
      const corners = line
        .split(/\s+/)
        .slice(1)
        .map((token) => Number(token.split("/")[0]) - 1);
      if (corners.length !== 3 || corners.some((index) => !Number.isInteger(index) || index < 0)) {
        throw new Error("Canonical face model faces must be triangles");
      }
      triangles.push(...corners);
    }
  }

  if (positions.length !== 468 * 3) {
    throw new Error("Expected 468 MediaPipe landmarks, received " + positions.length / 3);
  }

  return {
    positions: Float64Array.from(positions),
    triangles: Uint32Array.from(triangles),
  };
}

function vertexNormals(surface: Surface): Float64Array {
  const normals = new Float64Array(surface.positions.length);
  const triangles = surface.triangles;
  for (let face = 0; face < triangles.length; face += 3) {
    const ia = triangles[face];
    const ib = triangles[face + 1];
    const ic = triangles[face + 2];
    const ab = subtract(at(surface.positions, ib), at(surface.positions, ia));
    const ac = subtract(at(surface.positions, ic), at(surface.positions, ia));
    const normal = cross(ab, ac);
    addInto(normals, ia, normal);
    addInto(normals, ib, normal);
    addInto(normals, ic, normal);
  }
  for (let index = 0; index < normals.length; index += 3) {
    const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]);
    if (length < 1e-12) {
      normals[index] = 0;
      normals[index + 1] = 0;
      normals[index + 2] = 1;
    } else {
      normals[index] /= length;
      normals[index + 1] /= length;
      normals[index + 2] /= length;
    }
  }
  return normals;
}

function offsetAlongNormal(
  positions: Float64Array,
  normals: Float64Array,
  indices: readonly number[],
  distance: number,
): Float64Array {
  const out = new Float64Array(indices.length * 3);
  indices.forEach((landmarkId, slot) => {
    const base = landmarkId * 3;
    out[slot * 3] = positions[base] - normals[base] * distance;
    out[slot * 3 + 1] = positions[base + 1] - normals[base + 1] * distance;
    out[slot * 3 + 2] = positions[base + 2] - normals[base + 2] * distance;
  });
  return out;
}

export function tetrahedronVolume(
  nodes: Float64Array,
  a: number,
  b: number,
  c: number,
  d: number,
): number {
  const ab = subtract(at(nodes, b), at(nodes, a));
  const ac = subtract(at(nodes, c), at(nodes, a));
  const ad = subtract(at(nodes, d), at(nodes, a));
  return dot(cross(ab, ac), ad) / 6;
}

function appendPrism(
  target: number[],
  nodes: number[],
  a: number,
  b: number,
  c: number,
  aInner: number,
  bInner: number,
  cInner: number,
  thickness: number,
) {
  const corners = [a, b, c, aInner, bInner, cInner];
  const local = corners.map((index) => pointAt(nodes, index));
  const split = findPositiveSplit(local);
  if (split) {
    for (const cell of split) target.push(corners[cell[0]], corners[cell[1]], corners[cell[2]], corners[cell[3]]);
    return;
  }

  const face = normalize(cross(subtract(local[1], local[0]), subtract(local[2], local[0])));
  const extra = [0, 1, 2].map((corner) => {
    const index = nodes.length / 3;
    nodes.push(
      local[corner][0] - face[0] * thickness,
      local[corner][1] - face[1] * thickness,
      local[corner][2] - face[2] * thickness,
    );
    return index;
  });
  const fallback = findPositiveSplit([
    local[0],
    local[1],
    local[2],
    pointAt(nodes, extra[0]),
    pointAt(nodes, extra[1]),
    pointAt(nodes, extra[2]),
  ]);
  if (!fallback) throw new Error("Tissue prism produced a non-positive tetrahedron");
  const ids = [a, b, c, extra[0], extra[1], extra[2]];
  for (const cell of fallback) target.push(ids[cell[0]], ids[cell[1]], ids[cell[2]], ids[cell[3]]);
}

export function buildNeoTissueBody(objText: string): NeoTissueBody {
  const surface = parseCanonicalFaceObj(objText);
  const normals = vertexNormals(surface);
  const landmarkIds = Array.from({ length: 468 }, (_, index) => index);
  const inner = offsetAlongNormal(surface.positions, normals, landmarkIds, TISSUE_THICKNESS_M);
  const tissueNodeValues = [...surface.positions, ...inner];

  const tissueCells: number[] = [];
  for (let face = 0; face < surface.triangles.length; face += 3) {
    const a = surface.triangles[face];
    const b = surface.triangles[face + 1];
    const c = surface.triangles[face + 2];
    appendPrism(tissueCells, tissueNodeValues, a, b, c, a + 468, b + 468, c + 468, TISSUE_THICKNESS_M);
  }

  const muscleLandmarkIds = MUSCLE_DEFINITIONS.flatMap((muscle) => [...muscle.landmarkIds]);
  const muscleOuter = offsetAlongNormal(surface.positions, normals, muscleLandmarkIds, MUSCLE_DEPTH_M);
  const muscleInner = offsetAlongNormal(
    surface.positions,
    normals,
    muscleLandmarkIds,
    MUSCLE_DEPTH_M + MUSCLE_THICKNESS_M,
  );
  const muscleNodeValues = [...muscleOuter, ...muscleInner];
  const muscleOuterCount = muscleLandmarkIds.length;

  let cursor = 0;
  const muscles: MuscleLayer[] = MUSCLE_DEFINITIONS.map((definition) => {
    const nodeIndices = definition.landmarkIds.map(() => cursor++);
    const slot = new Map<number, number>(definition.landmarkIds.map((id, index) => [id, nodeIndices[index]]));
    const cells: number[] = [];
    for (let face = 0; face < surface.triangles.length; face += 3) {
      const corners = [surface.triangles[face], surface.triangles[face + 1], surface.triangles[face + 2]];
      if (!corners.every((id) => slot.has(id))) continue;
      const ma = slot.get(corners[0])!;
      const mb = slot.get(corners[1])!;
      const mc = slot.get(corners[2])!;
      appendPrism(
        cells,
        muscleNodeValues,
        ma,
        mb,
        mc,
        ma + muscleOuterCount,
        mb + muscleOuterCount,
        mc + muscleOuterCount,
        MUSCLE_THICKNESS_M,
      );
    }
    if (cells.length === 0) {
      throw new Error(definition.name + " did not cover any canonical triangles");
    }
    return {
      id: definition.id,
      name: definition.name,
      region: definition.region,
      landmarkIds: definition.landmarkIds,
      nodeIndices,
      tetrahedra: Uint32Array.from(cells),
      attachments: definition.landmarkIds.map((landmarkId, index) => ({
        landmarkId,
        skinNode: landmarkId,
        muscleNode: nodeIndices[index],
      })),
    };
  });

  const hingeA = at(surface.positions, JAW_HINGE_LANDMARK_IDS[0]);
  const hingeB = at(surface.positions, JAW_HINGE_LANDMARK_IDS[1]);
  const axis = normalize(subtract(hingeB, hingeA));

  return {
    coordinateSystem: {
      length: "m",
      mass: "kg",
      time: "s",
      up: "+y",
      outOfFace: "+z",
    },
    material: { ...TISSUE_MATERIAL },
    licenseNotice: MEDIAPIPE_CANONICAL_FACE_LICENSE,
    landmarkCount: 468,
    skinPositions: surface.positions.slice(),
    tissueNodes: Float64Array.from(tissueNodeValues),
    tissueTetrahedra: Uint32Array.from(tissueCells),
    muscleNodes: Float64Array.from(muscleNodeValues),
    muscleOuterCount,
    muscles,
    jaw: {
      axisOrigin: hingeA,
      axisDirection: axis,
      hingeLandmarkIds: JAW_HINGE_LANDMARK_IDS,
      mandibleLandmarkIds: MANDIBLE_LANDMARK_IDS,
    },
  };
}

export function applyJawAngle(body: NeoTissueBody, angleRadians: number): Float64Array {
  if (!Number.isFinite(angleRadians)) {
    throw new Error("Jaw angle must be finite");
  }
  const posed = body.skinPositions.slice();
  const origin = body.jaw.axisOrigin;
  const axis = body.jaw.axisDirection;
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);
  for (const landmarkId of body.jaw.mandibleLandmarkIds) {
    const point = at(posed, landmarkId);
    const rotated = rotateAroundAxis(point, origin, axis, cos, sin);
    posed.set(rotated, landmarkId * 3);
  }
  return posed;
}

export function dragSkinWithMuscles(body: NeoTissueBody, muscleDelta: ArrayLike<number>): Float64Array {
  if (muscleDelta.length < body.muscleOuterCount * 3) {
    throw new Error("Muscle drag displacement is missing outer muscle nodes");
  }
  const skin = body.skinPositions.slice();
  for (const muscle of body.muscles) {
    for (const attachment of muscle.attachments) {
      const offset = attachment.muscleNode * 3;
      const skinOffset = attachment.skinNode * 3;
      skin[skinOffset] += muscleDelta[offset];
      skin[skinOffset + 1] += muscleDelta[offset + 1];
      skin[skinOffset + 2] += muscleDelta[offset + 2];
    }
  }
  return skin;
}

function at(values: Float64Array, index: number): Vec3 {
  const offset = index * 3;
  return [values[offset], values[offset + 1], values[offset + 2]];
}

function pointAt(values: ArrayLike<number>, index: number): Vec3 {
  const offset = index * 3;
  return [values[offset], values[offset + 1], values[offset + 2]];
}

function signedVolume(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  return dot(cross(subtract(b, a), subtract(c, a)), subtract(d, a)) / 6;
}

const PRISM_SPLITS: Array<Array<[number, number, number, number]>> = [
  [
    [0, 1, 2, 3],
    [1, 2, 4, 3],
    [2, 5, 4, 3],
  ],
  [
    [0, 1, 2, 5],
    [0, 1, 5, 4],
    [0, 4, 5, 3],
  ],
  [
    [0, 1, 2, 4],
    [1, 2, 5, 4],
    [0, 1, 4, 3],
  ],
];

function findPositiveSplit(local: Vec3[]): Array<[number, number, number, number]> | null {
  const permutations = [
    [0, 1, 2, 3, 4, 5],
    [0, 2, 1, 3, 5, 4],
  ];
  for (const permutation of permutations) {
    const ordered = permutation.map((index) => local[index]);
    for (const pattern of PRISM_SPLITS) {
      if (pattern.every(([a, b, c, d]) => signedVolume(ordered[a], ordered[b], ordered[c], ordered[d]) > 1e-14)) {
        return pattern.map(([a, b, c, d]) => [permutation[a], permutation[b], permutation[c], permutation[d]]);
      }
    }
  }
  return null;
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function addInto(target: Float64Array, index: number, value: Vec3) {
  const offset = index * 3;
  target[offset] += value[0];
  target[offset + 1] += value[1];
  target[offset + 2] += value[2];
}

function normalize(value: Vec3): Vec3 {
  const length = Math.hypot(value[0], value[1], value[2]);
  if (length < 1e-12) throw new Error("Jaw hinge axis is degenerate");
  return [value[0] / length, value[1] / length, value[2] / length];
}

function rotateAroundAxis(point: Vec3, origin: Vec3, axis: Vec3, cos: number, sin: number): Vec3 {
  const relative = subtract(point, origin);
  const parallelScale = dot(relative, axis);
  const parallel: Vec3 = [axis[0] * parallelScale, axis[1] * parallelScale, axis[2] * parallelScale];
  const perpendicular = subtract(relative, parallel);
  const crossed = cross(axis, relative);
  return [
    origin[0] + parallel[0] + perpendicular[0] * cos + crossed[0] * sin,
    origin[1] + parallel[1] + perpendicular[1] * cos + crossed[1] * sin,
    origin[2] + parallel[2] + perpendicular[2] * cos + crossed[2] * sin,
  ];
}
