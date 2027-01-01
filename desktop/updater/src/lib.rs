use flate2::read::DeflateDecoder;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const UPDATER_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const STUDIO_EXE_NAME: &str = "CogniTara Studio.exe";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CliCommand {
    Version,
    Elevate { job_path: PathBuf },
    Apply { job_path: PathBuf },
    RelaunchWhenDone { job_path: PathBuf },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterJob {
    #[serde(default = "default_mode")]
    pub mode: String,
    pub parent_pid: u32,
    pub install_dir: String,
    #[serde(default)]
    pub app_exe: String,
    #[serde(default)]
    pub target_version: String,
    #[serde(default)]
    pub zip_path: String,
    #[serde(default)]
    pub manifest_path: String,
    #[serde(default)]
    pub pre_staged_dir: String,
    #[serde(default)]
    pub setup_exe_path: String,
    #[serde(default)]
    pub per_machine: bool,
    pub ready_file_path: String,
    #[serde(default)]
    pub result_file_path: String,
    #[serde(default)]
    pub elevate_result_path: String,
    #[serde(default)]
    pub log_path: String,
    #[serde(default)]
    pub skip_relaunch: bool,
    #[serde(default)]
    pub relaunch_delegated: bool,
}

fn default_mode() -> String {
    "delta".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestFileEntry {
    pub path: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeltaManifest {
    #[serde(alias = "to_version")]
    pub version: String,
    pub runtime_fingerprint: String,
    #[serde(default)]
    pub managed_dirs: Vec<String>,
    pub files: Vec<ManifestFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterResult {
    pub ok: bool,
    #[serde(default)]
    pub code: i64,
    #[serde(default)]
    pub to_version: String,
    #[serde(default)]
    pub error: String,
    pub finished_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ElevateResult {
    pub ok: bool,
    pub code: i64,
    #[serde(default)]
    pub error: String,
    #[serde(default)]
    pub detail: String,
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn parse_cli_args(args: &[String]) -> Result<CliCommand, String> {
    if args.len() < 2 {
        return Err("Missing command flag (--version | --elevate | --apply | --relaunch-when-done)".into());
    }
    match args[1].as_str() {
        "--version" | "-V" => Ok(CliCommand::Version),
        "--elevate" | "--apply" | "--relaunch-when-done" => {
            if args.len() < 4 || args[2] != "--job" || args[3].trim().is_empty() {
                return Err(format!("Expected `{} --job <path>`", args[1]));
            }
            let job_path = PathBuf::from(&args[3]);
            match args[1].as_str() {
                "--elevate" => Ok(CliCommand::Elevate { job_path }),
                "--apply" => Ok(CliCommand::Apply { job_path }),
                "--relaunch-when-done" => Ok(CliCommand::RelaunchWhenDone { job_path }),
                _ => unreachable!(),
            }
        }
        other => Err(format!("Unsupported updater flag: {other}")),
    }
}

pub fn clean_dir_string(dir: &str) -> String {
    let trimmed = dir.trim().trim_matches('"').trim();
    if trimmed.len() <= 3 && trimmed.ends_with(['\\', '/']) {
        return trimmed.to_string();
    }
    trimmed.trim_end_matches(['\\', '/']).to_string()
}

pub fn is_valid_install_dir(dir: &str) -> bool {
    let clean = clean_dir_string(dir);
    if clean.is_empty() {
        return false;
    }
    let last = clean.rsplit(['\\', '/']).next().unwrap_or("");
    if last.eq_ignore_ascii_case("program") && clean.len() <= 12 {
        return false;
    }
    if clean.len() <= 3 && (clean.ends_with(':') || clean == "/") {
        return false;
    }
    true
}

pub fn sanitize_rel_path(base: &Path, raw_rel: &str) -> Result<PathBuf, String> {
    let trimmed = raw_rel.trim();
    if trimmed.is_empty() {
        return Err("Unsafe empty relative path in update package.".into());
    }
    if trimmed.starts_with('/')
        || trimmed.starts_with('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return Err(format!("Unsafe absolute or prefixed path in update package: {raw_rel}"));
    }
    let normalized = trimmed.replace('\\', "/");
    let mut out = base.to_path_buf();
    let mut depth = 0usize;
    for part in normalized.split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return Err(format!("Unsafe path traversal entry in update package: {raw_rel}"));
        }
        out.push(part);
        depth += 1;
    }
    if depth == 0 {
        return Err(format!("Unsafe degenerate relative path in update package: {raw_rel}"));
    }
    Ok(out)
}

pub fn normalize_rel_key(raw_rel: &str) -> String {
    raw_rel
        .trim()
        .replace('\\', "/")
        .trim_start_matches('/')
        .to_ascii_lowercase()
}

pub fn compute_sha256_hex(path: &Path) -> Result<String, String> {
    let mut file = File::open(path)
        .map_err(|e| format!("Could not open {} for SHA-256 check: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("Error reading {} for SHA-256 check: {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn read_u16_le(data: &[u8], offset: usize) -> Result<u16, String> {
    let slice = data
        .get(offset..offset + 2)
        .ok_or_else(|| "Truncated ZIP header (u16)".to_string())?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(data: &[u8], offset: usize) -> Result<u32, String> {
    let slice = data
        .get(offset..offset + 4)
        .ok_or_else(|| "Truncated ZIP header (u32)".to_string())?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

/// Pure-Rust Central Directory PKZIP extractor (Method 0 Stored + Method 8 Deflate)
/// with strict Zip-Slip traversal protection and zero external shell/PowerShell calls.
pub fn extract_zip_archive(zip_path: &Path, dest_dir: &Path) -> Result<usize, String> {
    let data = fs::read(zip_path)
        .map_err(|e| format!("Could not read update archive {}: {e}", zip_path.display()))?;
    if data.len() < 22 {
        return Err("Update archive is too small to be a valid ZIP file.".into());
    }

    let max_back = data.len().min(65_557);
    let search_start = data.len() - max_back;
    let mut eocd_pos: Option<usize> = None;
    for pos in (search_start..=data.len() - 22).rev() {
        if read_u32_le(&data, pos)? == 0x06054b50 {
            eocd_pos = Some(pos);
            break;
        }
    }
    let eocd = eocd_pos.ok_or_else(|| "Corrupt update ZIP: End-of-Central-Directory missing.".to_string())?;
    let total_entries = read_u16_le(&data, eocd + 10)? as usize;
    let cd_size = read_u32_le(&data, eocd + 12)? as usize;
    let cd_offset = read_u32_le(&data, eocd + 16)? as usize;

    if cd_offset.saturating_add(cd_size) > data.len() {
        return Err("Corrupt update ZIP: Central Directory extends past end of file.".into());
    }

    fs::create_dir_all(dest_dir)
        .map_err(|e| format!("Could not create staging directory {}: {e}", dest_dir.display()))?;

    let mut cursor = cd_offset;
    let mut extracted_files = 0usize;

    for _ in 0..total_entries {
        if read_u32_le(&data, cursor)? != 0x02014b50 {
            return Err("Corrupt update ZIP: invalid Central Directory entry signature.".into());
        }
        let method = read_u16_le(&data, cursor + 10)?;
        let comp_size = read_u32_le(&data, cursor + 20)? as usize;
        let uncomp_size = read_u32_le(&data, cursor + 24)? as usize;
        let name_len = read_u16_le(&data, cursor + 28)? as usize;
        let extra_len = read_u16_le(&data, cursor + 30)? as usize;
        let comment_len = read_u16_le(&data, cursor + 32)? as usize;
        let local_offset = read_u32_le(&data, cursor + 42)? as usize;

        let name_start = cursor + 46;
        let name_end = name_start.saturating_add(name_len);
        let name_bytes = data
            .get(name_start..name_end)
            .ok_or_else(|| "Corrupt update ZIP: truncated entry filename.".to_string())?;
        let raw_name = std::str::from_utf8(name_bytes)
            .map_err(|_| "Update ZIP contains non-UTF8 filename.".to_string())?;

        cursor = name_end
            .saturating_add(extra_len)
            .saturating_add(comment_len);

        if raw_name.ends_with('/') || raw_name.ends_with('\\') {
            let dir_target = sanitize_rel_path(dest_dir, raw_name)?;
            fs::create_dir_all(&dir_target)
                .map_err(|e| format!("Could not create directory {}: {e}", dir_target.display()))?;
            continue;
        }

        let out_path = sanitize_rel_path(dest_dir, raw_name)?;
        if read_u32_le(&data, local_offset)? != 0x04034b50 {
            return Err(format!("Corrupt update ZIP: invalid Local Header for {raw_name}."));
        }
        let local_name_len = read_u16_le(&data, local_offset + 26)? as usize;
        let local_extra_len = read_u16_le(&data, local_offset + 28)? as usize;
        let data_start = local_offset
            .saturating_add(30)
            .saturating_add(local_name_len)
            .saturating_add(local_extra_len);
        let data_end = data_start.saturating_add(comp_size);
        let comp_slice = data
            .get(data_start..data_end)
            .ok_or_else(|| format!("Corrupt update ZIP: truncated payload for {raw_name}."))?;

        let decoded: Vec<u8> = match method {
            0 => comp_slice.to_vec(),
            8 => {
                let mut decoder = DeflateDecoder::new(comp_slice);
                let mut out = Vec::with_capacity(uncomp_size);
                decoder
                    .read_to_end(&mut out)
                    .map_err(|e| format!("Failed decompressing {raw_name}: {e}"))?;
                out
            }
            other => {
                return Err(format!(
                    "Unsupported ZIP compression method {other} for {raw_name}."
                ))
            }
        };

        if decoded.len() != uncomp_size {
            return Err(format!(
                "Decompressed size mismatch for {raw_name} (expected {uncomp_size}, got {}).",
                decoded.len()
            ));
        }

        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Could not create parent folder {}: {e}", parent.display()))?;
        }
        clear_readonly(&out_path);
        fs::write(&out_path, &decoded)
            .map_err(|e| format!("Could not write staged file {}: {e}", out_path.display()))?;
        extracted_files += 1;
    }

    Ok(extracted_files)
}

fn append_log(log_path: &str, msg: &str) {
    if log_path.trim().is_empty() {
        return;
    }
    let p = Path::new(log_path);
    if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(p) {
        let _ = writeln!(f, "[{}] {}", now_epoch_ms(), msg);
    }
}

fn write_atomic_text(path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create directory {}: {e}", parent.display()))?;
    }
    let tmp = path.with_extension(format!("tmp.{}", std::process::id()));
    fs::write(&tmp, content.as_bytes())
        .map_err(|e| format!("Could not write {}: {e}", tmp.display()))?;
    if path.exists() {
        clear_readonly(path);
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path).map_err(|e| format!("Could not finalize {}: {e}", path.display()))
}

fn write_result_file(job: &UpdaterJob, res: &UpdaterResult) {
    if job.result_file_path.trim().is_empty() {
        return;
    }
    if let Ok(json) = serde_json::to_string(res) {
        let _ = write_atomic_text(Path::new(&job.result_file_path), &json);
    }
}

fn clear_readonly(path: &Path) {
    #[cfg(windows)]
    {
        win_ops::clear_readonly_attr(path);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(path) {
            let mut perms = meta.permissions();
            let mode = perms.mode();
            if mode & 0o200 == 0 {
                perms.set_mode(mode | 0o200);
                let _ = fs::set_permissions(path, perms);
            }
        }
    }
}

fn wait_for_pid_exit(pid: u32, timeout_ms: u64) {
    if pid == 0 || pid == std::process::id() {
        return;
    }
    #[cfg(windows)]
    {
        win_ops::wait_for_pid_exit_win(pid, timeout_ms as u32);
    }
    #[cfg(not(windows))]
    {
        let proc_dir = PathBuf::from(format!("/proc/{pid}"));
        if !proc_dir.exists() {
            return;
        }
        let deadline = Instant::now() + Duration::from_millis(timeout_ms);
        while Instant::now() < deadline {
            if !proc_dir.exists() {
                break;
            }
            thread::sleep(Duration::from_millis(80));
        }
    }
}

fn copy_with_retries(src: &Path, dest: &Path, attempts: usize) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create target directory {}: {e}", parent.display()))?;
    }
    let mut last_err = String::new();
    for attempt in 1..=attempts {
        clear_readonly(dest);
        match fs::copy(src, dest) {
            Ok(_) => return Ok(()),
            Err(e) => {
                last_err = format!("{} (attempt {}/{})", e, attempt, attempts);
                if attempt < attempts {
                    thread::sleep(Duration::from_millis(220));
                }
            }
        }
    }
    Err(format!(
        "Could not write updated file {}: {}",
        dest.display(),
        last_err
    ))
}

fn prune_managed_dir_stale_files(
    install_dir: &Path,
    managed_dir_rel: &str,
    keep_keys: &HashSet<String>,
    log_path: &str,
) {
    let Ok(target_dir) = sanitize_rel_path(install_dir, managed_dir_rel) else {
        return;
    };
    if !target_dir.is_dir() {
        return;
    }

    fn walk_and_prune(
        root_install: &Path,
        current: &Path,
        keep_keys: &HashSet<String>,
        log_path: &str,
    ) {
        let Ok(entries) = fs::read_dir(current) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_dir() {
                walk_and_prune(root_install, &path, keep_keys, log_path);
                if let Ok(mut rem) = fs::read_dir(&path) {
                    if rem.next().is_none() {
                        let _ = fs::remove_dir(&path);
                    }
                }
            } else if ft.is_file() {
                if let Ok(rel) = path.strip_prefix(root_install) {
                    let key = normalize_rel_key(&rel.to_string_lossy());
                    if !keep_keys.contains(&key) {
                        clear_readonly(&path);
                        if fs::remove_file(&path).is_ok() {
                            append_log(log_path, &format!("Pruned stale file: {key}"));
                        }
                    }
                }
            }
        }
    }

    walk_and_prune(install_dir, &target_dir, keep_keys, log_path);
}

fn apply_delta_mode(job: &UpdaterJob, clean_install: &str) -> Result<String, String> {
    let install_dir = PathBuf::from(clean_install);
    let studio_exe = install_dir.join(STUDIO_EXE_NAME);
    if !install_dir.is_dir() || !studio_exe.is_file() {
        return Err(format!(
            "Target installation folder is invalid or missing {STUDIO_EXE_NAME}: {}",
            install_dir.display()
        ));
    }

    let manifest_raw = fs::read_to_string(&job.manifest_path).map_err(|e| {
        format!(
            "Could not read delta manifest {}: {e}",
            job.manifest_path
        )
    })?;
    let manifest_clean = manifest_raw.trim_start_matches('\u{feff}');
    let manifest: DeltaManifest = serde_json::from_str(manifest_clean)
        .map_err(|e| format!("Invalid delta manifest JSON: {e}"))?;

    if manifest.version.trim().is_empty() || manifest.files.is_empty() {
        return Err("Delta manifest has no version or file entries.".into());
    }

    let work_base = Path::new(&job.result_file_path)
        .parent()
        .or_else(|| Path::new(&job.manifest_path).parent())
        .map(|p| p.to_path_buf())
        .unwrap_or_else(std::env::temp_dir);

    let (stage_dir, created_stage) = if !job.pre_staged_dir.trim().is_empty()
        && Path::new(&job.pre_staged_dir).is_dir()
    {
        (PathBuf::from(&job.pre_staged_dir), false)
    } else {
        if job.zip_path.trim().is_empty() {
            return Err("No staged update directory or delta ZIP path provided.".into());
        }
        let fresh_stage = work_base.join(format!("ct-stage-{}", std::process::id()));
        let _ = fs::remove_dir_all(&fresh_stage);
        append_log(
            &job.log_path,
            &format!("Extracting ZIP {} -> {}", job.zip_path, fresh_stage.display()),
        );
        extract_zip_archive(Path::new(&job.zip_path), &fresh_stage)?;
        (fresh_stage, true)
    };

    // Phase A: Pre-flight verify every staged file (safe path + size + SHA-256) before touching installDir
    let mut verified_plan: Vec<(ManifestFileEntry, PathBuf, PathBuf)> =
        Vec::with_capacity(manifest.files.len());
    for entry in &manifest.files {
        let staged_file = sanitize_rel_path(&stage_dir, &entry.path)?;
        let dest_file = sanitize_rel_path(&install_dir, &entry.path)?;
        let meta = fs::metadata(&staged_file)
            .map_err(|_| format!("Missing staged update file: {}", entry.path))?;
        if meta.len() != entry.size {
            return Err(format!(
                "Size mismatch for staged file {} (expected {}, got {}).",
                entry.path,
                entry.size,
                meta.len()
            ));
        }
        let actual_sha = compute_sha256_hex(&staged_file)?;
        if !actual_sha.eq_ignore_ascii_case(&entry.sha256) {
            return Err(format!(
                "SHA-256 verification failed for staged file {}.",
                entry.path
            ));
        }
        verified_plan.push((entry.clone(), staged_file, dest_file));
    }

    // Phase B: Transactional backup + retryable overwrite + post-copy SHA-256 check
    let backup_dir = work_base.join(format!("ct-backup-{}", std::process::id()));
    let _ = fs::remove_dir_all(&backup_dir);
    fs::create_dir_all(&backup_dir)
        .map_err(|e| format!("Could not create rollback backup folder: {e}"))?;

    let mut backed_up: Vec<(PathBuf, PathBuf)> = Vec::new();
    let mut newly_created: Vec<PathBuf> = Vec::new();
    let mut batch_err: Option<String> = None;

    for (entry, staged_file, dest_file) in &verified_plan {
        if dest_file.is_dir() {
            batch_err = Some(format!(
                "Cannot replace directory with file at {}",
                dest_file.display()
            ));
            break;
        }
        if dest_file.is_file() {
            let backup_file = match sanitize_rel_path(&backup_dir, &entry.path) {
                Ok(p) => p,
                Err(e) => {
                    batch_err = Some(e);
                    break;
                }
            };
            if let Some(parent) = backup_file.parent() {
                if let Err(e) = fs::create_dir_all(parent) {
                    batch_err = Some(format!("Could not prepare backup folder: {e}"));
                    break;
                }
            }
            if let Err(e) = fs::copy(dest_file, &backup_file) {
                batch_err = Some(format!(
                    "Could not back up existing file {}: {e}",
                    entry.path
                ));
                break;
            }
            backed_up.push((backup_file, dest_file.clone()));
        } else {
            newly_created.push(dest_file.clone());
        }

        if let Err(e) = copy_with_retries(staged_file, dest_file, 25) {
            batch_err = Some(e);
            break;
        }

        match compute_sha256_hex(dest_file) {
            Ok(post_sha) if post_sha.eq_ignore_ascii_case(&entry.sha256) => {}
            Ok(_) => {
                batch_err = Some(format!(
                    "Post-copy integrity check failed for {}.",
                    entry.path
                ));
                break;
            }
            Err(e) => {
                batch_err = Some(e);
                break;
            }
        }
    }

    if let Some(err_msg) = batch_err {
        append_log(
            &job.log_path,
            &format!("Update error detected ({err_msg}); rolling back transaction..."),
        );
        for created in newly_created.iter().rev() {
            clear_readonly(created);
            let _ = fs::remove_file(created);
        }
        for (backup_file, dest_file) in backed_up.iter().rev() {
            clear_readonly(dest_file);
            let _ = copy_with_retries(backup_file, dest_file, 10);
        }
        let _ = fs::remove_dir_all(&backup_dir);
        if created_stage {
            let _ = fs::remove_dir_all(&stage_dir);
        }
        return Err(err_msg);
    }

    // Phase C: Prune stale files in managed_dirs
    let keep_keys: HashSet<String> = manifest
        .files
        .iter()
        .map(|f| normalize_rel_key(&f.path))
        .collect();
    for mdir in &manifest.managed_dirs {
        prune_managed_dir_stale_files(&install_dir, mdir, &keep_keys, &job.log_path);
    }

    // Phase D: Registry DisplayVersion sync & legacy C:\Program cleanup on Windows
    #[cfg(windows)]
    {
        win_ops::sync_uninstall_display_version(&manifest.version);
        win_ops::cleanup_legacy_c_program_artifact();
    }

    let _ = fs::remove_dir_all(&backup_dir);
    if created_stage || !job.pre_staged_dir.trim().is_empty() {
        let _ = fs::remove_dir_all(&stage_dir);
    }

    Ok(manifest.version)
}

fn apply_full_mode(job: &UpdaterJob, clean_install: &str) -> Result<String, String> {
    let setup_path = Path::new(&job.setup_exe_path);
    if job.setup_exe_path.trim().is_empty() || !setup_path.is_file() {
        return Err(format!(
            "Missing full update installer executable: {}",
            job.setup_exe_path
        ));
    }

    let scope_flag = if job.per_machine {
        "/allusers"
    } else {
        "/currentuser"
    };

    append_log(
        &job.log_path,
        &format!(
            "Running full silent NSIS update: {} /S {} /D={}",
            setup_path.display(),
            scope_flag,
            clean_install
        ),
    );

    #[cfg(windows)]
    let status = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let raw = format!("--updated /S {scope_flag} /D={clean_install}");
        Command::new(setup_path)
            .raw_arg(raw)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed to start full update installer: {e}"))?
    };

    #[cfg(not(windows))]
    let status = Command::new(setup_path)
        .args([
            "--updated",
            "/S",
            scope_flag,
            &format!("/D={clean_install}"),
        ])
        .status()
        .map_err(|e| format!("Failed to start full update installer: {e}"))?;

    if !status.success() {
        let code = status.code().unwrap_or(-1);
        return Err(format!(
            "Full update installer exited with non-zero code {code}."
        ));
    }

    #[cfg(windows)]
    win_ops::cleanup_legacy_c_program_artifact();

    Ok(job.target_version.clone())
}

fn spawn_app_detached(app_exe: &Path, install_dir: &Path, pass_updated_flag: bool) {
    if !app_exe.is_file() {
        return;
    }
    #[cfg(windows)]
    {
        if win_ops::is_current_process_elevated() {
            if win_ops::relaunch_via_explorer(app_exe) {
                return;
            }
        }
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x00000008;
        let mut cmd = Command::new(app_exe);
        if pass_updated_flag {
            cmd.arg("--updated");
        }
        if install_dir.is_dir() {
            cmd.current_dir(install_dir);
        }
        let _ = cmd.creation_flags(DETACHED_PROCESS).spawn();
    }
    #[cfg(not(windows))]
    {
        let mut cmd = Command::new(app_exe);
        if pass_updated_flag {
            cmd.arg("--updated");
        }
        if install_dir.is_dir() {
            cmd.current_dir(install_dir);
        }
        let _ = cmd.spawn();
    }
}

pub fn apply_job(job: &UpdaterJob) -> UpdaterResult {
    append_log(
        &job.log_path,
        &format!(
            "cognitara-updater {} starting --apply (mode={}, parentPid={})",
            UPDATER_VERSION, job.mode, job.parent_pid
        ),
    );

    // 1. Signal READY immediately so Electron knows the native helper is alive before quitting
    if !job.ready_file_path.trim().is_empty() {
        let ready_text = format!("READY:{}", std::process::id());
        if let Err(e) = write_atomic_text(Path::new(&job.ready_file_path), &ready_text) {
            let res = UpdaterResult {
                ok: false,
                code: -2,
                to_version: job.target_version.clone(),
                error: format!("Could not write ready signal: {e}"),
                finished_at: now_epoch_ms(),
            };
            write_result_file(job, &res);
            return res;
        }
    }

    // 2. Validate install_dir BEFORE waiting or killing processes
    let clean_install = clean_dir_string(&job.install_dir);
    if !is_valid_install_dir(&clean_install) {
        let res = UpdaterResult {
            ok: false,
            code: -3,
            to_version: job.target_version.clone(),
            error: format!("Refusing unsafe installation path: {}", job.install_dir),
            finished_at: now_epoch_ms(),
        };
        write_result_file(job, &res);
        if !job.ready_file_path.trim().is_empty() {
            let _ = fs::remove_file(&job.ready_file_path);
        }
        return res;
    }

    // 3. Wait for parent Electron PID to exit cleanly + sweep lingering child processes in install_dir
    wait_for_pid_exit(job.parent_pid, 30_000);
    #[cfg(windows)]
    {
        thread::sleep(Duration::from_millis(350));
        win_ops::terminate_install_dir_processes(Path::new(&clean_install), &job.log_path);
    }

    // 4. Execute requested update mode
    let outcome = match job.mode.as_str() {
        "full" => apply_full_mode(job, &clean_install),
        _ => apply_delta_mode(job, &clean_install),
    };

    let res = match outcome {
        Ok(ver) => {
            append_log(&job.log_path, &format!("Update to v{ver} succeeded."));
            UpdaterResult {
                ok: true,
                code: 0,
                to_version: ver,
                error: String::new(),
                finished_at: now_epoch_ms(),
            }
        }
        Err(err_msg) => {
            append_log(&job.log_path, &format!("Update failed: {err_msg}"));
            UpdaterResult {
                ok: false,
                code: 1,
                to_version: job.target_version.clone(),
                error: err_msg,
                finished_at: now_epoch_ms(),
            }
        }
    };

    write_result_file(job, &res);
    if !job.ready_file_path.trim().is_empty() {
        let _ = fs::remove_file(&job.ready_file_path);
    }

    // 5. Relaunch Studio when not delegated to the user-session watcher (or if watcher spawn failed)
    let no_watcher_marker = format!("{}.no-watcher", job.result_file_path);
    let watcher_failed = !job.result_file_path.trim().is_empty() && Path::new(&no_watcher_marker).exists();
    if watcher_failed {
        let _ = fs::remove_file(&no_watcher_marker);
    }
    if !job.skip_relaunch && (!job.relaunch_delegated || watcher_failed) && !job.app_exe.trim().is_empty() {
        spawn_app_detached(
            Path::new(&job.app_exe),
            Path::new(&clean_install),
            res.ok,
        );
    }

    res
}

fn load_job(job_path: &Path) -> Result<UpdaterJob, String> {
    let raw = fs::read_to_string(job_path)
        .map_err(|e| format!("Could not read job file {}: {e}", job_path.display()))?;
    let clean = raw.trim_start_matches('\u{feff}');
    serde_json::from_str(clean)
        .map_err(|e| format!("Invalid updater job JSON {}: {e}", job_path.display()))
}

fn run_elevate(job_path: &Path) -> i32 {
    let job = match load_job(job_path) {
        Ok(j) => j,
        Err(e) => {
            let _ = writeln!(std::io::stderr(), "{e}");
            return 4;
        }
    };

    #[cfg(windows)]
    let elev = win_ops::elevate_self_for_job(job_path);

    #[cfg(not(windows))]
    let elev = {
        match std::env::current_exe().and_then(|exe| {
            Command::new(exe)
                .arg("--apply")
                .arg("--job")
                .arg(job_path)
                .spawn()
        }) {
            Ok(_) => ElevateResult {
                ok: true,
                code: 0,
                error: String::new(),
                detail: String::new(),
            },
            Err(e) => ElevateResult {
                ok: false,
                code: 3,
                error: "ELEVATE_FAILED".into(),
                detail: e.to_string(),
            },
        }
    };

    if !job.elevate_result_path.trim().is_empty() {
        if let Ok(json) = serde_json::to_string(&elev) {
            let _ = write_atomic_text(Path::new(&job.elevate_result_path), &json);
        }
    }
    if let Ok(json) = serde_json::to_string(&elev) {
        let _ = writeln!(std::io::stdout(), "{json}");
    }

    if elev.ok {
        0
    } else if elev.code == 1223 {
        2
    } else {
        3
    }
}

fn run_relaunch_watcher(job_path: &Path) -> i32 {
    let Ok(job) = load_job(job_path) else {
        return 4;
    };
    wait_for_pid_exit(job.parent_pid, 45_000);

    let result_file = PathBuf::from(&job.result_file_path);
    let deadline = Instant::now() + Duration::from_secs(180);
    let mut final_res: Option<UpdaterResult> = None;

    while Instant::now() < deadline {
        if result_file.is_file() {
            if let Ok(raw) = fs::read_to_string(&result_file) {
                if let Ok(parsed) = serde_json::from_str::<UpdaterResult>(raw.trim_start_matches('\u{feff}')) {
                    final_res = Some(parsed);
                    break;
                }
            }
        }
        thread::sleep(Duration::from_millis(200));
    }

    if !job.skip_relaunch && !job.app_exe.trim().is_empty() {
        let pass_updated = final_res.as_ref().map(|r| r.ok).unwrap_or(false);
        let clean_install = clean_dir_string(&job.install_dir);
        spawn_app_detached(
            Path::new(&job.app_exe),
            Path::new(&clean_install),
            pass_updated,
        );
    }

    0
}

pub fn run_from_args(args: &[String]) -> i32 {
    let cmd = match parse_cli_args(args) {
        Ok(c) => c,
        Err(e) => {
            let _ = writeln!(std::io::stderr(), "{e}");
            return 4;
        }
    };

    match cmd {
        CliCommand::Version => {
            let _ = writeln!(std::io::stdout(), "cognitara-updater {UPDATER_VERSION}");
            0
        }
        CliCommand::Elevate { job_path } => run_elevate(&job_path),
        CliCommand::Apply { job_path } => match load_job(&job_path) {
            Ok(job) => {
                let res = apply_job(&job);
                if res.ok {
                    0
                } else {
                    1
                }
            }
            Err(e) => {
                let _ = writeln!(std::io::stderr(), "{e}");
                4
            }
        },
        CliCommand::RelaunchWhenDone { job_path } => run_relaunch_watcher(&job_path),
    }
}

#[cfg(windows)]
mod win_ops {
    use super::{append_log, clean_dir_string, ElevateResult, STUDIO_EXE_NAME};
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use std::process::Command;
    use std::thread;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, HANDLE, INVALID_HANDLE_VALUE,
    };
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileAttributesW, SetFileAttributesW, FILE_ATTRIBUTE_READONLY, INVALID_FILE_ATTRIBUTES,
        SYNCHRONIZE,
    };
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW,
        TerminateProcess, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_TERMINATE,
    };
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;
    use winreg::enums::{
        HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE, KEY_WOW64_64KEY,
    };
    use winreg::RegKey;

    const ERROR_CANCELLED: u32 = 1223;

    fn wide(s: &OsStr) -> Vec<u16> {
        s.encode_wide().chain(std::iter::once(0)).collect()
    }

    pub fn elevate_self_for_job(job_path: &Path) -> ElevateResult {
        let exe = match std::env::current_exe() {
            Ok(p) => p,
            Err(e) => {
                return ElevateResult {
                    ok: false,
                    code: -1,
                    error: "EXE_PATH_ERROR".into(),
                    detail: format!("Could not resolve updater executable path: {e}"),
                }
            }
        };
        let params = format!("--apply --job \"{}\"", job_path.display());
        let verb_w = wide(OsStr::new("runas"));
        let file_w = wide(exe.as_os_str());
        let params_w = wide(OsStr::new(&params));
        let dir_w = exe.parent().map(|d| wide(d.as_os_str()));

        let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
        info.lpVerb = verb_w.as_ptr();
        info.lpFile = file_w.as_ptr();
        info.lpParameters = params_w.as_ptr();
        info.lpDirectory = dir_w
            .as_ref()
            .map(|d| d.as_ptr())
            .unwrap_or(std::ptr::null());
        info.nShow = SW_HIDE;

        let ok = unsafe { ShellExecuteExW(&mut info) };
        if ok == 0 {
            let err = unsafe { GetLastError() };
            let code = if err == 0 { 2 } else { err };
            if code == ERROR_CANCELLED {
                return ElevateResult {
                    ok: false,
                    code: ERROR_CANCELLED as i64,
                    error: "UAC_CANCELED".into(),
                    detail: "Administrator approval was canceled on the Windows prompt.".into(),
                };
            }
            return ElevateResult {
                ok: false,
                code: code as i64,
                error: "ELEVATE_FAILED".into(),
                detail: format!("Windows could not start the elevated updater (Win32 error {code})."),
            };
        }

        if !info.hProcess.is_null() {
            unsafe {
                CloseHandle(info.hProcess);
            }
        }

        ElevateResult {
            ok: true,
            code: 0,
            error: String::new(),
            detail: String::new(),
        }
    }

    pub fn wait_for_pid_exit_win(pid: u32, timeout_ms: u32) {
        unsafe {
            let handle: HANDLE = OpenProcess(SYNCHRONIZE, 0, pid);
            if !handle.is_null() {
                let _ = WaitForSingleObject(handle, timeout_ms);
                CloseHandle(handle);
            }
        }
    }

    pub fn clear_readonly_attr(path: &Path) {
        let w = wide(path.as_os_str());
        unsafe {
            let attrs = GetFileAttributesW(w.as_ptr());
            if attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_READONLY) != 0 {
                let _ = SetFileAttributesW(w.as_ptr(), attrs & !FILE_ATTRIBUTE_READONLY);
            }
        }
    }

    pub fn terminate_install_dir_processes(install_dir: &Path, log_path: &str) {
        let mut prefix = clean_dir_string(&install_dir.to_string_lossy())
            .replace('/', "\\")
            .to_lowercase();
        if !prefix.ends_with('\\') {
            prefix.push('\\');
        }
        let self_pid = std::process::id();
        let self_exe = std::env::current_exe()
            .ok()
            .map(|p| p.to_string_lossy().replace('/', "\\").to_lowercase())
            .unwrap_or_default();

        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE || snap.is_null() {
                return;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

            if Process32FirstW(snap, &mut entry) != 0 {
                loop {
                    let pid = entry.th32ProcessID;
                    if pid != 0 && pid != 4 && pid != self_pid {
                        let h = OpenProcess(
                            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE,
                            0,
                            pid,
                        );
                        if !h.is_null() {
                            let mut buf = [0u16; 1024];
                            let mut len = buf.len() as u32;
                            if QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0 {
                                let img = String::from_utf16_lossy(&buf[..len as usize])
                                    .replace('/', "\\")
                                    .to_lowercase();
                                if img.starts_with(&prefix) && img != self_exe {
                                    append_log(
                                        log_path,
                                        &format!("Terminating lingering process PID {pid} ({img})"),
                                    );
                                    let _ = TerminateProcess(h, 0);
                                    let _ = WaitForSingleObject(h, 3000);
                                }
                            }
                            CloseHandle(h);
                        }
                    }
                    if Process32NextW(snap, &mut entry) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snap);
        }
    }

    pub fn is_current_process_elevated() -> bool {
        unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0
                || token.is_null()
            {
                return false;
            }
            let mut elevation: TOKEN_ELEVATION = std::mem::zeroed();
            let mut ret_len = 0u32;
            let ok = GetTokenInformation(
                token,
                TokenElevation,
                &mut elevation as *mut _ as *mut _,
                std::mem::size_of::<TOKEN_ELEVATION>() as u32,
                &mut ret_len,
            );
            CloseHandle(token);
            ok != 0 && elevation.TokenIsElevated != 0
        }
    }

    fn is_studio_running_in_dir(install_dir: &Path) -> bool {
        let expected = install_dir
            .join(STUDIO_EXE_NAME)
            .to_string_lossy()
            .replace('/', "\\")
            .to_lowercase();
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE || snap.is_null() {
                return false;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut found = false;
            if Process32FirstW(snap, &mut entry) != 0 {
                loop {
                    let pid = entry.th32ProcessID;
                    if pid != 0 && pid != 4 {
                        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                        if !h.is_null() {
                            let mut buf = [0u16; 1024];
                            let mut len = buf.len() as u32;
                            if QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0 {
                                let img = String::from_utf16_lossy(&buf[..len as usize])
                                    .replace('/', "\\")
                                    .to_lowercase();
                                if img == expected {
                                    found = true;
                                }
                            }
                            CloseHandle(h);
                        }
                    }
                    if found || Process32NextW(snap, &mut entry) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snap);
            found
        }
    }

    pub fn relaunch_via_explorer(app_exe: &Path) -> bool {
        let Some(install_dir) = app_exe.parent() else {
            return false;
        };
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if Command::new("explorer.exe")
            .arg(app_exe)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .is_err()
        {
            return false;
        }
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline {
            thread::sleep(Duration::from_millis(250));
            if is_studio_running_in_dir(install_dir) {
                return true;
            }
        }
        false
    }

    pub fn sync_uninstall_display_version(to_version: &str) {
        const UNINSTALL: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
        for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let root = RegKey::predef(hive);
            let Ok(un) = root.open_subkey_with_flags(UNINSTALL, KEY_READ | KEY_WOW64_64KEY) else {
                continue;
            };
            for name in un.enum_keys().flatten() {
                let Ok(ro_key) = un.open_subkey_with_flags(&name, KEY_READ | KEY_WOW64_64KEY)
                else {
                    continue;
                };
                let display: String = ro_key.get_value("DisplayName").unwrap_or_default();
                if display.starts_with("CogniTara Studio") && !display.contains("Setup") {
                    if let Ok(rw_key) =
                        un.open_subkey_with_flags(&name, KEY_SET_VALUE | KEY_WOW64_64KEY)
                    {
                        let _ = rw_key.set_value("DisplayVersion", &to_version);
                    }
                }
            }
        }
    }

    pub fn cleanup_legacy_c_program_artifact() {
        let stray = Path::new(r"C:\Program");
        let Ok(meta) = std::fs::metadata(stray) else {
            return;
        };
        if meta.is_file() && meta.len() < 1_048_576 {
            clear_readonly_attr(stray);
            let _ = std::fs::remove_file(stray);
            return;
        }
        if meta.is_dir()
            && (stray.join(r"resources\runtime-fingerprint.json").is_file()
                || stray.join(r"resources\engine\cognitara_app.zip").is_file())
        {
            for f in [
                r"resources\app.asar",
                r"resources\runtime-fingerprint.json",
                r"resources\engine\cognitara_app.zip",
            ] {
                let fp = stray.join(f);
                clear_readonly_attr(&fp);
                let _ = std::fs::remove_file(&fp);
            }
            let _ = std::fs::remove_dir_all(stray.join(r"resources\engine\_internal\templates"));
            let _ = std::fs::remove_dir_all(stray.join(r"resources\engine\_internal\static"));
            for d in [
                r"resources\engine\_internal",
                r"resources\engine",
                r"resources",
                "",
            ] {
                let dp = if d.is_empty() {
                    stray.to_path_buf()
                } else {
                    stray.join(d)
                };
                if let Ok(mut rd) = std::fs::read_dir(&dp) {
                    if rd.next().is_none() {
                        let _ = std::fs::remove_dir(&dp);
                    }
                }
            }
        }
    }
}
