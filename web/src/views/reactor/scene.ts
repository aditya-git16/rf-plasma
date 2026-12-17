import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SPECIES, VIRIDIS_LUT } from "../../figure/luts.ts";

/**
 * Illustrative 3D scene of the simulated discharge. The model is 1D (plane-parallel, infinite
 * electrodes): the scene extrudes the computed n_e(x), sheath edges and sampled particle x positions
 * across finite discs. Scene units are millimetres; the gap runs along +x from the powered electrode.
 */

export type ReactorMode = "3d" | "2d";

export interface ReactorInput {
  ne: ArrayLike<number>;
  /** Brinkmann sheath widths, mm (NaN when undefined). */
  spMm: number;
  sgMm: number;
  /** Stride-4 particle samples [x_mm, vx, energy, lane]. */
  electrons: Float32Array;
  ions: Float32Array;
  kE: number;
  kI: number;
}

export interface ReactorScene {
  update(d: ReactorInput): { neMax: number };
  setMode(m: ReactorMode): void;
  resize(width: number, height: number): void;
  /** Screen positions (px) of the labelled parts, for an HTML overlay. */
  labels(): { id: string; x: number; y: number; visible: boolean }[];
  onRender(cb: () => void): void;
  dispose(): void;
}

const ELECTRODE_T = 3; // mm, illustrative thickness
const MAX_POINTS = 2000;
const TEX_N = 256;

/** Deterministic second coordinate from the particle's lane value, so a particle keeps its place across frames. */
function discPosition(lane: number, R: number): [number, number] {
  const u = lane;
  const v = (lane * 7919.0) % 1;
  const r = Math.sqrt(v) * R;
  const a = u * Math.PI * 2 * 13;
  return [r * Math.cos(a), r * Math.sin(a)];
}

export function createReactorScene(canvas: HTMLCanvasElement, gapMm: number): ReactorScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0xffffff, 1);

  const L = gapMm;
  const R = 2 * L; // disc radius for illustration (GEC-like aspect ratio)
  const centre = new THREE.Vector3(L / 2, 0, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d8d8, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-L, 2 * R, 3 * R);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);

  // Electrodes: discs with their axis along x.
  const discGeo = track(new THREE.CylinderGeometry(R, R, ELECTRODE_T, 96));
  const metal = track(new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.35, roughness: 0.5 }));
  const powered = new THREE.Mesh(discGeo, metal);
  powered.rotation.z = Math.PI / 2;
  powered.position.set(-ELECTRODE_T / 2, 0, 0);
  const grounded = powered.clone();
  grounded.position.set(L + ELECTRODE_T / 2, 0, 0);
  scene.add(powered, grounded);

  // Wiring: RF source behind the powered electrode, return to ground behind the grounded one.
  const wireMat = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
  const srcX = -ELECTRODE_T - 0.9 * L;
  const below = -R - 0.35 * L;
  const wire = (pts: [number, number, number][]) => {
    const g = track(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))));
    scene.add(new THREE.Line(g, wireMat));
  };
  wire([
    [-ELECTRODE_T, 0, 0],
    [srcX, 0, 0],
    [srcX, below, 0],
    [L + ELECTRODE_T + 0.9 * L, below, 0],
    [L + ELECTRODE_T + 0.9 * L, 0, 0],
    [L + ELECTRODE_T, 0, 0],
  ]);
  const source = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.22 * L, 0.035 * L, 12, 48)),
    track(new THREE.MeshStandardMaterial({ color: 0x111111 })),
  );
  source.position.set(srcX, below / 2, 0);
  scene.add(source);

  // Discharge volume: an open cylinder whose texture runs along x and carries n_e(x) as colour and opacity.
  const texData = new Uint8Array(TEX_N * 4);
  const tex = track(new THREE.DataTexture(texData, 1, TEX_N, THREE.RGBAFormat));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const plasmaMat = track(
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  const plasma = new THREE.Mesh(track(new THREE.CylinderGeometry(R * 0.985, R * 0.985, L, 128, 1, true)), plasmaMat);
  plasma.rotation.z = -Math.PI / 2; // cylinder v runs from x = 0 (v = 0) to x = L (v = 1)
  plasma.position.copy(centre);
  scene.add(plasma);

  // Sheath edges: circles at x = s_p and x = L - s_g.
  const ringGeo = track(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 129 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2;
        return new THREE.Vector3(0, R * Math.cos(a), R * Math.sin(a));
      }),
    ),
  );
  const ringMat = track(new THREE.LineDashedMaterial({ color: 0x111111, dashSize: 2.2, gapSize: 1.6 }));
  const ringP = new THREE.Line(ringGeo, ringMat);
  const ringG = new THREE.Line(ringGeo, ringMat);
  ringP.computeLineDistances();
  ringG.computeLineDistances();
  scene.add(ringP, ringG);

  // Particles.
  const mkPoints = (color: string) => {
    const g = track(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3), 3));
    g.setDrawRange(0, 0);
    const m = track(new THREE.PointsMaterial({ color: new THREE.Color(color), size: 2.4, sizeAttenuation: false }));
    const p = new THREE.Points(g, m);
    scene.add(p);
    return p;
  };
  const ePts = mkPoints(SPECIES.electron);
  const iPts = mkPoints(SPECIES.ion);

  // Cameras.
  const persp = new THREE.PerspectiveCamera(35, 1, 0.5, 40 * L);
  persp.position.set(L / 2 - 1.1 * R, 0.8 * R, 3.9 * R);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -40 * L, 40 * L);
  ortho.position.set(L / 2, 0, 10 * L);
  let mode: ReactorMode = "3d";
  let camera: THREE.Camera = persp;
  const controls = new OrbitControls(persp, canvas);
  controls.target.copy(centre);
  controls.update();

  let width = 1;
  let height = 1;
  let renderCb: (() => void) | null = null;
  let raf = 0;
  const render = () => {
    raf = 0;
    renderer.render(scene, camera);
    renderCb?.();
  };
  const requestRender = () => {
    if (!raf) raf = requestAnimationFrame(render);
  };
  controls.addEventListener("change", requestRender);

  const fitOrtho = () => {
    // Side cross-section: show the gap with the electrodes and wiring, keeping aspect.
    const halfW = 0.5 * (L + 2 * ELECTRODE_T + 2.2 * L);
    const halfH = R + 0.6 * L;
    const aspect = width / height;
    const hw = Math.max(halfW, halfH * aspect);
    const hh = hw / aspect;
    ortho.left = -hw;
    ortho.right = hw;
    ortho.top = hh;
    ortho.bottom = -hh;
    ortho.position.set(L / 2, -0.15 * L, 10 * L);
    ortho.lookAt(L / 2, -0.15 * L, 0);
    ortho.updateProjectionMatrix();
  };

  let neMax = 0;

  return {
    update(d) {
      // Stable colour scale: follow increases at once, decay slowly.
      let m = 0;
      for (let i = 0; i < d.ne.length; i++) if (Number.isFinite(d.ne[i]) && d.ne[i] > m) m = d.ne[i];
      neMax = Math.max(m, neMax * 0.985);
      const n = d.ne.length;
      for (let j = 0; j < TEX_N; j++) {
        const xi = (j / (TEX_N - 1)) * (n - 1);
        const i0 = Math.floor(xi);
        const i1 = Math.min(n - 1, i0 + 1);
        const v0 = d.ne[i0];
        const v1 = d.ne[i1];
        const v = (Number.isFinite(v0) ? v0 : 0) * (1 - (xi - i0)) + (Number.isFinite(v1) ? v1 : 0) * (xi - i0);
        const t = neMax > 0 ? Math.max(0, Math.min(1, v / neMax)) : 0;
        const k = Math.round(t * 255) * 4;
        texData[4 * j] = VIRIDIS_LUT[k];
        texData[4 * j + 1] = VIRIDIS_LUT[k + 1];
        texData[4 * j + 2] = VIRIDIS_LUT[k + 2];
        texData[4 * j + 3] = Math.round(225 * Math.pow(t, 0.8));
      }
      tex.needsUpdate = true;

      ringP.visible = Number.isFinite(d.spMm);
      ringG.visible = Number.isFinite(d.sgMm);
      if (ringP.visible) ringP.position.x = d.spMm;
      if (ringG.visible) ringG.position.x = L - d.sgMm;

      const place = (pts: THREE.Points, src: Float32Array, k: number) => {
        const attr = pts.geometry.getAttribute("position") as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const cnt = Math.min(k, MAX_POINTS);
        for (let i = 0; i < cnt; i++) {
          const [y, z] = discPosition(src[4 * i + 3], R * 0.95);
          arr[3 * i] = src[4 * i];
          arr[3 * i + 1] = y;
          arr[3 * i + 2] = z;
        }
        attr.needsUpdate = true;
        pts.geometry.setDrawRange(0, cnt);
      };
      place(iPts, d.ions, d.kI);
      place(ePts, d.electrons, d.kE);
      requestRender();
      return { neMax };
    },
    setMode(m) {
      mode = m;
      camera = m === "3d" ? persp : ortho;
      controls.enabled = m === "3d";
      if (m === "2d") fitOrtho();
      requestRender();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setSize(width, height, false);
      persp.aspect = width / height;
      persp.updateProjectionMatrix();
      if (mode === "2d") fitOrtho();
      requestRender();
    },
    labels() {
      const at = (id: string, p: THREE.Vector3, visible = true) => {
        const v = p.clone().project(camera);
        return { id, x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, visible: visible && v.z < 1 };
      };
      return [
        at("powered", new THREE.Vector3(-ELECTRODE_T, R + 0.12 * L, 0)),
        at("grounded", new THREE.Vector3(L + ELECTRODE_T, R + 0.12 * L, 0)),
        at("source", new THREE.Vector3(srcX, below / 2 + 0.45 * L, 0)),
      ];
    },
    onRender(cb) {
      renderCb = cb;
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      controls.removeEventListener("change", requestRender);
      controls.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    },
  };
}
