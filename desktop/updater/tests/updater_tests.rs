use cognitara_updater::{
    apply_job, compute_sha256_hex, extract_zip_archive, is_valid_install_dir, parse_cli_args,
    run_from_args, CliCommand, DeltaManifest, ManifestFileEntry, UpdaterJob, UpdaterResult,
};
use flate2::write::DeflateEncoder;
use flate2::Compression;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

static TEST_COUNTER: AtomicUsize = AtomicUsize::new(1);

fn make_temp_dir(label: &str) -> PathBuf {
    let id = TEST_COUNTER.fetch_add(1, Ordering::SeqCst);
    let dir = std::env::temp_dir().join(format!(
        "ct-rust-updater-test-{}-{}-{}",
        label,
        std::process::id(),
        id
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

fn sha256_bytes(data: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(data);
    format!("{:x}", h.finalize())
}

/// Build a valid standard PKZIP archive in-memory supporting method 0 (stored) and method 8 (deflate)
/// so we can test both clean extraction and malicious Zip-Slip entries (`../`).
fn build_test_zip(entries: &[(&str, &[u8], u16)]) -> Vec<u8> {
    let mut buf: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();

    for &(name, raw, method) in entries {
        let local_offset = buf.len() as u32;
        let compressed: Vec<u8> = if method == 8 {
            let mut enc = DeflateEncoder::new(Vec::new(), Compression::default());
            enc.write_all(raw).unwrap();
            enc.finish().unwrap()
        } else {
            raw.to_vec()
        };
        let name_bytes = name.as_bytes();
        let crc: u32 = 0; // minimal CRC placeholder; SHA-256 is our cryptographic verifier

        // Local file header (0x04034b50)
        buf.extend_from_slice(&0x04034b50u32.to_le_bytes());
        buf.extend_from_slice(&20u16.to_le_bytes()); // version needed
        buf.extend_from_slice(&0u16.to_le_bytes()); // flags
        buf.extend_from_slice(&method.to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes()); // mod time
        buf.extend_from_slice(&0u16.to_le_bytes()); // mod date
        buf.extend_from_slice(&crc.to_le_bytes());
        buf.extend_from_slice(&(compressed.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(raw.len() as u32).to_le_bytes());
        buf.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes()); // extra len
        buf.extend_from_slice(name_bytes);
        buf.extend_from_slice(&compressed);

        // Central directory header (PK\x01\x02 = 0x02014b50)
        central.extend_from_slice(&0x02014b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes()); // version made by
        central.extend_from_slice(&20u16.to_le_bytes()); // version needed
        central.extend_from_slice(&0u16.to_le_bytes()); // flags
        central.extend_from_slice(&method.to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes()); // mod time
        central.extend_from_slice(&0u16.to_le_bytes()); // mod date
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&(compressed.len() as u32).to_le_bytes());
        central.extend_from_slice(&(raw.len() as u32).to_le_bytes());
        central.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        central.extend_from_slice(&0u16.to_le_bytes()); // extra len
        central.extend_from_slice(&0u16.to_le_bytes()); // comment len
        central.extend_from_slice(&0u16.to_le_bytes()); // disk start
        central.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
        central.extend_from_slice(&0u32.to_le_bytes()); // external attrs
        central.extend_from_slice(&local_offset.to_le_bytes());
        central.extend_from_slice(name_bytes);
    }

    let cd_offset = buf.len() as u32;
    let cd_size = central.len() as u32;
    buf.extend_from_slice(&central);

    // End of central directory (0x06054b50)
    let count = entries.len() as u16;
    buf.extend_from_slice(&0x06054b50u32.to_le_bytes());
    buf.extend_from_slice(&0u16.to_le_bytes()); // disk num
    buf.extend_from_slice(&0u16.to_le_bytes()); // cd start disk
    buf.extend_from_slice(&count.to_le_bytes());
    buf.extend_from_slice(&count.to_le_bytes());
    buf.extend_from_slice(&cd_size.to_le_bytes());
    buf.extend_from_slice(&cd_offset.to_le_bytes());
    buf.extend_from_slice(&0u16.to_le_bytes()); // comment len
    buf
}

fn write_file(base: &Path, rel: &str, bytes: &[u8]) {
    let full = base.join(rel);
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(full, bytes).unwrap();
}

#[test]
fn parses_all_supported_cli_modes_and_rejects_unknown_flags() {
    let v = parse_cli_args(&["cognitara-updater".into(), "--version".into()]).unwrap();
    assert_eq!(v, CliCommand::Version);

    let el = parse_cli_args(&[
        "cognitara-updater".into(),
        "--elevate".into(),
        "--job".into(),
        "/tmp/job.json".into(),
    ])
    .unwrap();
    assert_eq!(
        el,
        CliCommand::Elevate {
            job_path: PathBuf::from("/tmp/job.json")
        }
    );

    let ap = parse_cli_args(&[
        "cognitara-updater".into(),
        "--apply".into(),
        "--job".into(),
        "/tmp/job.json".into(),
    ])
    .unwrap();
    assert_eq!(
        ap,
        CliCommand::Apply {
            job_path: PathBuf::from("/tmp/job.json")
        }
    );

    let rw = parse_cli_args(&[
        "cognitara-updater".into(),
        "--relaunch-when-done".into(),
        "--job".into(),
        "/tmp/job.json".into(),
    ])
    .unwrap();
    assert_eq!(
        rw,
        CliCommand::RelaunchWhenDone {
            job_path: PathBuf::from("/tmp/job.json")
        }
    );

    assert!(parse_cli_args(&["cognitara-updater".into(), "--unknown".into()]).is_err());
    assert!(parse_cli_args(&["cognitara-updater".into(), "--apply".into()]).is_err());
}

#[test]
fn validates_install_dir_and_blocks_truncated_c_program_path() {
    assert!(!is_valid_install_dir(""));
    assert!(!is_valid_install_dir("   "));
    assert!(!is_valid_install_dir(r"C:\Program"));
    assert!(!is_valid_install_dir(r#" "C:\Program\" "#));
    assert!(is_valid_install_dir(r"C:\Program Files\CogniTara Studio"));
    assert!(is_valid_install_dir("/tmp/ct-install-dir"));
}

#[test]
fn extracts_deflated_and_stored_zip_entries_and_blocks_zip_slip() {
    let root = make_temp_dir("zip");
    let zip_path = root.join("patch.zip");
    let out_dir = root.join("stage");

    let asar_bytes = b"ASAR_V220_BINARY_PAYLOAD_".repeat(120);
    let fp_bytes = br#"{"runtime_fingerprint":"abc123"}"#.to_vec();
    let zip_data = build_test_zip(&[
        ("resources/app.asar", &asar_bytes, 8),
        ("resources/runtime-fingerprint.json", &fp_bytes, 0),
    ]);
    fs::write(&zip_path, &zip_data).unwrap();

    let count = extract_zip_archive(&zip_path, &out_dir).expect("extract valid zip");
    assert_eq!(count, 2);
    assert_eq!(
        fs::read(out_dir.join("resources/app.asar")).unwrap(),
        asar_bytes
    );
    assert_eq!(
        fs::read(out_dir.join("resources/runtime-fingerprint.json")).unwrap(),
        fp_bytes
    );
    assert_eq!(
        compute_sha256_hex(&out_dir.join("resources/app.asar")).unwrap(),
        sha256_bytes(&asar_bytes)
    );

    // Malicious Zip-Slip entry (`../evil.dll`) must fail cleanly and never write outside `evil_out`
    let evil_zip = root.join("evil.zip");
    let evil_out = root.join("evil_stage");
    fs::write(
        &evil_zip,
        build_test_zip(&[("../escaped_outside.txt", b"pwned", 8)]),
    )
    .unwrap();
    let err = extract_zip_archive(&evil_zip, &evil_out).unwrap_err();
    assert!(
        err.to_lowercase().contains("unsafe") || err.to_lowercase().contains("traversal"),
        "unexpected zip-slip error: {err}"
    );
    assert!(!root.join("escaped_outside.txt").exists());

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn applies_delta_patch_from_prestaged_and_zip_prunes_stale_managed_files_and_writes_result() {
    let root = make_temp_dir("delta-ok");
    let install_dir = root.join("install");
    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir).unwrap();

    // Seed v2.19.0 installation
    let app_exe_bytes = b"MZ_FAKE_COGNITARA_STUDIO_EXE";
    let py_dll_bytes = b"PYTHON311_UNCHANGED_BINARY";
    write_file(&install_dir, "CogniTara Studio.exe", app_exe_bytes);
    write_file(&install_dir, "resources/app.asar", b"OLD_ASAR_219");
    write_file(
        &install_dir,
        "resources/runtime-fingerprint.json",
        br#"{"runtime_fingerprint":"same-fp"}"#,
    );
    write_file(
        &install_dir,
        "resources/updater/cognitara-updater.exe",
        b"OLD_UPDATER_219",
    );
    write_file(
        &install_dir,
        "resources/engine/python/python311.dll",
        py_dll_bytes,
    );
    write_file(
        &install_dir,
        "resources/engine/cognitara/web/templates/keep.html",
        b"<h1>Old Keep</h1>",
    );
    write_file(
        &install_dir,
        "resources/engine/cognitara/web/templates/stale_removed.html",
        b"<h1>Should Be Pruned</h1>",
    );

    // Build v2.20.0 patch ZIP (without preStagedDir so native ZIP extraction is also exercised end-to-end!)
    let new_asar = b"NEW_ASAR_220_PAYLOAD_VERIFIED";
    let new_fp = br#"{"runtime_fingerprint":"same-fp","app_version":"2.20.0"}"#;
    let new_updater = b"NEW_UPDATER_220_BINARY";
    let new_keep = b"<h1>Updated Keep 2.20.0</h1>";
    let new_added = b"<h1>Brand New Template 2.20.0</h1>";

    let files_raw: Vec<(&str, &[u8])> = vec![
        ("resources/app.asar", new_asar),
        ("resources/runtime-fingerprint.json", new_fp),
        ("resources/updater/cognitara-updater.exe", new_updater),
        (
            "resources/engine/cognitara/web/templates/keep.html",
            new_keep,
        ),
        (
            "resources/engine/cognitara/web/templates/added.html",
            new_added,
        ),
    ];

    let zip_entries: Vec<(&str, &[u8], u16)> =
        files_raw.iter().map(|&(p, b)| (p, b, 8u16)).collect();
    let zip_path = work_dir.join("CogniTara-Studio-Patch-2.20.0-x64.zip");
    fs::write(&zip_path, build_test_zip(&zip_entries)).unwrap();

    let manifest_json = serde_json::json!({
        "schema_version": 1,
        "version": "2.20.0",
        "runtime_fingerprint": "same-fp",
        "managed_dirs": ["resources/engine/cognitara/web/templates"],
        "files": files_raw
            .iter()
            .map(|&(p, b)| serde_json::json!({
                "path": p,
                "size": b.len() as u64,
                "sha256": sha256_bytes(b),
            }))
            .collect::<Vec<_>>(),
    });
    let manifest_path = work_dir.join("patch-manifest.json");
    fs::write(
        &manifest_path,
        serde_json::to_string_pretty(&manifest_json).unwrap(),
    )
    .unwrap();

    let ready_path = work_dir.join("delta-ready.txt");
    let result_path = work_dir.join("delta-result.json");
    let log_path = work_dir.join("delta_update.log");

    let job = UpdaterJob {
        mode: "delta".into(),
        parent_pid: 999_999_991, // non-existent PID exits wait immediately
        install_dir: install_dir.to_string_lossy().into_owned(),
        app_exe: install_dir
            .join("CogniTara Studio.exe")
            .to_string_lossy()
            .into_owned(),
        target_version: "2.20.0".into(),
        zip_path: zip_path.to_string_lossy().into_owned(),
        manifest_path: manifest_path.to_string_lossy().into_owned(),
        pre_staged_dir: String::new(),
        setup_exe_path: String::new(),
        per_machine: false,
        ready_file_path: ready_path.to_string_lossy().into_owned(),
        result_file_path: result_path.to_string_lossy().into_owned(),
        elevate_result_path: String::new(),
        log_path: log_path.to_string_lossy().into_owned(),
        skip_relaunch: true,
        relaunch_delegated: false,
    };

    let res = apply_job(&job);
    assert!(res.ok, "expected delta apply ok, got error: {}", res.error);
    assert_eq!(res.to_version, "2.20.0");
    assert!(res.finished_at > 1_700_000_000_000);

    // Verify all updated files match new bytes
    assert_eq!(
        fs::read(install_dir.join("resources/app.asar")).unwrap(),
        new_asar
    );
    assert_eq!(
        fs::read(install_dir.join("resources/updater/cognitara-updater.exe")).unwrap(),
        new_updater
    );
    assert_eq!(
        fs::read(install_dir.join("resources/engine/cognitara/web/templates/keep.html")).unwrap(),
        new_keep
    );
    assert_eq!(
        fs::read(install_dir.join("resources/engine/cognitara/web/templates/added.html")).unwrap(),
        new_added
    );

    // Verify stale file in managed_dirs was pruned while unmanaged files remain untouched
    assert!(
        !install_dir
            .join("resources/engine/cognitara/web/templates/stale_removed.html")
            .exists()
    );
    assert_eq!(
        fs::read(install_dir.join("resources/engine/python/python311.dll")).unwrap(),
        py_dll_bytes
    );
    assert_eq!(
        fs::read(install_dir.join("CogniTara Studio.exe")).unwrap(),
        app_exe_bytes
    );

    // Verify delta-result.json written cleanly
    let disk_res: UpdaterResult =
        serde_json::from_str(&fs::read_to_string(&result_path).unwrap()).unwrap();
    assert!(disk_res.ok);
    assert_eq!(disk_res.to_version, "2.20.0");

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn rolls_back_atomically_if_copy_fails_mid_batch_or_hash_mismatches() {
    let root = make_temp_dir("rollback");
    let install_dir = root.join("install");
    let stage_dir = root.join("stage");
    let work_dir = root.join("work");
    fs::create_dir_all(&work_dir).unwrap();

    // Seed original v2.19.0 files
    write_file(&install_dir, "CogniTara Studio.exe", b"MZ_STUDIO_219");
    write_file(&install_dir, "resources/app.asar", b"ORIGINAL_ASAR_219");
    write_file(
        &install_dir,
        "resources/runtime-fingerprint.json",
        b"ORIGINAL_FP_219",
    );

    // Force destination failure on 3rd file by placing a non-empty directory where a file is expected!
    write_file(
        &install_dir,
        "resources/engine/cognitara/conflict_target/nested_blocker.txt",
        b"blocks file overwrite",
    );

    let new_asar = b"NEW_ASAR_220";
    let new_brand_file = b"BRAND_NEW_CREATED_BEFORE_FAILURE";
    let third_file = b"CANNOT_OVERWRITE_DIRECTORY";

    write_file(&stage_dir, "resources/app.asar", new_asar);
    write_file(&stage_dir, "resources/new_created.txt", new_brand_file);
    write_file(
        &stage_dir,
        "resources/engine/cognitara/conflict_target",
        third_file,
    );

    let manifest = DeltaManifest {
        version: "2.20.0".into(),
        runtime_fingerprint: "fp".into(),
        managed_dirs: vec![],
        files: vec![
            ManifestFileEntry {
                path: "resources/app.asar".into(),
                size: new_asar.len() as u64,
                sha256: sha256_bytes(new_asar),
            },
            ManifestFileEntry {
                path: "resources/new_created.txt".into(),
                size: new_brand_file.len() as u64,
                sha256: sha256_bytes(new_brand_file),
            },
            ManifestFileEntry {
                path: "resources/engine/cognitara/conflict_target".into(),
                size: third_file.len() as u64,
                sha256: sha256_bytes(third_file),
            },
        ],
    };
    let manifest_path = work_dir.join("patch-manifest.json");
    fs::write(
        &manifest_path,
        serde_json::to_string_pretty(&manifest).unwrap(),
    )
    .unwrap();

    let result_path = work_dir.join("delta-result.json");
    let job = UpdaterJob {
        mode: "delta".into(),
        parent_pid: 999_999_992,
        install_dir: install_dir.to_string_lossy().into_owned(),
        app_exe: install_dir
            .join("CogniTara Studio.exe")
            .to_string_lossy()
            .into_owned(),
        target_version: "2.20.0".into(),
        zip_path: String::new(),
        manifest_path: manifest_path.to_string_lossy().into_owned(),
        pre_staged_dir: stage_dir.to_string_lossy().into_owned(),
        setup_exe_path: String::new(),
        per_machine: false,
        ready_file_path: work_dir.join("ready.txt").to_string_lossy().into_owned(),
        result_file_path: result_path.to_string_lossy().into_owned(),
        elevate_result_path: String::new(),
        log_path: work_dir.join("log.txt").to_string_lossy().into_owned(),
        skip_relaunch: true,
        relaunch_delegated: false,
    };

    let res = apply_job(&job);
    assert!(!res.ok, "expected rollback failure");
    assert!(!res.error.is_empty());

    // Original app.asar MUST be restored byte-for-byte, and newly created file MUST be removed!
    assert_eq!(
        fs::read(install_dir.join("resources/app.asar")).unwrap(),
        b"ORIGINAL_ASAR_219"
    );
    assert!(!install_dir.join("resources/new_created.txt").exists());

    let disk_res: UpdaterResult =
        serde_json::from_str(&fs::read_to_string(&result_path).unwrap()).unwrap();
    assert!(!disk_res.ok);

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn refuses_unsafe_install_dir_missing_studio_executable() {
    let root = make_temp_dir("unsafe-dir");
    let empty_install = root.join("not-a-studio-dir");
    fs::create_dir_all(&empty_install).unwrap();

    let result_path = root.join("delta-result.json");
    let job = UpdaterJob {
        mode: "delta".into(),
        parent_pid: 999_999_993,
        install_dir: empty_install.to_string_lossy().into_owned(),
        app_exe: empty_install
            .join("CogniTara Studio.exe")
            .to_string_lossy()
            .into_owned(),
        target_version: "2.20.0".into(),
        zip_path: String::new(),
        manifest_path: root.join("missing.json").to_string_lossy().into_owned(),
        pre_staged_dir: String::new(),
        setup_exe_path: String::new(),
        per_machine: false,
        ready_file_path: root.join("ready.txt").to_string_lossy().into_owned(),
        result_file_path: result_path.to_string_lossy().into_owned(),
        elevate_result_path: String::new(),
        log_path: root.join("log.txt").to_string_lossy().into_owned(),
        skip_relaunch: true,
        relaunch_delegated: false,
    };

    let res = apply_job(&job);
    assert!(!res.ok);
    assert!(res.error.contains("CogniTara Studio.exe"));
    let _ = fs::remove_dir_all(&root);
}

#[cfg(unix)]
#[test]
fn relaunch_when_done_watcher_spawns_app_with_updated_flag_once_result_appears() {
    use std::os::unix::fs::PermissionsExt;
    let root = make_temp_dir("relaunch-watcher");
    let marker_out = root.join("relaunched-args.txt");
    let fake_app = root.join("CogniTara Studio.exe");
    let script = format!(
        "#!/bin/sh\necho \"$@\" > \"{}\"\n",
        marker_out.to_string_lossy()
    );
    fs::write(&fake_app, script).unwrap();
    let mut perms = fs::metadata(&fake_app).unwrap().permissions();
    perms.set_mode(0o755);
    fs::set_permissions(&fake_app, perms).unwrap();

    let result_path = root.join("delta-result.json");
    let job_path = root.join("job.json");
    let job = UpdaterJob {
        mode: "delta".into(),
        parent_pid: 999_999_994,
        install_dir: root.to_string_lossy().into_owned(),
        app_exe: fake_app.to_string_lossy().into_owned(),
        target_version: "2.20.0".into(),
        zip_path: String::new(),
        manifest_path: String::new(),
        pre_staged_dir: String::new(),
        setup_exe_path: String::new(),
        per_machine: false,
        ready_file_path: root.join("ready.txt").to_string_lossy().into_owned(),
        result_file_path: result_path.to_string_lossy().into_owned(),
        elevate_result_path: String::new(),
        log_path: root.join("log.txt").to_string_lossy().into_owned(),
        skip_relaunch: false,
        relaunch_delegated: true,
    };
    fs::write(&job_path, serde_json::to_string(&job).unwrap()).unwrap();

    // Write result after 250ms on a background thread
    let res_clone = result_path.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let done = UpdaterResult {
            ok: true,
            code: 0,
            to_version: "2.20.0".into(),
            error: String::new(),
            finished_at: 1_800_000_000_000,
        };
        fs::write(res_clone, serde_json::to_string(&done).unwrap()).unwrap();
    });

    let exit_code = run_from_args(&[
        "cognitara-updater".into(),
        "--relaunch-when-done".into(),
        "--job".into(),
        job_path.to_string_lossy().into_owned(),
    ]);
    assert_eq!(exit_code, 0);

    // Wait briefly for the spawned fake_app script to write marker_out
    for _ in 0..20 {
        if marker_out.exists() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert_eq!(
        fs::read_to_string(&marker_out).unwrap().trim(),
        "--updated"
    );
    let _ = fs::remove_dir_all(&root);
}
