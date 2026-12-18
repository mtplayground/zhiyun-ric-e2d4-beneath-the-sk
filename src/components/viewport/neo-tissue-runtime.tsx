import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";

import type { LoadedHeadAsset } from "@/components/viewport/gltf-head-loader";
import { applyJawAngle, buildNeoTissueBody, parseCanonicalFaceObj } from "@/domain/neo-tissue/build-body";
import {
  embedFaceCapOnTissue,
  evaluateFaceCapOffsets,
  getNeoTissuePoseInput,
  type FaceCapTissueEmbedding,
} from "@/domain/neo-tissue/embed";
import { buildNeoTissueModel, type NeoTissueModel } from "@/domain/neo-tissue/model";
import {
  createNeoTissueState,
  solveNeoTissueFrameOnMainThread,
  type NeoTissueFrame,
  type NeoTissueState,
} from "@/domain/neo-tissue/solver";
import type { NeoTissueBody } from "@/domain/neo-tissue/build-body";

const CANONICAL_FACE_URL = "/data/canonical_face_model.obj";

export default function NeoTissueRuntime({
  asset,
  onFailure,
}: {
  asset: LoadedHeadAsset | null;
  onFailure: (message: string | null) => void;
}) {
  const session = useRef<{
    body: NeoTissueBody;
    model: NeoTissueModel;
    state: NeoTissueState;
    embedding: FaceCapTissueEmbedding;
    faceLocal: Float32Array;
  } | null>(null);

  useEffect(() => {
    const face = asset?.physicsFace;
    if (!asset || !face) return undefined;
    let cancelled = false;
    onFailure(null);
    asset.applyBlendshapeWeights({});
    const positions = face.geometry.getAttribute("position");
    const faceLocal = new Float32Array(positions.count * 3);
    for (let index = 0; index < positions.count; index += 1) {
      faceLocal[index * 3] = positions.getX(index);
      faceLocal[index * 3 + 1] = positions.getY(index);
      faceLocal[index * 3 + 2] = positions.getZ(index);
    }

    fetch(CANONICAL_FACE_URL)
      .then((response) => {
        if (!response.ok) throw new Error("MediaPipe tissue asset failed to load (" + response.status + ")");
        return response.text();
      })
      .then((objText) => {
        if (cancelled) return;
        const surface = parseCanonicalFaceObj(objText);
        const body = buildNeoTissueBody(objText);
        const model = buildNeoTissueModel(body);
        session.current = {
          body,
          model,
          state: createNeoTissueState(model),
          embedding: embedFaceCapOnTissue(faceLocal, surface.positions, surface.triangles),
          faceLocal,
        };
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        session.current = null;
        onFailure(error instanceof Error ? error.message : "MediaPipe tissue asset failed to load");
      });

    return () => {
      cancelled = true;
      session.current = null;
      asset.applyVertexDeltas();
    };
  }, [asset, onFailure]);

  useFrame((_, delta) => {
    const current = session.current;
    if (!current || !asset) return;
    const pose = getNeoTissuePoseInput();
    const frame: NeoTissueFrame = {
      dt: Math.min(Math.max(delta, 1 / 120), 0.05),
      gravityEnabled: true,
      jawTargets: applyJawAngle(current.body, pose.jawAngle),
      landmarkTargets: pose.landmarkTargets,
    };
    solveNeoTissueFrameOnMainThread(current.model, current.state, frame);
    const skin = current.state.positions.subarray(0, current.body.landmarkCount * 3);
    asset.applyBlendshapeWeights({});
    asset.applyVertexDeltas({
      positions: evaluateFaceCapOffsets(current.embedding, skin, current.faceLocal),
    });
  });

  return null;
}
