//! Measures how far sampled Ar+ ions move in one RF period, by region (reference case, seed 20210917).
//! Run: cargo run --release --manifest-path validation/ion_motion/Cargo.toml
//! Ions are tracked across frames by their lane value, a hash of the particle id.
use rf_plasma_engine::{config::SimulationConfig, Simulation};
use std::collections::HashMap;
fn ions(f: &[f32]) -> HashMap<u32, (f32, f32)> {
    let (ke, ki) = (f[8] as usize, f[9] as usize);
    let o = 12 + 4 * ke;
    (0..ki).map(|i| { let r = &f[o + 4*i..o + 4*i + 4]; (r[3].to_bits(), (r[0], r[1])) }).collect()
}
fn main() {
    let mut sim = Simulation::initialize(SimulationConfig::reference_argon_ccp()).unwrap();
    let n = sim.config().n_steps_per_cycle as u64;
    for target in [30u64, 150] {
        while sim.cycle() < target { sim.advance(n).unwrap(); }
        let a = sim.frame_data(2000);
        println!("cycle {} N_e={} N_i={} s_p={:.2}mm s_g={:.2}mm", sim.cycle(), a[6], a[7], a[4], a[5]);
        let ia = ions(&a);
        sim.advance(n).unwrap();
        let ib = ions(&sim.frame_data(2000));
        for (name, lo, hi) in [("near electrodes (x<4 or x>21 mm)", 0.0, 4.0), ("bulk (8-17 mm)", 8.0, 17.0)] {
            let mut d = vec![]; let mut v = vec![];
            for (k, (x0, vx)) in &ia { if let Some((x1, _)) = ib.get(k) {
                let inr = if lo == 0.0 { *x0 < 4.0 || *x0 > 21.0 } else { *x0 > lo && *x0 < hi };
                if inr { d.push((x1 - x0).abs() * 1000.0); v.push(vx.abs()); } } }
            d.sort_by(|a,b| a.partial_cmp(b).unwrap()); v.sort_by(|a,b| a.partial_cmp(b).unwrap());
            if d.is_empty() { continue; }
            println!("  {name}: n={} |dx| per RF period median {:.0} um, p90 {:.0} um; |vx| median {:.2} km/s, p90 {:.2} km/s",
                d.len(), d[d.len()/2], d[d.len()*9/10], v[v.len()/2], v[v.len()*9/10]);
        }
    }
}
