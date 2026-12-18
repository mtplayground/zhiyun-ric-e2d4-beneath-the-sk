import type { NeoTissueModel } from "@/domain/neo-tissue/model";

export const NEO_TISSUE_WORKER_ITERATIONS = 4;
export const NEO_TISSUE_FALLBACK_ITERATIONS = 1;

export type NeoTissueFrame = {
  dt: number;
  gravityEnabled: boolean;
  /** Skin landmark targets. Omitted targets match the rest pose. */
  landmarkTargets?: ArrayLike<number> | null;
  /** Targets for jaw-attached nodes, indexed like positions. Omitted matches rest. */
  jawTargets?: ArrayLike<number> | null;
  /** Internal Hill activation for the generic fibre set. Defaults to the model value. */
  fibreActivation?: number;
};

export type NeoTissueState = {
  positions: Float64Array;
  velocities: Float64Array;
  lastValidPositions: Float64Array;
  lastValidVelocities: Float64Array;
};

export type NeoTissueStepResult = {
  positions: Float64Array;
  accepted: boolean;
};

export function createNeoTissueState(model: NeoTissueModel): NeoTissueState {
  return {
    positions: model.restPositions.slice(),
    velocities: new Float64Array(model.restPositions.length),
    lastValidPositions: model.restPositions.slice(),
    lastValidVelocities: new Float64Array(model.restPositions.length),
  };
}

export function solveNeoTissueFrame(
  model: NeoTissueModel,
  state: NeoTissueState,
  frame: NeoTissueFrame,
  maxIterations = NEO_TISSUE_WORKER_ITERATIONS,
): NeoTissueStepResult {
  const finiteRequest =
    Number.isFinite(frame.dt) &&
    frame.dt > 0 &&
    frame.dt < 0.1 &&
    finiteArray(frame.landmarkTargets) &&
    finiteArray(frame.jawTargets) &&
    (frame.fibreActivation === undefined || Number.isFinite(frame.fibreActivation));
  if (!finiteRequest || !isFiniteVector(state.positions) || !isFiniteVector(state.velocities)) {
    return reject(state);
  }

  const activation = frame.fibreActivation ?? model.hillActivation;
  const dt = frame.dt;
  const gravity = frame.gravityEnabled ? -model.gravityAcceleration : 0;
  const nodeCount = state.positions.length / 3;
  const predicted = new Float64Array(state.positions.length);
  for (let node = 0; node < nodeCount; node += 1) {
    const offset = node * 3;
    predicted[offset] = state.positions[offset] + dt * state.velocities[offset];
    predicted[offset + 1] = state.positions[offset + 1] + dt * state.velocities[offset + 1] + dt * dt * gravity;
    predicted[offset + 2] = state.positions[offset + 2] + dt * state.velocities[offset + 2];
  }

  const candidate = state.positions.slice();
  const gradient = new Float64Array(candidate.length);
  const hessian = new Float64Array(nodeCount);
  const previous = state.positions;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    gradient.fill(0);
    hessian.fill(0);
    accumulatePotentialGradient(model, candidate, predicted, frame, activation, dt, gradient, hessian);
    if (!isFiniteVector(gradient) || !isFiniteVector(hessian)) return reject(state);
    let maxForce = 0;
    for (let index = 0; index < gradient.length; index += 1) maxForce = Math.max(maxForce, Math.abs(gradient[index]));
    if (maxForce < 1e-8) break;

    const direction = new Float64Array(candidate.length);
    for (let node = 0; node < nodeCount; node += 1) {
      const scale = 1 / Math.max(hessian[node], 1e-8);
      direction[node * 3] = gradient[node * 3] * scale;
      direction[node * 3 + 1] = gradient[node * 3 + 1] * scale;
      direction[node * 3 + 2] = gradient[node * 3 + 2] * scale;
    }
    const currentEnergy = potentialEnergy(model, candidate, predicted, frame, activation, dt);
    let alpha = 1;
    let acceptedStep = false;
    const trial = new Float64Array(candidate.length);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      for (let index = 0; index < candidate.length; index += 1) trial[index] = candidate[index] - alpha * direction[index];
      if (isFiniteVector(trial)) {
        const nextEnergy = potentialEnergy(model, trial, predicted, frame, activation, dt);
        if (Number.isFinite(nextEnergy) && nextEnergy <= currentEnergy + 1e-10) {
          candidate.set(trial);
          acceptedStep = true;
          break;
        }
      }
      alpha *= 0.5;
    }
    if (!acceptedStep) break;
  }

  if (!isFiniteVector(candidate)) return reject(state);
  const nextVelocity = new Float64Array(candidate.length);
  for (let index = 0; index < candidate.length; index += 1) {
    nextVelocity[index] = (candidate[index] - previous[index]) / dt;
  }
  if (!isFiniteVector(nextVelocity)) return reject(state);
  state.positions = candidate;
  state.velocities = nextVelocity;
  state.lastValidPositions = candidate.slice();
  state.lastValidVelocities = nextVelocity.slice();
 return { positions: state.positions, accepted: true };
}

/** Incremental potential for the positions, using the frame's inertia prediction. */
export function neoTissueIncrementalEnergy(
  model: NeoTissueModel,
  positions: Float64Array,
  velocities: Float64Array,
  frame: NeoTissueFrame,
) {
  const activation = frame.fibreActivation ?? model.hillActivation;
  const dt = frame.dt;
  const gravity = frame.gravityEnabled ? -model.gravityAcceleration : 0;
  const predicted = new Float64Array(positions.length);
  for (let node = 0; node < positions.length / 3; node += 1) {
    const offset = node * 3;
    predicted[offset] = positions[offset] + dt * velocities[offset];
    predicted[offset + 1] = positions[offset + 1] + dt * velocities[offset + 1] + dt * dt * gravity;
    predicted[offset + 2] = positions[offset + 2] + dt * velocities[offset + 2];
  }
  return potentialEnergy(model, positions, predicted, frame, activation, dt);
}

/** Bounded main-thread path used when the worker cannot take the frame. */
export function solveNeoTissueFrameOnMainThread(
  model: NeoTissueModel,
  state: NeoTissueState,
  frame: NeoTissueFrame,
): NeoTissueStepResult {
  return solveNeoTissueFrame(model, state, frame, NEO_TISSUE_FALLBACK_ITERATIONS);
}

function reject(state: NeoTissueState): NeoTissueStepResult {
  state.positions = state.lastValidPositions.slice();
  state.velocities = state.lastValidVelocities.slice();
  return { positions: state.positions, accepted: false };
}

function accumulatePotentialGradient(
  model: NeoTissueModel,
  positions: Float64Array,
  predicted: Float64Array,
  frame: NeoTissueFrame,
  activation: number,
  dt: number,
  gradient: Float64Array,
  hessian: Float64Array,
) {
  const inertia = 1 / (dt * dt);
  for (let node = 0; node < hessian.length; node += 1) {
    const offset = node * 3;
    const mass = model.masses[node];
    gradient[offset] += mass * inertia * (positions[offset] - predicted[offset]);
    gradient[offset + 1] += mass * inertia * (positions[offset + 1] - predicted[offset + 1]);
    gradient[offset + 2] += mass * inertia * (positions[offset + 2] - predicted[offset + 2]);
    hessian[node] += mass * inertia;
  }

  const tetCount = model.tetrahedra.length / 4;
  for (let tet = 0; tet < tetCount; tet += 1) {
    const nodes = [
      model.tetrahedra[tet * 4],
      model.tetrahedra[tet * 4 + 1],
      model.tetrahedra[tet * 4 + 2],
      model.tetrahedra[tet * 4 + 3],
    ];
    const forces = neoHookeanGradient(model, positions, tet, nodes);
    if (!forces) {
      gradient[0] = Number.NaN;
      return;
    }
    for (let corner = 0; corner < 4; corner += 1) {
      const offset = nodes[corner] * 3;
      gradient[offset] += forces[corner * 3];
      gradient[offset + 1] += forces[corner * 3 + 1];
      gradient[offset + 2] += forces[corner * 3 + 2];
      hessian[nodes[corner]] += (model.lambda + 2 * model.mu) * model.restVolumes[tet];
    }
  }

  for (let fibre = 0; fibre < model.fibreA.length; fibre += 1) {
    const a = model.fibreA[fibre];
    const b = model.fibreB[fibre];
    const restLength = model.fibreRestLength[fibre];
    const delta = difference(positions, b, a);
    const length = Math.hypot(delta[0], delta[1], delta[2]);
    if (!(length > 1e-8)) {
      gradient[0] = Number.NaN;
      return;
    }
    const stretch = length - restLength;
    const passive = stretch > 0 ? (model.hillPassiveStiffness * stretch) / restLength : 0;
    const ratio = (length / restLength - 1) / model.hillActiveWidth;
    const active = activation * Math.exp(-(ratio * ratio));
    const tension = passive + active;
    const scale = tension / length;
    addScaled(gradient, a, delta, -scale);
    addScaled(gradient, b, delta, scale);
    hessian[a] += model.hillPassiveStiffness / restLength;
    hessian[b] += model.hillPassiveStiffness / restLength;
  }

  const stiffness = model.attachmentStiffness;
  for (let index = 0; index < model.jawNodes.length; index += 1) {
    const node = model.jawNodes[index];
    addAttachment(gradient, hessian, positions, node, targetOf(frame.jawTargets, model.restPositions, node), stiffness);
  }
  const landmarkCount = Math.min(model.landmarkCount, positions.length / 3);
  for (let node = 0; node < landmarkCount; node += 1) {
    addAttachment(
      gradient,
      hessian,
      positions,
      node,
      targetOf(frame.landmarkTargets, model.restPositions, node),
      stiffness,
    );
  }
  for (let index = 0; index < model.couplingSkin.length; index += 1) {
    const skin = model.couplingSkin[index];
    const muscle = model.couplingMuscle[index];
    const rx = model.couplingRest[index * 3];
    const ry = model.couplingRest[index * 3 + 1];
    const rz = model.couplingRest[index * 3 + 2];
    const sx = positions[skin * 3];
    const sy = positions[skin * 3 + 1];
    const sz = positions[skin * 3 + 2];
    const mx = positions[muscle * 3];
    const my = positions[muscle * 3 + 1];
    const mz = positions[muscle * 3 + 2];
    const gx = stiffness * (sx - mx + rx);
    const gy = stiffness * (sy - my + ry);
    const gz = stiffness * (sz - mz + rz);
    gradient[skin * 3] += gx;
    gradient[skin * 3 + 1] += gy;
    gradient[skin * 3 + 2] += gz;
    gradient[muscle * 3] -= gx;
    gradient[muscle * 3 + 1] -= gy;
    gradient[muscle * 3 + 2] -= gz;
    hessian[skin] += stiffness;
    hessian[muscle] += stiffness;
  }
}

function potentialEnergy(
  model: NeoTissueModel,
  positions: Float64Array,
  predicted: Float64Array,
  frame: NeoTissueFrame,
  activation: number,
  dt: number,
) {
  let energy = 0;
  const inertia = 1 / (2 * dt * dt);
  for (let index = 0; index < positions.length; index += 1) {
    const delta = positions[index] - predicted[index];
    energy += model.masses[Math.floor(index / 3)] * inertia * delta * delta;
  }
  const tetCount = model.tetrahedra.length / 4;
  for (let tet = 0; tet < tetCount; tet += 1) {
    const psi = neoHookeanEnergy(model, positions, tet);
    if (!Number.isFinite(psi)) return Number.NaN;
    energy += psi;
  }
  for (let fibre = 0; fibre < model.fibreA.length; fibre += 1) {
    const restLength = model.fibreRestLength[fibre];
    const delta = difference(positions, model.fibreB[fibre], model.fibreA[fibre]);
    const length = Math.hypot(delta[0], delta[1], delta[2]);
    if (!(length > 1e-8)) return Number.NaN;
    const stretch = Math.max(0, length - restLength);
    energy += (model.hillPassiveStiffness * stretch * stretch) / (2 * restLength);
    if (activation !== 0) {
      const width = model.hillActiveWidth;
      const argument = (length / restLength - 1) / width;
      energy += activation * restLength * width * 0.5 * Math.sqrt(Math.PI) * erf(argument);
    }
  }
  const stiffness = model.attachmentStiffness;
  for (const node of model.jawNodes) energy += attachmentEnergy(positions, node, targetOf(frame.jawTargets, model.restPositions, node), stiffness);
  for (let node = 0; node < model.landmarkCount; node += 1) {
    energy += attachmentEnergy(positions, node, targetOf(frame.landmarkTargets, model.restPositions, node), stiffness);
  }
  for (let index = 0; index < model.couplingSkin.length; index += 1) {
    const skin = model.couplingSkin[index] * 3;
    const muscle = model.couplingMuscle[index] * 3;
    const dx = positions[muscle] - positions[skin] - model.couplingRest[index * 3];
    const dy = positions[muscle + 1] - positions[skin + 1] - model.couplingRest[index * 3 + 1];
    const dz = positions[muscle + 2] - positions[skin + 2] - model.couplingRest[index * 3 + 2];
    energy += 0.5 * stiffness * (dx * dx + dy * dy + dz * dz);
  }
  return energy;
}

function neoHookeanGradient(model: NeoTissueModel, positions: Float64Array, tet: number, nodes: number[]) {
  const deformation = deformationGradient(model, positions, tet, nodes);
  if (!deformation) return null;
  const { matrix, det } = deformation;
  const mu = model.mu;
  const lambda = model.lambda;
  const cofactor = cofactorColumns(matrix);
  const volumetric = lambda * (det - 1) - mu;
  const pk1 = new Array<number>(9);
  for (let index = 0; index < 9; index += 1) pk1[index] = mu * matrix[index] + volumetric * cofactor[index];
  const dmInv = model.dmInv.subarray(tet * 9, tet * 9 + 9);
  const firstPiola = multiply(pk1, transpose(dmInv));
  const volume = model.restVolumes[tet];
  const edgeForces = firstPiola.map((value) => value * volume);
  const forces = new Array<number>(12).fill(0);
  for (let column = 0; column < 3; column += 1) {
    for (let row = 0; row < 3; row += 1) {
      const value = edgeForces[row * 3 + column];
      forces[(column + 1) * 3 + row] += value;
      forces[row] -= value;
    }
  }
  return forces;
}

function neoHookeanEnergy(model: NeoTissueModel, positions: Float64Array, tet: number) {
  const nodes = [
    model.tetrahedra[tet * 4],
    model.tetrahedra[tet * 4 + 1],
    model.tetrahedra[tet * 4 + 2],
    model.tetrahedra[tet * 4 + 3],
  ];
  const deformation = deformationGradient(model, positions, tet, nodes);
  if (!deformation) return Number.NaN;
  const { matrix, det } = deformation;
  let ic = 0;
  for (let index = 0; index < 9; index += 1) ic += matrix[index] * matrix[index];
  const psi =
    (model.mu / 2) * (ic - 3) - model.mu * (det - 1) + (model.lambda / 2) * (det - 1) * (det - 1);
  return psi * model.restVolumes[tet];
}

function deformationGradient(model: NeoTissueModel, positions: Float64Array, tet: number, nodes: number[]) {
  const ds = new Array<number>(9);
  for (let column = 0; column < 3; column += 1) {
    const from = nodes[0] * 3;
    const to = nodes[column + 1] * 3;
    ds[column] = positions[to] - positions[from];
    ds[3 + column] = positions[to + 1] - positions[from + 1];
    ds[6 + column] = positions[to + 2] - positions[from + 2];
  }
  const matrix = multiply(ds, model.dmInv.subarray(tet * 9, tet * 9 + 9));
  const det = determinant(matrix);
  if (!Number.isFinite(det) || det <= 1e-8) return null;
  return { matrix, det };
}

function cofactorColumns(matrix: ArrayLike<number>) {
  const c0 = crossRow(matrix, 1, 2);
  const c1 = crossRow(matrix, 2, 0);
  const c2 = crossRow(matrix, 0, 1);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

function crossRow(matrix: ArrayLike<number>, i: number, j: number): [number, number, number] {
  const ax = matrix[i];
  const ay = matrix[3 + i];
  const az = matrix[6 + i];
  const bx = matrix[j];
  const by = matrix[3 + j];
  const bz = matrix[6 + j];
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  const out = new Array<number>(9);
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      out[row * 3 + column] =
        a[row * 3] * b[column] + a[row * 3 + 1] * b[3 + column] + a[row * 3 + 2] * b[6 + column];
    }
  }
  return out;
}

function transpose(matrix: ArrayLike<number>) {
  return [matrix[0], matrix[3], matrix[6], matrix[1], matrix[4], matrix[7], matrix[2], matrix[5], matrix[8]];
}

function determinant(matrix: ArrayLike<number>) {
  const c0 = crossRow(matrix, 1, 2);
  return matrix[0] * c0[0] + matrix[3] * c0[1] + matrix[6] * c0[2];
}

function addAttachment(
  gradient: Float64Array,
  hessian: Float64Array,
  positions: Float64Array,
  node: number,
  target: [number, number, number],
  stiffness: number,
) {
  const offset = node * 3;
  gradient[offset] += stiffness * (positions[offset] - target[0]);
  gradient[offset + 1] += stiffness * (positions[offset + 1] - target[1]);
  gradient[offset + 2] += stiffness * (positions[offset + 2] - target[2]);
  hessian[node] += stiffness;
}

function attachmentEnergy(
  positions: Float64Array,
  node: number,
  target: [number, number, number],
  stiffness: number,
) {
  const offset = node * 3;
  const dx = positions[offset] - target[0];
  const dy = positions[offset + 1] - target[1];
  const dz = positions[offset + 2] - target[2];
  return 0.5 * stiffness * (dx * dx + dy * dy + dz * dz);
}

function targetOf(targets: ArrayLike<number> | null | undefined, rest: Float64Array, node: number): [number, number, number] {
  const source = targets && targets.length >= (node + 1) * 3 ? targets : rest;
  const offset = node * 3;
  return [source[offset], source[offset + 1], source[offset + 2]];
}

function difference(positions: Float64Array, to: number, from: number): [number, number, number] {
  return [
    positions[to * 3] - positions[from * 3],
    positions[to * 3 + 1] - positions[from * 3 + 1],
    positions[to * 3 + 2] - positions[from * 3 + 2],
  ];
}

function addScaled(gradient: Float64Array, node: number, direction: [number, number, number], scale: number) {
  const offset = node * 3;
  gradient[offset] += direction[0] * scale;
  gradient[offset + 1] += direction[1] * scale;
  gradient[offset + 2] += direction[2] * scale;
}

function finiteArray(values: ArrayLike<number> | null | undefined) {
  if (!values) return true;
  for (let index = 0; index < values.length; index += 1) {
    if (!Number.isFinite(values[index])) return false;
  }
  return true;
}

function isFiniteVector(values: ArrayLike<number>) {
  for (let index = 0; index < values.length; index += 1) {
    if (!Number.isFinite(values[index])) return false;
  }
  return true;
}

function erf(value: number) {
  const sign = Math.sign(value);
  const x = Math.abs(value);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1 / (1 + p * x);
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return sign * y;
}
