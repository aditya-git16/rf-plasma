//! Native CLI runner for RF Plasma Lab (verification, reference runs, and checkpointing).

use std::env;
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use rf_plasma_engine::config::SimulationConfig;
use rf_plasma_engine::state::CheckpointState;
use rf_plasma_engine::Simulation;

fn print_usage() {
    eprintln!(
        "Usage: rf-plasma-cli [OPTIONS]
  --cycles <N>             Number of equilibration RF cycles before measurement (default: 0)
  --measure-cycles <M>     Number of RF cycles with measurement accumulation active (default: 50)
  --seed <S>               Explicit RNG seed (default: 20210917)
  --config <PATH>          Optional JSON SimulationConfig path
  --out-dir <DIR>          Output directory for diagnostics.json & convergence.csv
  --save-checkpoint <PATH> Save final CheckpointState JSON
  --load-checkpoint <PATH> Resume from CheckpointState JSON (skips --cycles init)"
    );
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut cycles: u64 = 0;
    let mut measure_cycles: u64 = 50;
    let mut seed_override: Option<u64> = None;
    let mut config_path: Option<PathBuf> = None;
    let mut out_dir: Option<PathBuf> = None;
    let mut save_ckpt: Option<PathBuf> = None;
    let mut load_ckpt: Option<PathBuf> = None;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--cycles" => {
                i += 1;
                cycles = args.get(i).expect("--cycles value").parse().expect("u64");
            }
            "--measure-cycles" => {
                i += 1;
                measure_cycles = args.get(i).expect("--measure-cycles value").parse().expect("u64");
            }
            "--seed" => {
                i += 1;
                seed_override = Some(args.get(i).expect("--seed value").parse().expect("u64"));
            }
            "--config" => {
                i += 1;
                config_path = Some(PathBuf::from(args.get(i).expect("--config path")));
            }
            "--out-dir" => {
                i += 1;
                out_dir = Some(PathBuf::from(args.get(i).expect("--out-dir path")));
            }
            "--save-checkpoint" => {
                i += 1;
                save_ckpt = Some(PathBuf::from(args.get(i).expect("--save-checkpoint path")));
            }
            "--load-checkpoint" => {
                i += 1;
                load_ckpt = Some(PathBuf::from(args.get(i).expect("--load-checkpoint path")));
            }
            "-h" | "--help" => {
                print_usage();
                return;
            }
            other => {
                eprintln!("Unknown argument: {other}");
                print_usage();
                std::process::exit(2);
            }
        }
        i += 1;
    }

    let start = Instant::now();
    let mut sim = if let Some(ref ckpt_path) = load_ckpt {
        let raw = fs::read_to_string(ckpt_path).expect("read checkpoint");
        let state: CheckpointState = serde_json::from_str(&raw).expect("parse checkpoint");
        Simulation::restore_state(state).expect("restore checkpoint")
    } else {
        let mut cfg = if let Some(ref cfg_path) = config_path {
            let raw = fs::read_to_string(cfg_path).expect("read config");
            serde_json::from_str(&raw).expect("parse config")
        } else {
            SimulationConfig::reference_argon_ccp()
        };
        if let Some(s) = seed_override {
            cfg.seed = s;
        }
        Simulation::initialize(cfg).expect("initialize simulation")
    };

    let n_t = sim.config().n_steps_per_cycle as u64;
    if load_ckpt.is_none() && cycles > 0 {
        let out = sim.advance(cycles * n_t).expect("advance equilibration");
        if sim.is_halted() {
            eprintln!("Halted during equilibration: {:?}", out.status);
        }
    }

    if measure_cycles > 0 && !sim.is_halted() {
        sim.reset_accumulation(true);
        let out = sim.advance(measure_cycles * n_t).expect("advance measurement");
        if sim.is_halted() {
            eprintln!("Halted during measurement: {:?}", out.status);
        }
    }

    let elapsed_s = start.elapsed().as_secs_f64();
    let diag = sim.get_diagnostics();
    println!(
        "cycles={} time_s={:.6e} N_e={} N_i={} ne_center={:?} wall_s={:.3}",
        diag.cycle,
        diag.time_s,
        diag.n_e,
        diag.n_i,
        diag.ne_avg_m3.as_ref().map(|v| v[v.len() / 2]),
        elapsed_s
    );

    if let Some(dir) = out_dir {
        fs::create_dir_all(&dir).expect("create out-dir");
        let diag_json = serde_json::to_string_pretty(&diag).expect("serialize diagnostics");
        fs::write(dir.join("diagnostics.json"), diag_json).expect("write diagnostics.json");

        let mut csv = String::from("cycle,time_s,n_e,n_i\n");
        for pt in &diag.count_history {
            csv.push_str(&format!("{},{:.9e},{},{}\n", pt.cycle, pt.time_s, pt.n_e, pt.n_i));
        }
        fs::write(dir.join("convergence.csv"), csv).expect("write convergence.csv");

        // Space-time maps averaged over the measurement window: [n_phase, n_grid, cycles, ne, pot, S_iz, mean_e].
        let xt = sim.xt_data(true);
        if xt.len() > 3 && xt[0] > 0.0 {
            let (n_ph, n_g) = (xt[0] as usize, xt[1] as usize);
            let block = |k: usize| -> Vec<f32> { xt[3 + k * n_ph * n_g..3 + (k + 1) * n_ph * n_g].to_vec() };
            let xt_json = serde_json::json!({
                "n_phase": n_ph, "n_grid": n_g, "cycles": xt[2],
                "layout": "row-major [phase_bin * n_grid + node]; phase bins cover t/T in [0, 1)",
                "ne_m3": block(0), "pot_v": block(1), "ioniz_m3_s": block(2), "mean_energy_ev": block(3),
            });
            fs::write(dir.join("xt.json"), serde_json::to_string(&xt_json).expect("serialize xt")).expect("write xt.json");
        }
    }

    if let Some(ckpt_path) = save_ckpt {
        if let Some(parent) = ckpt_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent).expect("create checkpoint dir");
            }
        }
        let state = sim.export_state();
        let raw = serde_json::to_string(&state).expect("serialize checkpoint");
        fs::write(ckpt_path, raw).expect("write checkpoint");
    }
}
