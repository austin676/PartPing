// 3D map (React Three Fiber), line style on paper. Lazy-loaded; instanced; adaptive DPR; pauses when the
// tab is hidden. Same props and data as the 2D map.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { AdaptiveDpr, Line, OrbitControls, PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { AREAS, NODE_BY_ID, EDGES, rngFor, type HolderSummary, type XY } from "@partping/shared";
import { BOUNDS, PLOTS, ROADS, contourAt, getField } from "./model.ts";
import type { MapProps } from "./types.ts";

const INK = new THREE.Color("#111418");
const PAPER = new THREE.Color("#FAFAF7");
const PAPER2 = new THREE.Color("#ECEBE4");
const SIGNAL = new THREE.Color("#F2C200");
const ALARM = new THREE.Color("#C8322B");
const v3 = (p: XY, h = 0): [number, number, number] => [p.x, h, -p.y];

const ROAD_PX: Record<string, number> = { highway: 3, ring: 3.2, outer: 2.4, arterial: 2, link: 1.7, inner: 1.3, estate: 1.1 };

function Ground() {
  const w = BOUNDS.maxX - BOUNDS.minX;
  const h = BOUNDS.maxY - BOUNDS.minY;
  const grid = useMemo(() => {
    const pts: number[] = [];
    for (let x = Math.ceil(BOUNDS.minX / 5) * 5; x <= BOUNDS.maxX; x += 5) pts.push(x, 0.001, -BOUNDS.minY, x, 0.001, -BOUNDS.maxY);
    for (let y = Math.ceil(BOUNDS.minY / 5) * 5; y <= BOUNDS.maxY; y += 5) pts.push(BOUNDS.minX, 0.001, -y, BOUNDS.maxX, 0.001, -y);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BOUNDS.minX + w / 2, 0, -(BOUNDS.minY + h / 2)]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={PAPER} />
      </mesh>
      <lineSegments geometry={grid}>
        <lineBasicMaterial color={INK} transparent opacity={0.07} />
      </lineSegments>
    </group>
  );
}

function Roads() {
  const byType = useMemo(() => {
    const m = new Map<string, [number, number, number][]>();
    for (const r of ROADS) {
      const list = m.get(r.type) ?? [];
      list.push(v3(r.from, 0.01), v3(r.to, 0.01));
      m.set(r.type, list);
    }
    return [...m.entries()];
  }, []);
  return (
    <group>
      {byType.map(([type, pts]) => (
        <Line key={type} points={pts} segments color={INK} lineWidth={ROAD_PX[type] ?? 1} transparent opacity={type === "estate" || type === "inner" ? 0.55 : 0.92} />
      ))}
    </group>
  );
}

function Plots() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const edges = useMemo(() => {
    const pts: number[] = [];
    for (const p of PLOTS) {
      const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = -p.y - p.d / 2, z1 = -p.y + p.d / 2, h = p.h;
      const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const;
      for (let i = 0; i < 4; i++) {
        const a = c[i]!, b = c[(i + 1) % 4]!;
        pts.push(a[0], h, a[1], b[0], h, b[1]);
        pts.push(a[0], 0, a[1], a[0], h, a[1]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    PLOTS.forEach((p, i) => {
      o.position.set(p.x, p.h / 2, -p.y);
      o.scale.set(p.w, p.h, p.d);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group>
      <instancedMesh ref={mesh} args={[undefined, undefined, PLOTS.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={PAPER2} />
      </instancedMesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={INK} transparent opacity={0.5} />
      </lineSegments>
    </group>
  );
}

function Holders({ holders, lit, highlight, selectedId, onSelect }: { holders: HolderSummary[]; lit?: Set<string>; highlight?: Set<string>; selectedId?: string | null; onSelect?: (id: string) => void }) {
  const posts = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const p = posts.current;
    const h = heads.current;
    if (!p || !h) return;
    const o = new THREE.Object3D();
    holders.forEach((hd, i) => {
      const hi = highlight?.has(hd.id) || selectedId === hd.id;
      const height = hi ? 0.9 : 0.55;
      o.position.set(hd.x, height / 2, -hd.y);
      o.scale.set(1, height, 1);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      p.setMatrixAt(i, o.matrix);
      const s = (hi ? 0.26 : 0.17) * (selectedId === hd.id ? 1.3 : 1);
      o.position.set(hd.x, height + s / 2, -hd.y);
      o.scale.set(s, hd.kind === "factory" ? s : s * 0.8, s);
      o.rotation.set(0, hd.kind === "dealer" ? Math.PI / 4 : 0, 0);
      o.updateMatrix();
      h.setMatrixAt(i, o.matrix);
      h.setColorAt(i, lit?.has(hd.id) ? SIGNAL : hi ? PAPER : INK);
    });
    p.instanceMatrix.needsUpdate = true;
    h.instanceMatrix.needsUpdate = true;
    if (h.instanceColor) h.instanceColor.needsUpdate = true;
  }, [holders, lit, highlight, selectedId]);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || !onSelect) return;
    e.stopPropagation();
    onSelect(holders[e.instanceId]!.id);
  };
  return (
    <group>
      <instancedMesh ref={posts} args={[undefined, undefined, holders.length]}>
        <cylinderGeometry args={[0.025, 0.025, 1, 6]} />
        <meshBasicMaterial color={INK} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, holders.length]} onClick={click}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial vertexColors={false} />
      </instancedMesh>
    </group>
  );
}

function Rings({ origin, hour, minutes }: { origin: NonNullable<MapProps["origin"]>; hour: number; minutes: number }) {
  const field = useMemo(() => getField(origin, hour), [origin, hour]);
  const m = Math.max(1, Math.round(minutes));
  const front = useMemo(() => contourAt(field, m), [field, m]);
  const shapes = useMemo(() => {
    const geos: THREE.ShapeGeometry[] = [];
    for (const line of front) {
      if (line.length < 4) continue;
      const shape = new THREE.Shape(line.map((p) => new THREE.Vector2(p.x, p.y)));
      geos.push(new THREE.ShapeGeometry(shape));
    }
    return geos;
  }, [front]);
  useEffect(() => () => shapes.forEach((g) => g.dispose()), [shapes]);
  const passed = useMemo(() => [15, 30, 45, 60, 90].filter((x) => x < m).map((x) => ({ x, lines: contourAt(field, x) })), [field, m]);
  return (
    <group>
      {shapes.map((g, i) => (
        <mesh key={i} geometry={g} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <meshBasicMaterial color={SIGNAL} transparent opacity={0.26} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {front.map((l, i) => (
        <Line key={`f${i}`} points={l.map((p) => v3(p, 0.02))} color={INK} lineWidth={2} />
      ))}
      {passed.map((r) =>
        r.lines.map((l, i) => <Line key={`p${r.x}-${i}`} points={l.map((p) => v3(p, 0.015))} color={INK} lineWidth={1} dashed dashSize={0.25} gapSize={0.18} transparent opacity={0.5} />),
      )}
    </group>
  );
}

/** Ambient traffic: tempos and bikes moving along the road graph (seeded paths). */
function Traffic({ count = 42 }: { count?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const vehicles = useMemo(() => {
    const adj = new Map<string, string[]>();
    for (const e of EDGES) {
      adj.set(e.a, [...(adj.get(e.a) ?? []), e.b]);
      adj.set(e.b, [...(adj.get(e.b) ?? []), e.a]);
    }
    return Array.from({ length: count }, (_, i) => {
      const r = rngFor("traffic", i);
      const start = r.pick(EDGES);
      const path: string[] = [start.a, start.b];
      for (let k = 0; k < 24; k++) {
        const last = path[path.length - 1]!;
        const prev = path[path.length - 2];
        const opts = (adj.get(last) ?? []).filter((x) => x !== prev);
        path.push(opts.length ? r.pick(opts) : prev!);
      }
      return { path: path.map((id) => NODE_BY_ID[id]!), speed: r.range(0.35, 0.8), offset: r.range(0, 24), tempo: r.chance(0.5) };
    });
  }, [count]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const t = clock.getElapsedTime();
    vehicles.forEach((v, i) => {
      const pos = (v.offset + t * v.speed) % (v.path.length - 1);
      const k = Math.floor(pos);
      const f = pos - k;
      const a = v.path[k]!;
      const b = v.path[k + 1]!;
      o.position.set(a.x + (b.x - a.x) * f, 0.05, -(a.y + (b.y - a.y) * f));
      o.rotation.set(0, Math.atan2(-(b.y - a.y), b.x - a.x), 0);
      o.scale.set(v.tempo ? 0.22 : 0.12, v.tempo ? 0.1 : 0.06, v.tempo ? 0.12 : 0.05);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, vehicles.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={INK} />
    </instancedMesh>
  );
}

function useVisible() {
  const [v, setV] = useState(!document.hidden);
  useEffect(() => {
    const on = () => setV(!document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return v;
}

interface OverlayItem {
  key: string;
  pos: [number, number, number];
  anchor: "center" | "label";
  node: ReactNode;
}

/** Projects overlay anchors to screen space every frame and moves the DOM labels (no extra React roots). */
function Projector({ items, refs }: { items: OverlayItem[]; refs: React.RefObject<Map<string, HTMLDivElement>> }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const it of items) {
      const el = refs.current?.get(it.key);
      if (!el) continue;
      v.set(it.pos[0], it.pos[1], it.pos[2]).project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      const hidden = v.z > 1 || x < -40 || x > size.width + 40 || y < -40 || y > size.height + 40;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${it.anchor === "center" ? "translate(-50%, -50%)" : "translate(6px, -100%)"}`;
      el.style.visibility = hidden ? "hidden" : "visible";
    }
  });
  return null;
}

export default function Map3D(props: MapProps) {
  const { holders, origin, hour = 11, ringMinutes, highlight, lit, labels = [], route, runner, selectedId, onSelect, requests = [], height = 520, focus, zoom = 1, traffic = true } = props;
  const visible = useVisible();
  const [dpr, setDpr] = useState(1.5);
  const target = focus ?? (origin ? { x: origin.x, y: origin.y } : { x: (BOUNDS.minX + BOUNDS.maxX) / 2, y: (BOUNDS.minY + BOUNDS.maxY) / 2 });
  const dist = 30 / Math.max(0.6, zoom);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const items = useMemo<OverlayItem[]>(() => {
    const out: OverlayItem[] = [];
    for (const a of AREAS) {
      if ((a.kind === "market" && a.id !== "itwari") || a.id === "central") continue;
      out.push({
        key: `area-${a.id}`,
        pos: [a.x, 0.05, -(a.y + a.radiusKm + 0.5)],
        anchor: "center",
        node: (
          <span className="label whitespace-nowrap bg-paper/80 px-1" style={{ color: "#5E6670" }}>
            {a.short}
          </span>
        ),
      });
    }
    for (const q of requests)
      out.push({
        key: `req-${q.id}`,
        pos: v3(q, 0.5),
        anchor: "center",
        node: (
          <span className="mono text-[11px] font-bold px-1 whitespace-nowrap border-2" style={{ borderColor: "#C8322B", color: "#C8322B", background: "#FAFAF7" }}>
            {q.label}
          </span>
        ),
      });
    if (origin)
      out.push({
        key: "origin",
        pos: v3(origin, 0.6),
        anchor: "center",
        node: (
          <span className="mono text-[11px] font-bold px-1.5 py-0.5 whitespace-nowrap" style={{ background: origin.down ? "#C8322B" : "#111418", color: "#fff" }}>
            {origin.down ? "LINE DOWN" : "RUNNING"}
          </span>
        ),
      });
    const byId = new Map(holders.map((h) => [h.id, h]));
    for (const l of labels) {
      const h = byId.get(l.id);
      if (!h) continue;
      out.push({
        key: `lab-${l.id}`,
        pos: [h.x, 1.25, -h.y],
        anchor: "label",
        node: (
          <div className="mono text-[11px] leading-[14px] border border-ink px-1.5 py-0.5 whitespace-nowrap" style={{ background: l.strong ? "#F2C200" : "#FAFAF7", color: "#111418" }}>
            <div className="font-bold">{l.text}</div>
            {l.sub ? <div>{l.sub}</div> : null}
          </div>
        ),
      });
    }
    return out;
  }, [requests, origin, labels, holders]);
  return (
    <div style={{ height }} className="relative bg-paper overflow-hidden" role="img" aria-label={props.ariaLabel}>
      <Canvas
        flat
        frameloop={visible ? "always" : "never"}
        dpr={dpr}
        camera={{ position: [target.x + dist * 0.05, dist * 0.78, -target.y + dist * 0.62], fov: 36, near: 0.1, far: 400 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor("#FAFAF7")}
      >
        <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.5)} />
        <AdaptiveDpr pixelated={false} />
        <Ground />
        <Plots />
        <Roads />
        {origin && ringMinutes != null ? <Rings origin={origin} hour={hour} minutes={ringMinutes} /> : null}
        <Holders holders={holders} lit={lit} highlight={highlight} selectedId={selectedId} onSelect={onSelect} />
        {traffic ? <Traffic /> : null}
        {route && route.length > 1 ? <Line points={route.map((p) => v3(p, 0.06))} color={INK} lineWidth={4} dashed dashSize={0.35} gapSize={0.15} /> : null}
        {runner ? (
          <mesh position={v3(runner, 0.18)}>
            <boxGeometry args={[0.34, 0.3, 0.34]} />
            <meshBasicMaterial color={SIGNAL} />
          </mesh>
        ) : null}
        {origin ? (
          <mesh position={v3(origin, 0.2)}>
            <boxGeometry args={[0.5, 0.4, 0.5]} />
            <meshBasicMaterial color={origin.down ? ALARM : INK} />
          </mesh>
        ) : null}
        <Projector items={items} refs={refs} />
        <OrbitControls target={[target.x, 0, -target.y]} enableDamping dampingFactor={0.08} maxPolarAngle={1.25} minDistance={4} maxDistance={70} makeDefault />
      </Canvas>
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        {items.map((it) => (
          <div
            key={it.key}
            ref={(el) => {
              if (el) refs.current.set(it.key, el);
              else refs.current.delete(it.key);
            }}
            className="absolute left-0 top-0 will-change-transform"
            style={{ visibility: "hidden", zIndex: it.key.startsWith("lab-") ? 3 : it.key.startsWith("area-") ? 1 : 2 }}
          >
            {it.node}
          </div>
        ))}
      </div>
      <p className="absolute left-2 bottom-2 text-[11px] text-ink-2 bg-paper/90 px-1 pointer-events-none">Drag to orbit, scroll to zoom</p>
    </div>
  );
}
