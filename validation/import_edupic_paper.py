"""Convert the raw data published with eduPIC 1.0 into a reference for case ar-ccp-edupic-ss.

    git clone https://github.com/donkozoltan/eduPIC /tmp/eduPIC   # commit 3205072
    python3 validation/import_edupic_paper.py /tmp/eduPIC

Source files (C/ReferenceCase_RawData): Figure10_density.dat (x, n_e, n_i on 400 nodes),
Figure12_eepf.dat (0.05 eV bins, normalised so that the integral of f_p sqrt(e) de = 1),
Figure13_ifed.dat (1 eV bins, powered and grounded, unit sum), Figure11*_xt.dat (400 nodes x 200 time bins).
Conversion: the same binning and interpolation as validation/make_reference.py; no other processing.
"""

import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "standard"))
sys.path.insert(0, str(ROOT / "validation"))
from compare import axis_values  # noqa: E402
from make_reference import interp, sig  # noqa: E402

CASE = "ar-ccp-edupic-ss"


def table(path):
    return [list(map(float, line.split())) for line in path.read_text().splitlines() if line.strip()]


def main(src):
    raw = pathlib.Path(src) / "C" / "ReferenceCase_RawData"
    case = json.loads((ROOT / "cases" / CASE / "case.json").read_text())
    axes = {k: axis_values(v) for k, v in case["outputs"]["axes"].items()}

    dens = table(raw / "Figure10_density.dat")
    x = [r[0] for r in dens]
    eepf_fine = table(raw / "Figure12_eepf.dat")
    eedf = [r[1] * math.sqrt(r[0]) for r in eepf_fine]  # per eV on 0.05 eV bins
    e_el = axes["e_el_ev"]
    ifed = table(raw / "Figure13_ifed.dat")  # 1 eV bins, unit sum, so per eV
    arrays = {
        "ne_avg_m3": interp([r[1] for r in dens], x, axes["x_m"]),
        "ni_avg_m3": interp([r[2] for r in dens], x, axes["x_m"]),
        "eepf_center": [sum(eedf[10 * k : 10 * k + 10]) / 10 / math.sqrt(e_el[k]) for k in range(60)],
        "iedf_powered": [(ifed[2 * k][1] + ifed[2 * k + 1][1]) / 2 for k in range(100)],
    }

    def xt(name, nx=100):
        m = table(raw / name)  # rows: x nodes, columns: time bins
        n_x, n_t = len(m), len(m[0])
        out = []
        for b in range(n_t // 2):
            col = [(m[i][2 * b] + m[i][2 * b + 1]) / 2 for i in range(n_x)]
            out.extend(sig(v) for v in interp(col, [0.0, 1.0], [j / (nx - 1) for j in range(nx)]))
        return out

    ref = {
        "standard": "rfpl.reference.v0.1", "case": CASE, "id": "edupic-2021", "kind": "published",
        "label": "eduPIC 1.0 (C), published raw data",
        "code": {"name": "eduPIC", "version": "1.0 (C), commit 3205072", "language": "C++",
                 "url": "https://github.com/donkozoltan/eduPIC"},
        "method": {"weight": 7.0e4, "n_grid": 400, "steps_per_cycle": 4000, "ion_subcycling": 20,
                   "cycles": "about 7900 (Figure9_conv.dat ends at cycle 7940)"},
        "source": "Z. Donko et al., Plasma Sources Sci. Technol. 30, 095017 (2021); data files C/ReferenceCase_RawData, GPLv3",
        "axes": axes,
        "values": {"arrays": {k: [sig(v, 6) for v in vals] for k, vals in arrays.items()}, "scalars": {}},
        "xt": {"n_phase": 100, "nx": 100, "ne_m3": xt("Figure11a)_ne_xt.dat"), "pot_v": xt("Figure11c)_pot_xt.dat"),
               "ioniz_m3_s": xt("Figure11k)_ioniz_xt.dat"), "mean_energy_ev": xt("Figure11i)_meanee_xt.dat")},
    }
    out = ROOT / "cases" / CASE / "references"
    out.mkdir(exist_ok=True)
    xt_data = ref.pop("xt")
    ref["has_xt"] = True
    (out / "edupic-2021.json").write_text(json.dumps(ref, separators=(",", ":")))
    (out / "edupic-2021.xt.json").write_text(json.dumps(xt_data, separators=(",", ":")))
    print("wrote", out / "edupic-2021.json", "centre n_e", arrays["ne_avg_m3"][50])


if __name__ == "__main__":
    main(sys.argv[1])
