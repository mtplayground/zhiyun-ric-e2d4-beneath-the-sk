import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";

import {
  REFERENCE_CONTROL_LANDMARKS,
  type Vec3,
} from "@/components/viewport/landmark-drag";
import { applyJawAngle, buildNeoTissueBody, parseCanonicalFaceObj } from "@/domain/neo-tissue/build-body";
import {
  getDisplayHead,
  getNeoTissuePoseInput,
  getNeoTissueSkin,
  publishDisplayHead,
  publishNeoTissueSkin,
  reportNeoTissueViewFailure,
  subscribeDisplayHead,
} from "@/domain/neo-tissue/embed";
import {
  applyFaceSkin,
  buildDisplayHead,
  letterboxSize,
  markerColor,
  type DisplayHeadGeometry,
} from "@/domain/neo-tissue/head-surface";
import { buildNeoTissueModel, type NeoTissueModel } from "@/domain/neo-tissue/model";
import {
  createNeoTissueState,
  solveNeoTissueFrameOnMainThread,
  type NeoTissueFrame,
  type NeoTissueState,
} from "@/domain/neo-tissue/solver";
import type { NeoTissueBody } from "@/domain/neo-tissue/build-body";

const CANONICAL_FACE_URL = "/data/canonical_face_model.obj";
const SKIN = "#e0ac69";

export default function NeoTissueRuntime() {
  const session = useRef<{
    body: NeoTissueBody;
    model: NeoTissueModel;
    state: NeoTissueState;
    lastSkin: Float64Array;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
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
        let head: DisplayHeadGeometry;
        try {
          head = buildDisplayHead(surface.positions, surface.triangles);
        } catch (error: unknown) {
          reportNeoTissueViewFailure(error instanceof Error ? error.message : "MediaPipe head failed to build");
          return;
        }
        publishDisplayHead(head);
        publishNeoTissueSkin(surface.positions);
        session.current = {
          body,
          model,
          state: createNeoTissueState(model),
          lastSkin: Float64Array.from(surface.positions),
        };
        reportNeoTissueViewFailure(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        reportNeoTissueViewFailure(error instanceof Error ? error.message : "MediaPipe tissue asset failed to load");
      });

    return () => {
      cancelled = true;
      session.current = null;
      reportNeoTissueViewFailure(null);
    };
  }, []);

  useFrame((_, delta) => {
    const current = session.current;
    if (!current) return;
    const pose = getNeoTissuePoseInput();
    const frame: NeoTissueFrame = {
      dt: Math.min(Math.max(delta, 1 / 120), 0.05),
      gravityEnabled: true,
      jawTargets: applyJawAngle(current.body, pose.jawAngle),
      landmarkTargets: pose.landmarkTargets,
    };
    const solved = solveNeoTissueFrameOnMainThread(current.model, current.state, frame);
    const skin = solved.positions.subarray(0, current.body.landmarkCount * 3);
    if (!solved.accepted || !isFiniteSkin(skin)) {
      publishNeoTissueSkin(current.lastSkin);
      reportNeoTissueViewFailure("Tissue frame is invalid. Showing the last valid face.");
      return;
    }
    current.lastSkin.set(skin);
    publishNeoTissueSkin(current.lastSkin);
    reportNeoTissueViewFailure(null);
  });

  return null;
}

export function ShadedHeadCanvas({
  interactive = false,
  withSolver = false,
  children,
  onViewPlane,
}: {
  interactive?: boolean;
  withSolver?: boolean;
  children?: ReactNode;
  onViewPlane?: (targetFromPointer: (rest: Vec3, localX: number, localY: number, width: number, height: number) => Vec3) => void;
}) {
  const head = useSyncExternalStore(subscribeDisplayHead, getDisplayHead, getDisplayHead);
  return (
    <div
      data-testid={head ? "shaded-head" : undefined}
      data-surface={head ? "shaded-skin" : undefined}
      data-mesh-aspect={head ? head.meshAspect.toFixed(4) : undefined}
      className="relative max-h-full max-w-full"
      style={head ? letterboxSize(head.meshAspect) : { height: "100%", width: "100%" }}
    >
      <Canvas
        camera={{ position: [0, 0, 1], fov: 28, near: 0.01, far: 10 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        className="absolute inset-0 h-full w-full"
      >
        <color attach="background" args={["#07070a"]} />
        <ambientLight intensity={0.55} />
        <hemisphereLight args={["#ffe7c2", "#3f2a22", 0.45]} />
        <directionalLight position={[0.4, 0.8, 1.4]} intensity={1.35} />
        <directionalLight position={[-0.8, 0.2, 0.4]} intensity={0.35} />
        {withSolver ? <NeoTissueRuntime /> : null}
        {head ? <HeadMesh head={head} /> : null}
        {head ? <FrameCamera head={head} interactive={interactive} onViewPlane={onViewPlane} /> : null}
      </Canvas>
      {children}
    </div>
  );
}

function HeadMesh({ head }: { head: DisplayHeadGeometry }) {
  const skinGeometry = useMemo(() => geometryFrom(head.positions, head.indices), [head]);
  const earGeometry = useMemo(() => geometryFrom(head.ears.positions, head.ears.indices), [head]);
  const skinRef = useRef<BufferGeometry>(null);
  const eyeRefs = useRef<Array<Group | null>>([]);

  useFrame(() => {
    const geometry = skinRef.current;
    const skin = getNeoTissueSkin();
    if (!geometry || !skin) return;
    const attribute = geometry.getAttribute("position") as Float32BufferAttribute;
    const posed = applyFaceSkin(head.positions, head.faceVertexCount, skin);
    (attribute.array as Float32Array).set(posed);
    attribute.needsUpdate = true;
    geometry.computeVertexNormals();
    const pose = getNeoTissuePoseInput();
    const shown = pose.landmarkTargets ?? skin;
    head.eyes.forEach((eye, index) => {
      const group = eyeRefs.current[index];
      if (!group) return;
      const center = centroid(shown, eye.landmarkIds);
      group.position.set(center[0], center[1], center[2] + eye.scleraRadius * 0.2);
    });
  });

  return (
    <group>
      <mesh geometry={skinGeometry} ref={(mesh) => {
        skinRef.current = mesh?.geometry ?? null;
      }}>
        <meshStandardMaterial color={SKIN} roughness={0.58} metalness={0.02} />
      </mesh>
      <mesh geometry={earGeometry}>
        <meshStandardMaterial color={SKIN} roughness={0.58} metalness={0.02} />
      </mesh>
      {head.eyes.map((eye, index) => (
        <group
          key={eye.landmarkIds[0]}
          ref={(node) => {
            eyeRefs.current[index] = node;
          }}
          position={eye.center}
        >
          <mesh>
            <sphereGeometry args={[eye.scleraRadius, 20, 16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, eye.irisLift]}>
            <sphereGeometry args={[eye.irisRadius, 16, 12]} />
            <meshStandardMaterial color="#1c1917" roughness={0.4} />
          </mesh>
        </group>
      ))}
      <LandmarkSpheres />
    </group>
  );
}

function LandmarkSpheres() {
  const refs = useRef<Array<Mesh | null>>([]);
  useFrame(() => {
    const skin = getNeoTissueSkin();
    const pose = getNeoTissuePoseInput();
    const shown = pose.landmarkTargets ?? skin;
    if (!shown) return;
    REFERENCE_CONTROL_LANDMARKS.forEach((landmark, index) => {
      const mesh = refs.current[index];
      if (!mesh) return;
      mesh.position.set(shown[landmark.id * 3], shown[landmark.id * 3 + 1], shown[landmark.id * 3 + 2] + 0.002);
    });
  });
  return (
    <group>
      {REFERENCE_CONTROL_LANDMARKS.map((landmark, index) => {
        const color = markerColor(landmark.group, landmark.id);
        return (
          <mesh
            key={landmark.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
          >
            <sphereGeometry args={[0.0032, 12, 10]} />
            <meshStandardMaterial color={color.hex} roughness={0.35} />
          </mesh>
        );
      })}
    </group>
  );
}

function FrameCamera({
  head,
  interactive,
  onViewPlane,
}: {
  head: DisplayHeadGeometry;
  interactive: boolean;
  onViewPlane?: (targetFromPointer: (rest: Vec3, localX: number, localY: number, width: number, height: number) => Vec3) => void;
}) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);
  const hit = useMemo(() => new Vector3(), []);
  const plane = useMemo(() => new Plane(), []);
  const normal = useMemo(() => new Vector3(), []);
  const landmarkPoint = useMemo(() => new Vector3(), []);
  const controls = useMemo(() => new OrbitControlsImpl(camera, gl.domElement), [camera, gl.domElement]);

  useEffect(() => {
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.82;
    return () => {
      controls.dispose();
    };
  }, [controls]);

  useEffect(() => {
    if (!interactive || !onViewPlane) return undefined;
    onViewPlane((rest, localX, localY, width, height) => {
      pointer.set((localX / Math.max(width, 1)) * 2 - 1, -(localY / Math.max(height, 1)) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      camera.getWorldDirection(normal).negate();
      landmarkPoint.set(rest[0], rest[1], rest[2]);
      plane.setFromNormalAndCoplanarPoint(normal, landmarkPoint);
      const point = raycaster.ray.intersectPlane(plane, hit);
      if (!point) return [rest[0], rest[1], rest[2]];
      return [point.x, point.y, point.z];
    });
    return undefined;
  }, [camera, hit, interactive, landmarkPoint, normal, onViewPlane, plane, pointer, raycaster]);

  useEffect(() => {
    const perspective = camera as PerspectiveCamera;
    frameHeadCamera(perspective, size.width, size.height, head);
    const center = headCenter(head);
    controls.target.copy(center);
    const fitted = perspective.position.distanceTo(center);
    const span = headSpan(head);
    controls.minDistance = Math.max(span * 0.65, fitted * 0.4);
    controls.maxDistance = Math.max(fitted * 2.6, controls.minDistance + span);
    controls.update();
  }, [camera, controls, head, size.height, size.width]);

  useFrame(() => {
    controls.update();
    const view = gl.domElement.parentElement?.parentElement ?? null;
    if (view) {
      const offsetX = camera.position.x - controls.target.x;
      const offsetZ = camera.position.z - controls.target.z;
      view.dataset.viewYaw = Math.atan2(offsetX, offsetZ).toFixed(3);
    }
    if (!interactive) return;
    const skin = getNeoTissueSkin();
    const pose = getNeoTissuePoseInput();
    const shown = pose.landmarkTargets ?? skin;
    if (!shown || !view) return;
    for (const landmark of REFERENCE_CONTROL_LANDMARKS) {
      const projected = new Vector3(shown[landmark.id * 3], shown[landmark.id * 3 + 1], shown[landmark.id * 3 + 2]).project(camera);
      const button = view.querySelector('[data-testid="landmark-handle-' + landmark.id + '"]');
      if (!(button instanceof HTMLElement)) continue;
      button.style.left = ((projected.x + 1) / 2) * 100 + "%";
      button.style.top = ((1 - projected.y) / 2) * 100 + "%";
      button.dataset.x = String(shown[landmark.id * 3]);
      button.dataset.y = String(shown[landmark.id * 3 + 1]);
    }
  });

  return null;
}

export function frameHeadCamera(
  camera: PerspectiveCamera | { position: { set: (x: number, y: number, z: number) => void }; lookAt: (x: number, y: number, z: number) => void; fov?: number; aspect: number; updateProjectionMatrix: () => void },
  viewWidth: number,
  viewHeight: number,
  head: DisplayHeadGeometry,
) {
  const perspective = camera as PerspectiveCamera;
  const cx = (head.minX + head.maxX) / 2;
  const cy = (head.minY + head.maxY) / 2;
  const cz = (head.minZ + head.maxZ) / 2;
  const height = Math.max(head.maxY - head.minY, 1e-6);
  const width = Math.max(head.maxX - head.minX, 1e-6);
  const aspect = Math.max(viewWidth, 1) / Math.max(viewHeight, 1);
  const fov = ((perspective.fov ?? 28) * Math.PI) / 180;
  const distanceForHeight = (height / 2) / Math.tan(fov / 2);
  const distanceForWidth = (width / 2) / Math.tan(fov / 2) / aspect;
  const distance = Math.max(distanceForHeight, distanceForWidth) * 1.18 + (head.maxZ - head.minZ);
  perspective.aspect = aspect;
  perspective.position.set(cx, cy, head.maxZ + distance * 0.72);
  perspective.lookAt(cx, cy, cz);
  const span = Math.hypot(width, height, Math.max(head.maxZ - head.minZ, 1e-6));
  perspective.near = Math.max(span * 0.015, 1e-4);
  perspective.far = Math.max(distance * 6, perspective.near + span * 4);
  perspective.updateProjectionMatrix();
}

function headCenter(head: DisplayHeadGeometry) {
  return new Vector3((head.minX + head.maxX) / 2, (head.minY + head.maxY) / 2, (head.minZ + head.maxZ) / 2);
}

function headSpan(head: DisplayHeadGeometry) {
  return Math.hypot(head.maxX - head.minX, head.maxY - head.minY, head.maxZ - head.minZ);
}

function geometryFrom(positions: Float32Array, indices: Uint32Array) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions.slice(), 3));
  geometry.setIndex(Array.from(indices));
  geometry.computeVertexNormals();
  return geometry;
}

function centroid(values: ArrayLike<number>, ids: readonly number[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const id of ids) {
    x += values[id * 3];
    y += values[id * 3 + 1];
    z += values[id * 3 + 2];
  }
  return [x / ids.length, y / ids.length, z / ids.length];
}

function isFiniteSkin(values: ArrayLike<number>) {
  for (let index = 0; index < values.length; index += 1) {
    if (!Number.isFinite(values[index])) return false;
  }
  return values.length > 0;
}
