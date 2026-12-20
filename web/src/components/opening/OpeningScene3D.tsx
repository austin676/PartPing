// 3D opening: the camera falls to a conveyor, the line stops under hazard stripes, a bearing glows,
// a ring spreads across the ground and three holders light up. Drawn from primitives only.
import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";

const INK = new THREE.Color("#111418");
const PAPER = new THREE.Color("#FAFAF7");
const SIGNAL = new THREE.Color("#F2C200");
const ease = (k: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

function hazardTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = "#F2C200";
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = "#111418";
  for (let x = -32; x < 288; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 16, 32);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 32, 0);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(2.2, 1);
  return t;
}

const HOLDERS: [number, number][] = [
  [5.2, -3.0],
  [-6.4, -4.2],
  [7.6, 4.4],
];
const DECOYS: [number, number][] = [
  [-3.5, 5.5],
  [2.2, 8.8],
  [-9.5, 1.2],
  [10.5, -1.5],
  [-1.2, -9.2],
  [-8.2, -8.5],
];

function Scene({ t0 }: { t0: number }) {
  const { camera } = useThree();
  const boxes = useRef<THREE.Group>(null);
  const bearing = useRef<THREE.MeshBasicMaterial>(null);
  const hazard = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringEdge = useRef<THREE.Group>(null);
  const heads = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const tex = useMemo(hazardTexture, []);
  const circle = useMemo(() => Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2), 0, Math.sin((i / 96) * Math.PI * 2))), []);
  const stopAt = 1.7;
  useFrame(() => {
    const t = (performance.now() - t0) / 1000;
    // camera fall 0 -> 1.8 s, then slow pull back to show the ring
    const fall = ease(t / 1.8);
    const pull = ease((t - 3.2) / 3);
    camera.position.set(0.5, 34 - 29 * fall + 9 * pull, 0.5 + 6.5 * fall + 8 * pull);
    camera.lookAt(0, 0, 0);
    // conveyor boxes move until the line stops
    if (boxes.current) {
      const run = Math.min(t, stopAt) * 1.6 - Math.max(0, Math.min(t, stopAt + 0.4) - stopAt) * 0;
      boxes.current.children.forEach((b, i) => {
        b.position.x = ((i * 1.6 + run) % 8) - 4;
      });
    }
    if (hazard.current) hazard.current.visible = t > stopAt;
    if (tex) tex.offset.x = t > stopAt ? (t * 0.15) % 1 : 0;
    // bearing glows 2.2 -> 3 s
    if (bearing.current) bearing.current.color.copy(INK).lerp(SIGNAL, ease((t - 2.2) / 0.8));
    // ring spreads 3.2 -> 6.2 s
    const r = 0.2 + 11 * ease((t - 3.2) / 3);
    const showRing = t > 3.2;
    if (ring.current) {
      ring.current.visible = showRing;
      ring.current.scale.set(r, r, r);
    }
    if (ringEdge.current) {
      ringEdge.current.visible = showRing;
      ringEdge.current.scale.set(r, 1, r);
    }
    HOLDERS.forEach(([x, z], i) => {
      const m = heads.current[i];
      if (m) m.color.copy(showRing && Math.hypot(x, z) < r ? SIGNAL : PAPER);
    });
  });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial color={PAPER} />
      </mesh>
      <gridHelper args={[60, 30, INK, INK]} position={[0, 0.002, 0]}>
        <lineBasicMaterial attach="material" color={INK} transparent opacity={0.08} />
      </gridHelper>
      {/* travel-time ring */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} visible={false}>
        <circleGeometry args={[1, 64]} />
        <meshBasicMaterial color={SIGNAL} transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <group ref={ringEdge} visible={false} position={[0, 0.01, 0]}>
        <Line points={circle} color={INK} lineWidth={2} />
      </group>
      {/* conveyor */}
      <mesh position={[0, 0.35, 0]}>
        <boxGeometry args={[8.4, 0.12, 1.2]} />
        <meshBasicMaterial color={PAPER} />
      </mesh>
      <lineSegments position={[0, 0.35, 0]}>
        <edgesGeometry args={[new THREE.BoxGeometry(8.4, 0.12, 1.2)]} />
        <lineBasicMaterial color={INK} />
      </lineSegments>
      {[-4, -2, 0, 2, 4].map((x) => (
        <mesh key={x} position={[x, 0.15, 0]}>
          <boxGeometry args={[0.08, 0.3, 1.1]} />
          <meshBasicMaterial color={INK} />
        </mesh>
      ))}
      <group ref={boxes}>
        {[0, 1, 2, 3, 4].map((i) => (
          <lineSegments key={i} position={[0, 0.66, 0]}>
            <edgesGeometry args={[new THREE.BoxGeometry(0.6, 0.5, 0.6)]} />
            <lineBasicMaterial color={INK} />
          </lineSegments>
        ))}
      </group>
      {/* hazard band */}
      <mesh ref={hazard} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 1.2]} visible={false}>
        <planeGeometry args={[9.2, 0.6]} />
        <meshBasicMaterial map={tex} />
      </mesh>
      {/* the bearing: at the motor end */}
      <mesh position={[4.6, 0.55, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.34, 0.12, 12, 32]} />
        <meshBasicMaterial ref={bearing} color={INK} />
      </mesh>
      {/* holders */}
      {[...HOLDERS, ...DECOYS].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 1, 6]} />
            <meshBasicMaterial color={INK} />
          </mesh>
          <mesh position={[0, 1.1, 0]}>
            <boxGeometry args={[0.45, 0.45, 0.45]} />
            <meshBasicMaterial
              ref={(m) => {
                if (i < HOLDERS.length) heads.current[i] = m;
              }}
              color={i < HOLDERS.length ? PAPER : INK}
            />
          </mesh>
          <lineSegments position={[0, 1.1, 0]}>
            <edgesGeometry args={[new THREE.BoxGeometry(0.45, 0.45, 0.45)]} />
            <lineBasicMaterial color={INK} />
          </lineSegments>
        </group>
      ))}
    </group>
  );
}

export default function OpeningScene3D({ t0 }: { t0: number }) {
  return (
    <Canvas flat dpr={[1, 1.5]} camera={{ position: [0.5, 34, 0.5], fov: 40, near: 0.1, far: 200 }} gl={{ antialias: true }} onCreated={({ gl }) => gl.setClearColor("#FAFAF7")}>
      <Scene t0={t0} />
    </Canvas>
  );
}
