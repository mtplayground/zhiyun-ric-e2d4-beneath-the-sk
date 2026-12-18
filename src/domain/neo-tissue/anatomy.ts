export const TISSUE_MATERIAL = {
  youngsModulusPa: 15_000,
  poissonRatio: 0.45,
  densityKgPerM3: 1050,
} as const;

/** Centimetres in the MediaPipe canonical OBJ to simulation metres. */
export const CANONICAL_CENTIMETRES_TO_METRES = 0.01;

/** Subcutaneous tissue thickness under the skin surface. */
export const TISSUE_THICKNESS_M = 0.008;

/** Muscle sheet depth measured inward from the skin, deeper than the tissue layer. */
export const MUSCLE_DEPTH_M = 0.012;

export const MUSCLE_THICKNESS_M = 0.003;

export const LIP_LANDMARK_IDS = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185, 78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311,
  312, 13, 82, 81, 80, 191,
] as const;

export const EYE_LANDMARK_IDS = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
  263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466,
] as const;

export const FOREHEAD_LANDMARK_IDS = [
  10, 54, 67, 68, 69, 103, 104, 108, 109, 151, 284, 297, 298, 299, 332, 333, 337,
  338,
] as const;

export const MUSCLE_DEFINITIONS = [
  {
    id: "orbicularis-oris",
    name: "Orbicularis oris",
    region: "lips",
    landmarkIds: LIP_LANDMARK_IDS,
  },
  {
    id: "orbicularis-oculi",
    name: "Orbicularis oculi",
    region: "eyes",
    landmarkIds: EYE_LANDMARK_IDS,
  },
  {
    id: "frontalis",
    name: "Frontalis",
    region: "forehead",
    landmarkIds: FOREHEAD_LANDMARK_IDS,
  },
] as const;

export type MuscleId = (typeof MUSCLE_DEFINITIONS)[number]["id"];

/** Approximate condyles: MediaPipe tragion-side landmarks 127 and 356. */
export const JAW_HINGE_LANDMARK_IDS = [127, 356] as const;

export const MANDIBLE_LANDMARK_IDS = [
  15, 16, 17, 18, 32, 43, 58, 83, 84, 85, 86, 90, 91, 106, 135, 136, 138, 140,
  146, 148, 149, 150, 152, 169, 170, 171, 172, 175, 176, 179, 180, 181, 182, 194,
  199, 200, 201, 202, 204, 208, 210, 211, 214, 262, 273, 288, 313, 314, 315, 316,
  320, 321, 335, 364, 365, 367, 369, 375, 377, 378, 379, 394, 395, 396, 397, 400,
  403, 404, 405, 406, 418, 421, 422, 424, 428, 430, 431, 434,
] as const;

/** Gravity acceleration, metres per second squared, along -y. */
export const GRAVITY_ACCELERATION_M_S2 = 9.81;

/** Soft springs that hold skin to jaw and landmark targets. */
export const ATTACHMENT_STIFFNESS_N_PER_M = 40;

/**
 * Generic Hill fibres. Activation stays internal and defaults to zero, so the
 * neutral pose is an equilibrium. There is no muscle-activation panel.
 */
export const HILL_FIBRE = {
  defaultActivation: 0,
  activeWidth: 0.25,
  passiveStiffness: 25,
} as const;

export type GenericFibre = {
  muscleId: MuscleId;
  a: number;
  b: number;
};

function fibreChain(muscleId: MuscleId, landmarkIds: readonly number[], closed: boolean): GenericFibre[] {
  const fibres: GenericFibre[] = [];
  for (let index = 0; index < landmarkIds.length - 1; index += 1) {
    fibres.push({ muscleId, a: landmarkIds[index], b: landmarkIds[index + 1] });
  }
  if (closed && landmarkIds.length > 2) {
    fibres.push({ muscleId, a: landmarkIds[landmarkIds.length - 1], b: landmarkIds[0] });
  }
  return fibres;
}

export const GENERIC_FIBRE_SET: readonly GenericFibre[] = [
  ...fibreChain("orbicularis-oris", LIP_LANDMARK_IDS, true),
  ...fibreChain("orbicularis-oculi", EYE_LANDMARK_IDS, true),
  ...fibreChain("frontalis", FOREHEAD_LANDMARK_IDS, false),
];
