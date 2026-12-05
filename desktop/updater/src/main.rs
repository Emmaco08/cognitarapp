#![cfg_attr(windows, windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let code = cognitara_updater::run_from_args(&args);
    std::process::exit(code);
}
