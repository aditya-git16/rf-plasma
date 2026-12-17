import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SPECIES, VIRIDIS_LUT } from "../../figure/luts.ts";

/**
 * Illustrative 3D scene of the simulated discharge. The model is 1D (plane-parallel, infinite
 * electrodes): every quantity drawn along x — n_e(x), the Brinkmann sheath widths, particle x and
 * v_x — is simulation output; the disc radius and the particles' y, z placement are not.
 * Scene units are millimetres; the gap runs along +x from the powered electrode at x = 0.
 */

export type ReactorMode = "3d" | "2d";

export interface ReactorInput {
  ne: ArrayLike<number>;
  /** Brinkmann sheath widths, mm (NaN when undefined). */
  spMm: number;
  sgMm: number;
  /** Stride-4 particle samples [x_mm, vx_km/s, energy_eV, lane]. */
  electrons: Float32Array;
  ions: Float32Array;
  kE: number;
  kI: number;
}

export interface SceneLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  /** Text runs from the anchor ("start"), ends at it ("end"), or is centred on it (default). */
  align?: "start" | "end";
}

export interface ReactorScene {
  update(d: ReactorInput): { neMax: number };
  setMode(m: ReactorMode): void;
  resize(width: number, height: number): void;
  /** Screen positions (px) of the labelled parts, for an HTML overlay. */
  labels(): SceneLabel[];
  onRender(cb: () => void): void;
  dispose(): void;
}

const ELECTRODE_T = 3; // mm, drawn thickness
const MAX_POINTS = 2000;
const TEX_N = 256;
const SLICES = 120;
/** Half-height of the 2D cross-section band, in units of the gap L. */
const BAND = 0.8;
/** Ion line length is the distance covered at the current v_x in this many RF periods. */
export const ION_LINE_PERIODS = 10;

/** Deterministic disc position from the particle's lane value, so a particle keeps its place across frames. */
function discPosition(lane: number, R: number): [number, number] {
  const v = (lane * 7919.0) % 1;
  const r = Math.sqrt(v) * R;
  const a = lane * Math.PI * 2 * 13;
  return [r * Math.cos(a), r * Math.sin(a)];
}

function viridis(t: number): [number, number, number] {
  const k = 4 * Math.max(0, Math.min(255, Math.round(t * 255)));
  return [VIRIDIS_LUT[k], VIRIDIS_LUT[k + 1], VIRIDIS_LUT[k + 2]];
}

export function createReactorScene(canvas: HTMLCanvasElement, gapMm: number, rfPeriodS: number): ReactorScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0xffffff, 1);

  const L = gapMm;
  const R = 2 * L; // drawn disc radius (illustrative)
  const centre = new THREE.Vector3(L / 2, 0, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d8d8, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(-L, 2 * R, 3 * R);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);
  const ink = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
  const schematic = new THREE.Group(); // circuit drawing, shown in 3D only
  scene.add(schematic);
  const polyline = (pts: [number, number, number][]) => {
    const g = track(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))));
    schematic.add(new THREE.Line(g, ink));
  };

  // Electrodes: discs with their axis along x, faces at x = 0 and x = L.
  const discGeo = track(new THREE.CylinderGeometry(R, R, ELECTRODE_T, 96));
  const metal = track(new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.35, roughness: 0.5 }));
  const powered = new THREE.Mesh(discGeo, metal);
  powered.rotation.z = Math.PI / 2;
  powered.position.set(-ELECTRODE_T / 2, 0, 0);
  const grounded = powered.clone();
  grounded.position.set(L + ELECTRODE_T / 2, 0, 0);
  scene.add(powered, grounded);

  // Circuit schematic in the z = 0 plane: source on the powered side, ground on the other.
  const srcX = -ELECTRODE_T - 0.9 * L;
  const gndX = L + ELECTRODE_T + 0.9 * L;
  const srcY = -0.55 * R;
  const srcR = 0.2 * L;
  const busY = -R - 0.35 * L;
  polyline([[-ELECTRODE_T, 0, 0], [srcX, 0, 0], [srcX, srcY + srcR, 0]]);
  polyline([[srcX, srcY - srcR, 0], [srcX, busY, 0], [gndX, busY, 0], [gndX, 0, 0], [L + ELECTRODE_T, 0, 0]]);
  polyline(
    Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return [srcX + srcR * Math.cos(a), srcY + srcR * Math.sin(a), 0] as [number, number, number];
    }),
  );
  polyline(
    Array.from({ length: 33 }, (_, i) => {
      const u = i / 32;
      return [srcX - 0.6 * srcR + 1.2 * srcR * u, srcY + 0.35 * srcR * Math.sin(u * Math.PI * 2), 0] as [number, number, number];
    }),
  );
  polyline([[gndX, busY, 0], [gndX, busY - 0.12 * L, 0]]);
  for (const [w, dy] of [[0.36, 0], [0.24, 0.09], [0.12, 0.18]] as const) {
    polyline([[gndX - w * L, busY - 0.12 * L - dy * L, 0], [gndX + w * L, busY - 0.12 * L - dy * L, 0]]);
  }

  // Plasma volume (3D): slices perpendicular to x, colour and opacity from n_e at the slice.
  const sliceGeo = track(new THREE.CircleGeometry(R * 0.985, 72));
  const slices: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  for (let k = 0; k < SLICES; k++) {
    const m = track(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
    const s = new THREE.Mesh(sliceGeo, m);
    s.rotation.y = Math.PI / 2;
    s.position.set(((k + 0.5) / SLICES) * L, 0, 0);
    scene.add(s);
    slices.push(s);
  }

  // Cross-section (2D): an opaque meridional plane carrying n_e(x).
  const planeData = new Uint8Array(TEX_N * 4);
  const planeTex = track(new THREE.DataTexture(planeData, TEX_N, 1, THREE.RGBAFormat));
  planeTex.magFilter = THREE.LinearFilter;
  planeTex.minFilter = THREE.LinearFilter;
  planeTex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(track(new THREE.PlaneGeometry(L, 2 * BAND * L)), track(new THREE.MeshBasicMaterial({ map: planeTex })));
  plane.position.set(L / 2, 0, -1);
  plane.visible = false;
  scene.add(plane);

  // Sheaths: slabs from each electrode face to the Brinkmann edge, plus dashed edge rings.
  const slabGeo = track(new THREE.CylinderGeometry(R, R, 1, 96, 1, false));
  const slabMat = track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(SPECIES.ion), transparent: true, opacity: 0.16, depthWrite: false }),
  );
  const slabP = new THREE.Mesh(slabGeo, slabMat);
  const slabG = new THREE.Mesh(slabGeo, slabMat);
  for (const s of [slabP, slabG]) {
    s.rotation.z = Math.PI / 2;
    scene.add(s);
  }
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

  // Particles: electrons as points; ions as points with a line of length v_x · N·T.
  const mkPoints = (color: string, size: number) => {
    const g = track(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3), 3));
    g.setDrawRange(0, 0);
    const p = new THREE.Points(g, track(new THREE.PointsMaterial({ color: new THREE.Color(color), size, sizeAttenuation: false })));
    scene.add(p);
    return p;
  };
  const ePts = mkPoints(SPECIES.electron, 2.4);
  const iPts = mkPoints(SPECIES.ion, 2.6);
  const iLineGeo = track(new THREE.BufferGeometry());
  iLineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 6), 3));
  iLineGeo.setDrawRange(0, 0);
  const iLines = new THREE.LineSegments(
    iLineGeo,
    track(new THREE.LineBasicMaterial({ color: new THREE.Color(SPECIES.ion), transparent: true, opacity: 0.6 })),
  );
  scene.add(iLines);
  const mmPerKms = rfPeriodS * ION_LINE_PERIODS * 1e6; // v[km/s] · τ[s] → mm

  // Cameras.
  const persp = new THREE.PerspectiveCamera(35, 1, 0.5, 40 * L);
  persp.position.set(L / 2 - 1.25 * R, 0.85 * R, 4.4 * R);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -40 * L, 40 * L);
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
    // The gap with the electrode faces and a margin for labels; the schematic stays in the 3D view.
    const halfW = 0.5 * L + ELECTRODE_T + 0.3 * L;
    const halfH = (BAND + 0.3) * L;
    const aspect = width / height;
    const hw = Math.max(halfW, halfH * aspect);
    const hh = hw / aspect;
    ortho.left = -hw;
    ortho.right = hw;
    ortho.top = hh;
    ortho.bottom = -hh;
    ortho.position.set(L / 2, 0, 10 * L);
    ortho.lookAt(L / 2, 0, 0);
    ortho.updateProjectionMatrix();
  };

  let neMax = 0;
  let sp = NaN;
  let sg = NaN;
  let last: ReactorInput | null = null;

  const placeParticles = (d: ReactorInput) => {
    const flat = mode === "2d";
    const put = (pts: THREE.Points, src: Float32Array, k: number) => {
      const attr = pts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const cnt = Math.min(k, MAX_POINTS);
      for (let i = 0; i < cnt; i++) {
        const [y, z] = discPosition(src[4 * i + 3], R * 0.95);
        arr[3 * i] = src[4 * i];
        arr[3 * i + 1] = flat ? (y / R) * BAND * L : y;
        arr[3 * i + 2] = flat ? 1 : z; // in 2D, in front of the cross-section plane
      }
      attr.needsUpdate = true;
      pts.geometry.setDrawRange(0, cnt);
      return cnt;
    };
    put(ePts, d.electrons, d.kE);
    const nI = put(iPts, d.ions, d.kI);
    const src = (iPts.geometry.getAttribute("position") as THREE.BufferAttribute).array as Float32Array;
    const la = iLineGeo.getAttribute("position") as THREE.BufferAttribute;
    const dst = la.array as Float32Array;
    for (let i = 0; i < nI; i++) {
      const x0 = src[3 * i];
      const x1 = Math.max(0, Math.min(L, x0 + d.ions[4 * i + 1] * mmPerKms));
      dst.set([x0, src[3 * i + 1], src[3 * i + 2], x1, src[3 * i + 1], src[3 * i + 2]], 6 * i);
    }
    la.needsUpdate = true;
    iLineGeo.setDrawRange(0, 2 * nI);
  };

  const setSheath = (slab: THREE.Mesh, ring: THREE.Line, w: number, fromRight: boolean) => {
    const ok = Number.isFinite(w) && w > 0;
    slab.visible = ok;
    ring.visible = ok;
    if (!ok) return;
    slab.scale.y = w; // local y is the cylinder axis, rotated onto world x
    slab.position.x = fromRight ? L - w / 2 : w / 2;
    ring.position.x = fromRight ? L - w : w;
  };

  return {
    update(d) {
      last = d;
      let m = 0;
      for (let i = 0; i < d.ne.length; i++) if (Number.isFinite(d.ne[i]) && d.ne[i] > m) m = d.ne[i];
      neMax = Math.max(m, neMax * 0.985); // follow increases at once, decay slowly
      const n = d.ne.length;
      const neAt = (x: number) => {
        const xi = Math.max(0, Math.min(n - 1, (x / L) * (n - 1)));
        const i0 = Math.floor(xi);
        const i1 = Math.min(n - 1, i0 + 1);
        const a = Number.isFinite(d.ne[i0]) ? d.ne[i0] : 0;
        const b = Number.isFinite(d.ne[i1]) ? d.ne[i1] : 0;
        return a + (b - a) * (xi - i0);
      };
      const norm = (v: number) => (neMax > 0 ? Math.max(0, Math.min(1, v / neMax)) : 0);
      for (let k = 0; k < SLICES; k++) {
        const t = norm(neAt(((k + 0.5) / SLICES) * L));
        const [r, g, b] = viridis(t);
        const mat = slices[k].material;
        mat.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        mat.opacity = 0.07 * t;
      }
      for (let j = 0; j < TEX_N; j++) {
        const [r, g, b] = viridis(norm(neAt((j / (TEX_N - 1)) * L)));
        planeData.set([r, g, b, 255], 4 * j);
      }
      planeTex.needsUpdate = true;

      sp = d.spMm;
      sg = d.sgMm;
      setSheath(slabP, ringP, sp, false);
      setSheath(slabG, ringG, sg, true);
      placeParticles(d);
      requestRender();
      return { neMax };
    },
    setMode(m) {
      mode = m;
      camera = m === "3d" ? persp : ortho;
      controls.enabled = m === "3d";
      for (const s of slices) s.visible = m === "3d";
      plane.visible = m === "2d";
      schematic.visible = m === "3d";
      // In 2D, squash the sheath slabs and edge rings onto the cross-section band.
      const k = m === "2d" ? (BAND * L) / R : 1;
      for (const s of [slabP, slabG]) s.scale.x = k; // local x is world −y after the rotation
      for (const r of [ringP, ringG]) r.scale.y = k;
      if (m === "2d") fitOrtho();
      if (last) placeParticles(last);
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
      const at = (id: string, p: THREE.Vector3, visible = true, align?: "start" | "end"): SceneLabel => {
        const v = p.clone().project(camera);
        return { id, x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, visible: visible && v.z < 1, align };
      };
      const flat = mode === "2d";
      const top = flat ? (BAND + 0.08) * L : R + 0.12 * L;
      const bottom = flat ? -(BAND + 0.04) * L - 0.1 * L : -R - 0.2 * L;
      const bulkL = Number.isFinite(sp) ? sp : 0;
      const bulkR = Number.isFinite(sg) ? L - sg : L;
      return [
        at("powered", new THREE.Vector3(flat ? 0.02 * L : -ELECTRODE_T - 0.7 * L, flat ? bottom : top, 0), true, flat ? "start" : undefined),
        at("grounded", new THREE.Vector3(flat ? 0.98 * L : L + ELECTRODE_T + 0.7 * L, flat ? bottom : top, 0), true, flat ? "end" : undefined),
        at("source", new THREE.Vector3(srcX - srcR - 0.5 * L, srcY + 0.08 * L, 0), !flat),
        at("sheath-p", new THREE.Vector3(bulkL / 2, flat ? top : bottom, 0), bulkL > 1),
        at("sheath-g", new THREE.Vector3((L + bulkR) / 2, flat ? top : bottom, 0), L - bulkR > 1),
        at("bulk", new THREE.Vector3((bulkL + bulkR) / 2, top, 0), bulkR - bulkL > 2),
      ];
    },
    onRender(cb) {
      renderCb = cb;
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      controls.removeEventListener("change", requestRender);
      controls.dispose();
      for (const o of disposables) o.dispose();
      renderer.dispose();
    },
  };
}
