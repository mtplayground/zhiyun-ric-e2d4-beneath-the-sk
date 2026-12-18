import {
  ATTACHMENT_STIFFNESS_N_PER_M,
  GENERIC_FIBRE_SET,
  GRAVITY_ACCELERATION_M_S2,
  HILL_FIBRE,
  TISSUE_MATERIAL,
} from "@/domain/neo-tissue/anatomy";
import type { NeoTissueBody } from "@/domain/neo-tissue/build-body";

export type NeoTissueModel = {
  restPositions: Float64Array;
  masses: Float64Array;
  landmarkCount: number;
  tissueNodeCount: number;
  tetrahedra: Uint32Array;
  dmInv: Float64Array;
  restVolumes: Float64Array;
  mu: number;
  lambda: number;
  densityKgPerM3: number;
  fibreA: Uint32Array;
  fibreB: Uint32Array;
  fibreRestLength: Float64Array;
  jawNodes: Uint32Array;
  couplingSkin: Uint32Array;
  couplingMuscle: Uint32Array;
  couplingRest: Float64Array;
  attachmentStiffness: number;
  hillActivation: number;
  hillActiveWidth: number;
  hillPassiveStiffness: number;
  gravityAcceleration: number;
};

export function lameParameters(youngsModulusPa: number, poissonRatio: number) {
  const mu = youngsModulusPa / (2 * (1 + poissonRatio));
  const lambda = (youngsModulusPa * poissonRatio) / ((1 + poissonRatio) * (1 - 2 * poissonRatio));
  return { mu, lambda };
}

export function buildNeoTissueModel(body: NeoTissueBody): NeoTissueModel {
  const tissueCount = body.tissueNodes.length / 3;
  const muscleCount = body.muscleNodes.length / 3;
  const restPositions = new Float64Array(body.tissueNodes.length + body.muscleNodes.length);
  restPositions.set(body.tissueNodes);
  restPositions.set(body.muscleNodes, body.tissueNodes.length);

  const tetrahedra: number[] = [...body.tissueTetrahedra];
  for (const muscle of body.muscles) {
    for (const index of muscle.tetrahedra) tetrahedra.push(index + tissueCount);
  }

  const { mu, lambda } = lameParameters(body.material.youngsModulusPa, body.material.poissonRatio);
  const prepared = prepareTetrahedra(restPositions, Uint32Array.from(tetrahedra), body.material.densityKgPerM3);

  const fibreA: number[] = [];
  const fibreB: number[] = [];
  const fibreRestLength: number[] = [];
  for (const fibre of GENERIC_FIBRE_SET) {
    const length = distance(restPositions, fibre.a, fibre.b);
    if (length < 1e-8) continue;
    fibreA.push(fibre.a);
    fibreB.push(fibre.b);
    fibreRestLength.push(length);
  }

  const couplingSkin: number[] = [];
  const couplingMuscle: number[] = [];
  const couplingRest: number[] = [];
  for (const muscle of body.muscles) {
    for (const attachment of muscle.attachments) {
      const muscleNode = tissueCount + attachment.muscleNode;
      couplingSkin.push(attachment.skinNode);
      couplingMuscle.push(muscleNode);
      couplingRest.push(
        restPositions[muscleNode * 3] - restPositions[attachment.skinNode * 3],
        restPositions[muscleNode * 3 + 1] - restPositions[attachment.skinNode * 3 + 1],
        restPositions[muscleNode * 3 + 2] - restPositions[attachment.skinNode * 3 + 2],
      );
    }
  }

  return {
    restPositions,
    masses: prepared.masses,
    landmarkCount: body.landmarkCount,
    tissueNodeCount: tissueCount,
    tetrahedra: prepared.tetrahedra,
    dmInv: prepared.dmInv,
    restVolumes: prepared.restVolumes,
    mu,
    lambda,
    densityKgPerM3: body.material.densityKgPerM3,
    fibreA: Uint32Array.from(fibreA),
    fibreB: Uint32Array.from(fibreB),
    fibreRestLength: Float64Array.from(fibreRestLength),
    jawNodes: Uint32Array.from(body.jaw.mandibleLandmarkIds),
    couplingSkin: Uint32Array.from(couplingSkin),
    couplingMuscle: Uint32Array.from(couplingMuscle),
    couplingRest: Float64Array.from(couplingRest),
    attachmentStiffness: ATTACHMENT_STIFFNESS_N_PER_M,
    hillActivation: HILL_FIBRE.defaultActivation,
    hillActiveWidth: HILL_FIBRE.activeWidth,
    hillPassiveStiffness: HILL_FIBRE.passiveStiffness,
    gravityAcceleration: GRAVITY_ACCELERATION_M_S2,
  };
}

export function syntheticTetModel(): NeoTissueModel {
  const rest = new Float64Array([0, 0, 0, 0.02, 0, 0, 0, 0.02, 0, 0, 0, 0.02]);
  const tetrahedra = Uint32Array.from([0, 1, 2, 3]);
  const { mu, lambda } = lameParameters(TISSUE_MATERIAL.youngsModulusPa, TISSUE_MATERIAL.poissonRatio);
  const prepared = prepareTetrahedra(rest, tetrahedra, TISSUE_MATERIAL.densityKgPerM3);
  return {
    restPositions: rest,
    masses: prepared.masses,
    landmarkCount: 4,
    tissueNodeCount: 4,
    tetrahedra: prepared.tetrahedra,
    dmInv: prepared.dmInv,
    restVolumes: prepared.restVolumes,
    mu,
    lambda,
    densityKgPerM3: TISSUE_MATERIAL.densityKgPerM3,
    fibreA: new Uint32Array([0]),
    fibreB: new Uint32Array([1]),
    fibreRestLength: Float64Array.from([0.02]),
    jawNodes: Uint32Array.from([2]),
    couplingSkin: new Uint32Array(),
    couplingMuscle: new Uint32Array(),
    couplingRest: new Float64Array(),
    attachmentStiffness: ATTACHMENT_STIFFNESS_N_PER_M,
    hillActivation: HILL_FIBRE.defaultActivation,
    hillActiveWidth: HILL_FIBRE.activeWidth,
    hillPassiveStiffness: HILL_FIBRE.passiveStiffness,
    gravityAcceleration: GRAVITY_ACCELERATION_M_S2,
  };
}

function prepareTetrahedra(rest: Float64Array, tetrahedra: Uint32Array, density: number) {
  const nodeCount = rest.length / 3;
  const tetCount = tetrahedra.length / 4;
  const masses = new Float64Array(nodeCount);
  const dmInv = new Float64Array(tetCount * 9);
  const restVolumes = new Float64Array(tetCount);
  for (let tet = 0; tet < tetCount; tet += 1) {
    const base = tet * 4;
    const e1 = edge(rest, tetrahedra[base], tetrahedra[base + 1]);
    const e2 = edge(rest, tetrahedra[base], tetrahedra[base + 2]);
    const e3 = edge(rest, tetrahedra[base], tetrahedra[base + 3]);
    const c0 = cross(e2, e3);
    const c1 = cross(e3, e1);
    const c2 = cross(e1, e2);
    const det = dot(e1, c0);
    const volume = det / 6;
    if (!(volume > 0) || !Number.isFinite(volume)) {
      throw new Error("Neo-tissue tetrahedron has a non-positive rest volume");
    }
    restVolumes[tet] = volume;
    const inverse = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
    for (let index = 0; index < 9; index += 1) dmInv[tet * 9 + index] = inverse[index] / det;
    const mass = (density * volume) / 4;
    for (let corner = 0; corner < 4; corner += 1) masses[tetrahedra[base + corner]] += mass;
  }
  for (let index = 0; index < masses.length; index += 1) {
    if (!(masses[index] > 0)) masses[index] = density * 1e-12;
  }
  return { masses, dmInv, restVolumes, tetrahedra };
}

function edge(positions: Float64Array, from: number, to: number): [number, number, number] {
  return [
    positions[to * 3] - positions[from * 3],
    positions[to * 3 + 1] - positions[from * 3 + 1],
    positions[to * 3 + 2] - positions[from * 3 + 2],
  ];
}

function distance(positions: Float64Array, a: number, b: number) {
  const edgeVector = edge(positions, a, b);
  return Math.hypot(edgeVector[0], edgeVector[1], edgeVector[2]);
}

function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: [number, number, number], b: [number, number, number]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
