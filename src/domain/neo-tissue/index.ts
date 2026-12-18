export {
  CANONICAL_CENTIMETRES_TO_METRES,
  EYE_LANDMARK_IDS,
  FOREHEAD_LANDMARK_IDS,
  JAW_HINGE_LANDMARK_IDS,
  LIP_LANDMARK_IDS,
  MANDIBLE_LANDMARK_IDS,
  MUSCLE_DEFINITIONS,
  MUSCLE_DEPTH_M,
  MUSCLE_THICKNESS_M,
  TISSUE_MATERIAL,
  TISSUE_THICKNESS_M,
} from "@/domain/neo-tissue/anatomy";
export type { MuscleId } from "@/domain/neo-tissue/anatomy";
export {
  applyJawAngle,
  buildNeoTissueBody,
  dragSkinWithMuscles,
  parseCanonicalFaceObj,
  tetrahedronVolume,
} from "@/domain/neo-tissue/build-body";
export type { MuscleAttachment, MuscleLayer, NeoTissueBody, Vec3 } from "@/domain/neo-tissue/build-body";
export { MEDIAPIPE_CANONICAL_FACE_LICENSE } from "@/domain/neo-tissue/license";
