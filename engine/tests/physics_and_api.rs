use std::collections::HashSet;

use rf_plasma_engine::config::SimulationConfig;
use rf_plasma_engine::constants::{
    AR_MASS, DE_FED_EV, EPSILON0, EV_TO_J, E_CHARGE, E_EXC_TH, E_ION_TH, E_MASS, TWO_PI,
    XT_PHASE_BINS,
};
use rf_plasma_engine::cross_sections::CrossSectionTables;
use rf_plasma_engine::diagnostics::{brinkmann_edges, SimulationStatus};
use rf_plasma_engine::particles::{
    check_boundaries, collide_electrons, collide_ions, deposit_density, push_particles,
    BoundaryRecording, CollisionCounts, Particle,
};
use rf_plasma_engine::poisson::PoissonWorkspace;
use rf_plasma_engine::rng::DeterministicRng;
use rf_plasma_engine::Simulation;

#[test]
fn charge_deposition_weighting_and_boundary_halves() {
    let mut cfg = SimulationConfig::reference_argon_ccp();
    cfg.n_grid = 11;
    let dx = cfg.dx();
    let inv_dx = cfg.inv_dx();
    let df = cfg.density_factor();

    let particles = vec![
        Particle { id: 1, x: 0.0, vx: 0.0, vy: 0.0, vz: 0.0 },
        Particle { id: 2, x: 0.5 * dx, vx: 0.0, vy: 0.0, vz: 0.0 },
        Particle { id: 3, x: 5.25 * dx, vx: 0.0, vy: 0.0, vz: 0.0 },
        Particle { id: 4, x: cfg.gap_m, vx: 0.0, vy: 0.0, vz: 0.0 },
    ];
    let mut density = vec![0.0; cfg.n_grid];
    deposit_density(&particles, &mut density, inv_dx, df);

    assert!((density[0] - 2.0 * (1.0 + 0.5) * df).abs() < 1e-6 * df);
    assert!((density[1] - 0.5 * df).abs() < 1e-6 * df);
    assert!((density[5] - 0.75 * df).abs() < 1e-6 * df);
    assert!((density[6] - 0.25 * df).abs() < 1e-6 * df);
    assert!((density[10] - 2.0 * 1.0 * df).abs() < 1e-6 * df);

    let mut integral = 0.5 * (density[0] + density[cfg.n_grid - 1]);
    for &n in &density[1..(cfg.n_grid - 1)] {
        integral += n;
    }
    integral *= dx;
    let expected = (particles.len() as f64) * cfg.weight / cfg.electrode_area_m2;
    assert!(
        (integral - expected).abs() / expected < 1e-12,
        "integral {integral} != expected {expected}"
    );
}

#[test]
fn poisson_solver_zero_and_uniform_charge_analytical() {
    let n_g = 101;
    let gap = 0.02;
    let dx = gap / ((n_g - 1) as f64);
    let mut ws = PoissonWorkspace::new(n_g);
    let mut pot = vec![0.0; n_g];
    let mut efield = vec![0.0; n_g];

    let rho_zero = vec![0.0; n_g];
    ws.solve(&mut pot, &mut efield, &rho_zero, 120.0, 0.0, dx);
    for i in 0..n_g {
        let x = (i as f64) * dx;
        let expected_phi = 120.0 * (1.0 - x / gap);
        assert!((pot[i] - expected_phi).abs() < 1e-11);
        assert!((efield[i] - 120.0 / gap).abs() < 1e-9);
    }

    let v0 = -50.0;
    let rho0 = 1.0e-4;
    let rho_unif = vec![rho0; n_g];
    ws.solve(&mut pot, &mut efield, &rho_unif, v0, 0.0, dx);
    for i in 0..n_g {
        let x = (i as f64) * dx;
        let exact_phi = v0 * (1.0 - x / gap) + (rho0 / (2.0 * EPSILON0)) * x * (gap - x);
        let exact_e = v0 / gap - (rho0 / (2.0 * EPSILON0)) * (gap - 2.0 * x);
        assert!((pot[i] - exact_phi).abs() < 1e-9);
        assert!((efield[i] - exact_e).abs() < 1e-5);
    }
}

#[test]
fn particle_motion_prescribed_uniform_field() {
    let n_g = 21;
    let gap = 0.02;
    let dx = gap / ((n_g - 1) as f64);
    let e0 = 1000.0;
    let efield = vec![e0; n_g];
    let dt = 1.0e-10;

    let mut electrons = vec![Particle {
        id: 1,
        x: 0.01,
        vx: 1.0e5,
        vy: 2.0e4,
        vz: -3.0e4,
    }];
    let n_steps = 50;
    for _ in 0..n_steps {
        push_particles(
            &mut electrons,
            &efield,
            1.0 / dx,
            E_MASS,
            -E_CHARGE,
            dt,
            None,
            None,
        );
    }

    let a = -E_CHARGE * e0 / E_MASS;
    let n = n_steps as f64;
    let expected_vx = 1.0e5 + n * a * dt;
    let expected_x = 0.01 + n * 1.0e5 * dt + 0.5 * a * dt * dt * n * (n + 1.0);
    assert!((electrons[0].vx - expected_vx).abs() < 1e-6);
    assert!((electrons[0].x - expected_x).abs() < 1e-13);
    assert_eq!(electrons[0].vy, 2.0e4);
    assert_eq!(electrons[0].vz, -3.0e4);
}

#[test]
fn collision_sampling_rate_and_bookkeeping() {
    let cfg = SimulationConfig::reference_argon_ccp();
    let tables = CrossSectionTables::build(cfg.gas_density_m3());
    let mut rng = DeterministicRng::from_seed(42);
    let dt_e = cfg.dt_e();
    let thermal_sigma = cfg.thermal_sigma_ar();
    let mut next_id = 1_000_000_u64;

    let e_test = 10.0;
    let v_test = (2.0 * e_test * EV_TO_J / E_MASS).sqrt();
    let e_idx = CrossSectionTables::energy_to_index(e_test);
    let nu = tables.sigma_tot_e[e_idx] * v_test;
    let expected_p = 1.0 - (-nu * dt_e).exp();

    let n_sample = 50_000;
    let mut electrons: Vec<Particle> = (0..n_sample)
        .map(|k| Particle {
            id: k as u64 + 1,
            x: 0.0125,
            vx: v_test,
            vy: 0.0,
            vz: 0.0,
        })
        .collect();
    let mut ions = Vec::new();
    let mut counts = CollisionCounts::default();

    collide_electrons(
        &mut electrons,
        &mut ions,
        &tables,
        dt_e,
        thermal_sigma,
        500_000,
        &mut next_id,
        &mut counts,
        &mut rng,
    )
    .unwrap();

    let observed_p = (counts.e_ela as f64) / (n_sample as f64);
    let sigma_binom = (expected_p * (1.0 - expected_p) / (n_sample as f64)).sqrt();
    assert!((observed_p - expected_p).abs() < 4.5 * sigma_binom);
    assert_eq!(counts.e_exc, 0);
    assert_eq!(counts.e_ion, 0);

    let e_high = 60.0;
    let v_high = (2.0 * e_high * EV_TO_J / E_MASS).sqrt();
    let mut e_hi: Vec<Particle> = (0..20_000)
        .map(|k| Particle {
            id: k as u64 + 1,
            x: 0.0125,
            vx: v_high,
            vy: 0.0,
            vz: 0.0,
        })
        .collect();
    let mut i_hi = Vec::new();
    let mut c_hi = CollisionCounts::default();
    collide_electrons(
        &mut e_hi,
        &mut i_hi,
        &tables,
        dt_e * 20.0,
        thermal_sigma,
        500_000,
        &mut next_id,
        &mut c_hi,
        &mut rng,
    )
    .unwrap();

    assert!(c_hi.e_exc > 0 && c_hi.e_ion > 0);
    assert_eq!(e_hi.len(), 20_000 + c_hi.e_ion as usize);
    assert_eq!(i_hi.len(), c_hi.e_ion as usize);
    assert!(E_EXC_TH < E_ION_TH);

    let mut ions_test = vec![
        Particle {
            id: 1,
            x: 0.0125,
            vx: 5000.0,
            vy: 100.0,
            vz: -100.0,
        };
        5000
    ];
    let mut c_ion = CollisionCounts::default();
    collide_ions(
        &mut ions_test,
        &tables,
        cfg.dt_i(),
        thermal_sigma,
        &mut c_ion,
        &mut rng,
    );
    assert!(c_ion.i_iso + c_ion.i_back > 0);
    assert!(ions_test
        .iter()
        .all(|p| p.vx.is_finite() && p.vy.is_finite() && p.vz.is_finite()));
}

#[test]
fn ion_impact_recording_and_normalization() {
    let mut cfg = SimulationConfig::reference_argon_ccp();
    cfg.n_init = 20;
    let gap = cfg.gap_m;

    let mut ions = vec![
        Particle {
            id: 1,
            x: -1e-6,
            vx: -(2.0 * 25.4 * EV_TO_J / AR_MASS).sqrt(),
            vy: 0.0,
            vz: 0.0,
        },
        Particle {
            id: 2,
            x: -1e-6,
            vx: -(2.0 * 25.8 * EV_TO_J / AR_MASS).sqrt(),
            vy: 0.0,
            vz: 0.0,
        },
        Particle {
            id: 3,
            x: gap + 1e-6,
            vx: (2.0 * 40.2 * EV_TO_J / AR_MASS).sqrt(),
            vy: 0.0,
            vz: 0.0,
        },
    ];
    let mut fed_pow = vec![0_u64; 200];
    let mut fed_gnd = vec![0_u64; 200];
    let mut ov_pow = 0;
    let mut ov_gnd = 0;
    let mut abs_pow = 0;
    let mut abs_gnd = 0;

    let mut rec = BoundaryRecording {
        accumulating: true,
        fed_pow: &mut fed_pow,
        fed_gnd: &mut fed_gnd,
        fed_overflow_pow: &mut ov_pow,
        fed_overflow_gnd: &mut ov_gnd,
        abs_pow: &mut abs_pow,
        abs_gnd: &mut abs_gnd,
    };
    check_boundaries(&mut ions, gap, AR_MASS, &mut rec);
    assert!(ions.is_empty());
    assert_eq!(abs_pow, 2);
    assert_eq!(abs_gnd, 1);
    assert_eq!(fed_pow[25], 2);
    assert_eq!(fed_gnd[40], 1);
    let sum_pow: f64 = fed_pow.iter().sum::<u64>() as f64 * DE_FED_EV;
    assert_eq!(sum_pow, 2.0);
}

#[test]
fn checkpoint_export_restore_bit_exact_continuation() {
    let mut cfg = SimulationConfig::reference_argon_ccp();
    cfg.n_init = 200;
    cfg.seed = 987654321;

    let mut sim_straight = Simulation::initialize(cfg.clone()).unwrap();
    sim_straight.start_accumulation();
    sim_straight.advance(250).unwrap();
    let diag_straight = sim_straight.get_diagnostics();

    let mut sim_split = Simulation::initialize(cfg).unwrap();
    sim_split.start_accumulation();
    sim_split.advance(120).unwrap();
    let state_orig = sim_split.export_state();
    let ckpt_json = serde_json::to_string(&state_orig).unwrap();
    let ckpt_loaded: rf_plasma_engine::state::CheckpointState =
        serde_json::from_str(&ckpt_json).unwrap();
    assert_eq!(state_orig.electrons, ckpt_loaded.electrons);
    assert_eq!(state_orig.ions, ckpt_loaded.ions);
    let mut sim_resumed = Simulation::restore_state(ckpt_loaded.clone()).unwrap();
    sim_resumed.advance(130).unwrap();
    let diag_resumed = sim_resumed.get_diagnostics();

    assert_eq!(diag_straight.step_total, diag_resumed.step_total);
    assert_eq!(diag_straight.n_e, diag_resumed.n_e);
    assert_eq!(diag_straight.n_i, diag_resumed.n_i);
    assert_eq!(diag_straight.ne_inst_m3, diag_resumed.ne_inst_m3);
    assert_eq!(diag_straight.pot_inst_v, diag_resumed.pot_inst_v);
    assert_eq!(diag_straight.electron_energy.eepf, diag_resumed.electron_energy.eepf);
    assert_eq!(diag_straight.collisions.total_e_ela, diag_resumed.collisions.total_e_ela);

    // Reject legacy v1 schema cleanly
    let mut v1_state = ckpt_loaded;
    v1_state.schema_version = "rf-plasma-lab.checkpoint.v1".to_string();
    assert!(Simulation::restore_state(v1_state).is_err());
}

#[test]
fn invalid_inputs_and_resource_limit_guardrails() {
    let mut bad = SimulationConfig::reference_argon_ccp();
    bad.pressure_pa = -5.0;
    assert!(Simulation::initialize(bad).is_err());

    let mut bad_sub = SimulationConfig::reference_argon_ccp();
    bad_sub.n_sub = 30;
    assert!(Simulation::initialize(bad_sub).is_err());

    let mut tight = SimulationConfig::reference_argon_ccp();
    tight.voltage_v = 800.0;
    tight.pressure_pa = 50.0;
    tight.n_init = 500;
    tight.max_particles = 550;
    let mut sim = Simulation::initialize(tight).unwrap();
    let out = sim.advance(4000).unwrap();
    assert!(matches!(out.status, SimulationStatus::HaltedResourceLimit { .. }));
    let out2 = sim.advance(100).unwrap();
    assert_eq!(out2.steps_executed, 0);
}

#[test]
fn brinkmann_edges_synthetic_step_profile() {
    let n_g = 400;
    let gap = 0.025;
    let dx = gap / ((n_g - 1) as f64);
    let s0 = 0.004; // 4.0 mm

    let mut ni = vec![1.0; n_g];
    let mut ne = vec![0.0; n_g];
    for i in 0..n_g {
        let x = (i as f64) * dx;
        if x >= s0 && x <= gap - s0 {
            ne[i] = 1.0;
        }
    }

    let (sp, sg) = brinkmann_edges(&ne, &ni, dx);
    let sp = sp.expect("powered edge");
    let sg = sg.expect("grounded edge");
    assert!((sp - s0).abs() <= dx, "sp={sp} vs s0={s0}");
    assert!((sg - s0).abs() <= dx, "sg={sg} vs s0={s0}");

    let ne_empty = vec![0.0; n_g];
    assert_eq!(brinkmann_edges(&ne_empty, &ni, dx), (None, None));
    ni.fill(1.0);
    assert_eq!(brinkmann_edges(&ne_empty, &ni, dx), (None, None));
}

#[test]
fn particle_ids_unique_and_frame_layout() {
    let mut cfg = SimulationConfig::reference_argon_ccp();
    cfg.n_init = 300;
    let mut sim = Simulation::initialize(cfg.clone()).unwrap();
    sim.advance(3000).unwrap();

    let state = sim.export_state();
    let mut ids = HashSet::new();
    for p in &state.electrons {
        assert!(ids.insert(p.id), "duplicate electron id {}", p.id);
    }
    for p in &state.ions {
        assert!(ids.insert(p.id), "duplicate ion id {}", p.id);
    }

    let f = sim.frame_data(200);
    let k_e = f[8] as usize;
    let k_i = f[9] as usize;
    let n_g = f[10] as usize;
    assert_eq!(n_g, cfg.n_grid);
    assert!(k_e <= 200);
    assert!(k_i <= 200);
    assert_eq!(f.len(), 12 + 4 * (k_e + k_i) + 4 * n_g);

    // Consecutive frames 1 step apart with unsaturated max share >= 90% of electron coordinates
    let f1 = sim.frame_data(10_000);
    let ke1 = f1[8] as usize;
    let lanes1: HashSet<u32> = (0..ke1).map(|i| f1[12 + 4 * i + 3].to_bits()).collect();
    sim.advance(1).unwrap();
    let f2 = sim.frame_data(10_000);
    let ke2 = f2[8] as usize;
    let shared = (0..ke2)
        .filter(|&i| lanes1.contains(&f2[12 + 4 * i + 3].to_bits()))
        .count();
    assert!(
        (shared as f64) / (ke1.max(1) as f64) >= 0.90,
        "shared={shared}, ke1={ke1}"
    );
}

#[test]
fn xt_last_after_one_cycle_matches_analytical_potential_and_mean_ne() {
    let cfg = SimulationConfig::reference_argon_ccp();
    let mut sim = Simulation::initialize(cfg.clone()).unwrap();
    sim.start_accumulation();
    sim.advance(cfg.n_steps_per_cycle as u64).unwrap();

    let xt = sim.xt_data(false);
    let n_ph = xt[0] as usize;
    let n_g = xt[1] as usize;
    assert_eq!(n_ph, XT_PHASE_BINS);
    assert_eq!(n_g, cfg.n_grid);
    assert!((xt[2] - 1.0).abs() < 1e-6);

    let cells = n_ph * n_g;
    let ne_xt = &xt[3..(3 + cells)];
    let pot_xt = &xt[(3 + cells)..(3 + 2 * cells)];

    // Check node 0 potential in each phase bin against analytical mean of V0 * cos(2*pi*t/N_T)
    let n_t = cfg.n_steps_per_cycle as usize;
    let mut bin_sum = vec![0.0_f64; n_ph];
    let mut bin_cnt = vec![0_usize; n_ph];
    for t in 0..n_t {
        let b = (t * n_ph) / n_t;
        let phi = cfg.voltage_v * (TWO_PI * (t as f64) / (n_t as f64)).cos();
        bin_sum[b] += phi;
        bin_cnt[b] += 1;
    }
    for b in 0..n_ph {
        let expected = (bin_sum[b] / (bin_cnt[b] as f64)) as f32;
        let actual = pot_xt[b * n_g];
        assert!(
            (actual - expected).abs() <= 1e-5 * cfg.voltage_v as f32,
            "bin {b}: actual {actual} vs expected {expected}"
        );
    }

    // Check phase-averaged ne_xt matches ne_avg_m3
    let diag = sim.get_diagnostics();
    let ne_avg = diag.ne_avg_m3.unwrap();
    for x in 0..n_g {
        let mean_xt: f64 = (0..n_ph).map(|b| ne_xt[b * n_g + x] as f64).sum::<f64>() / (n_ph as f64);
        let denom = ne_avg[x].abs().max(1.0);
        assert!(
            (mean_xt - ne_avg[x]).abs() / denom < 1e-5,
            "x={x}: mean_xt={mean_xt} vs ne_avg={}",
            ne_avg[x]
        );
    }
}

#[test]
fn phase_hist_counts_sum_to_population() {
    let cfg = SimulationConfig::reference_argon_ccp();
    let mut sim = Simulation::initialize(cfg).unwrap();
    sim.advance(2000).unwrap();
    let diag = sim.get_diagnostics();

    let he = sim.phase_hist(true, 160, 96);
    assert_eq!(he.len(), 4 + 160 * 96);
    let sum_e: f64 = he[4..].iter().map(|&v| v as f64).sum();
    assert_eq!(sum_e.round() as usize, diag.n_e);

    let hi = sim.phase_hist(false, 160, 96);
    assert_eq!(hi.len(), 4 + 160 * 96);
    let sum_i: f64 = hi[4..].iter().map(|&v| v as f64).sum();
    assert_eq!(sum_i.round() as usize, diag.n_i);
}
