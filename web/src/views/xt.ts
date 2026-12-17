export type XtField = "ne" | "pot" | "iz" | "energy";
const ORDER: XtField[] = ["ne", "pot", "iz", "energy"];

/** Engine layout: [nPh, nG, cycles, ne(nPh·nG), pot, iz, energy], data[ph·nG + x]. */
export function sliceXt(
  buf: Float32Array | null,
  field: XtField,
): { nPh: number; nG: number; cycles: number; data: Float32Array } | null {
  if (!buf || buf.length < 3) return null;
  const nPh = Math.round(buf[0]);
  const nG = Math.round(buf[1]);
  const cells = nPh * nG;
  if (nPh <= 0 || nG <= 0 || buf.length < 3 + 4 * cells) return null;
  const off = 3 + ORDER.indexOf(field) * cells;
  return { nPh, nG, cycles: buf[2], data: buf.subarray(off, off + cells) };
}

/** Engine layout: [nx, nv, vmin_mps, vmax_mps, counts(nv·nx)], counts[iv·nx + ix]. */
export function sliceHist(
  buf: Float32Array | null,
): { nx: number; nv: number; vmin: number; vmax: number; counts: Float32Array } | null {
  if (!buf || buf.length < 4) return null;
  const nx = Math.round(buf[0]);
  const nv = Math.round(buf[1]);
  if (nx <= 0 || nv <= 0 || buf.length < 4 + nx * nv) return null;
  return { nx, nv, vmin: buf[2], vmax: buf[3], counts: buf.subarray(4, 4 + nx * nv) };
}
