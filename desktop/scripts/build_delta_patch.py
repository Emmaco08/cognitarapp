#!/usr/bin/env python3
"""
Build a small differential ("delta patch") update bundle for CogniTara Studio.

Instead of forcing existing installations to re-download the entire ~116 MB
Electron + Python native runtime installer on every update, this script packages
ONLY the application layer that actually changes between releases:
  - resources/app.asar
  - resources/runtime-fingerprint.json
  - resources/engine/cognitara_app.zip   (compiled bytecode overlay)
  - resources/engine/_internal/templates/**
  - resources/engine/_internal/static/**

Typical compressed size: ~4 to 7 MB (94%+ smaller than the full Setup .exe).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
import tempfile
import zipfile
from typing import Any

DETERMINISTIC_ZIP_TIME = (2026, 1, 1, 0, 0, 0)
MANAGED_DIRS = [
    "resources/engine/_internal/templates",
    "resources/engine/_internal/static",
]
REQUIRED_FILES = [
    "resources/app.asar",
    "resources/runtime-fingerprint.json",
    "resources/engine/cognitara_app.zip",
]
OPTIONAL_FILES = [
    "resources/updater/cognitara-updater.exe",
]


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 256), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def collect_patch_entries(unpacked_dir: str) -> list[tuple[str, str]]:
    """Return sorted list of (abs_path, rel_posix_path) to include in the delta patch."""
    entries: list[tuple[str, str]] = []

    for rel_posix in REQUIRED_FILES:
        abs_path = os.path.join(unpacked_dir, rel_posix.replace("/", os.sep))
        if not os.path.isfile(abs_path):
            raise FileNotFoundError(f"Missing required delta-patch input file: {abs_path}")
        entries.append((abs_path, rel_posix))

    for rel_posix in OPTIONAL_FILES:
        abs_path = os.path.join(unpacked_dir, rel_posix.replace("/", os.sep))
        if os.path.isfile(abs_path):
            entries.append((abs_path, rel_posix))

    for managed_dir in MANAGED_DIRS:
        abs_dir = os.path.join(unpacked_dir, managed_dir.replace("/", os.sep))
        if not os.path.isdir(abs_dir):
            raise FileNotFoundError(f"Missing required delta-patch directory: {abs_dir}")
        for walk_root, dirnames, filenames in os.walk(abs_dir):
            dirnames.sort()
            for fn in sorted(filenames):
                full_path = os.path.join(walk_root, fn)
                rel_posix = os.path.relpath(full_path, unpacked_dir).replace(os.sep, "/")
                entries.append((full_path, rel_posix))

    entries.sort(key=lambda item: item[1])
    return entries


def build_delta_patch(
    unpacked_dir: str,
    out_dir: str,
    version: str,
    max_mb: float = 25.0,
) -> tuple[str, str, dict[str, Any]]:
    clean_ver = version.strip().lstrip("vV")
    fp_path = os.path.join(unpacked_dir, "resources", "runtime-fingerprint.json")
    if not os.path.isfile(fp_path):
        raise FileNotFoundError(f"Missing runtime-fingerprint.json at {fp_path}")
    with open(fp_path, "r", encoding="utf-8") as fh:
        fp_meta = json.load(fh)
    runtime_fingerprint = str(fp_meta.get("runtime_fingerprint") or "").strip()
    if not runtime_fingerprint:
        raise ValueError("runtime-fingerprint.json is missing runtime_fingerprint")

    entries = collect_patch_entries(unpacked_dir)
    os.makedirs(out_dir, exist_ok=True)

    patch_filename = f"CogniTara-Studio-Patch-{clean_ver}-x64.zip"
    patch_zip_path = os.path.join(out_dir, patch_filename)
    manifest_path = os.path.join(out_dir, "patch-manifest.json")

    file_records: list[dict[str, Any]] = []
    raw_total_bytes = 0

    with zipfile.ZipFile(patch_zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for abs_path, rel_posix in entries:
            size_bytes = os.path.getsize(abs_path)
            digest = sha256_file(abs_path)
            raw_total_bytes += size_bytes
            file_records.append({
                "path": rel_posix,
                "sha256": digest,
                "size": size_bytes,
            })
            with open(abs_path, "rb") as fh:
                data = fh.read()
            zi = zipfile.ZipInfo(filename=rel_posix, date_time=DETERMINISTIC_ZIP_TIME)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            zf.writestr(zi, data)

    patch_size_bytes = os.path.getsize(patch_zip_path)
    patch_sha256 = sha256_file(patch_zip_path)
    patch_mb = patch_size_bytes / (1024.0 * 1024.0)

    if max_mb > 0 and patch_mb > max_mb:
        raise RuntimeError(
            f"Delta patch {patch_filename} is {patch_mb:.2f} MB, exceeding budget of {max_mb:.1f} MB"
        )

    manifest: dict[str, Any] = {
        "schema_version": 1,
        "version": clean_ver,
        "runtime_fingerprint": runtime_fingerprint,
        "electron_version": str(fp_meta.get("electron_version") or ""),
        "engine_runtime_abi": str(fp_meta.get("engine_runtime_abi") or ""),
        "patch_filename": patch_filename,
        "patch_size_bytes": patch_size_bytes,
        "patch_sha256": patch_sha256,
        "raw_total_bytes": raw_total_bytes,
        "file_count": len(file_records),
        "managed_dirs": MANAGED_DIRS,
        "files": file_records,
    }

    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")

    print(
        f"[delta-patch] Built {patch_filename}: {patch_mb:.2f} MB "
        f"({len(file_records)} files, raw {raw_total_bytes / (1024.0 * 1024.0):.2f} MB, "
        f"fingerprint={runtime_fingerprint}, sha256={patch_sha256[:16]}...)"
    )
    return patch_zip_path, manifest_path, manifest


def apply_delta_patch_python(install_dir: str, patch_zip_path: str, manifest_path: str) -> None:
    """Reference verifier mirroring apply_delta_patch.ps1 for automated CI & unit testing."""
    with open(manifest_path, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    actual_zip_sha = sha256_file(patch_zip_path)
    if actual_zip_sha != manifest["patch_sha256"]:
        raise RuntimeError(f"Patch zip SHA-256 mismatch: {actual_zip_sha} != {manifest['patch_sha256']}")

    expected_paths = {item["path"] for item in manifest["files"]}

    with tempfile.TemporaryDirectory(prefix="cognitara_delta_stage_") as stage_dir:
        with zipfile.ZipFile(patch_zip_path, "r") as zf:
            zf.extractall(stage_dir)

        for item in manifest["files"]:
            rel_os = item["path"].replace("/", os.sep)
            staged = os.path.join(stage_dir, rel_os)
            if not os.path.isfile(staged):
                raise RuntimeError(f"Staged file missing: {item['path']}")
            if sha256_file(staged) != item["sha256"]:
                raise RuntimeError(f"Staged file SHA-256 mismatch: {item['path']}")

        # Apply files into install_dir
        for item in manifest["files"]:
            rel_os = item["path"].replace("/", os.sep)
            src = os.path.join(stage_dir, rel_os)
            dst = os.path.join(install_dir, rel_os)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(src, dst)

        # Remove stale files in managed dirs
        for managed_dir in manifest.get("managed_dirs", []):
            abs_dir = os.path.join(install_dir, managed_dir.replace("/", os.sep))
            if not os.path.isdir(abs_dir):
                continue
            for walk_root, _, filenames in os.walk(abs_dir):
                for fn in filenames:
                    full = os.path.join(walk_root, fn)
                    rel_posix = os.path.relpath(full, install_dir).replace(os.sep, "/")
                    if rel_posix not in expected_paths:
                        os.remove(full)


def verify_apply_roundtrip(unpacked_dir: str, patch_zip_path: str, manifest_path: str) -> None:
    with open(manifest_path, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    with tempfile.TemporaryDirectory(prefix="cognitara_delta_verify_") as mock_install:
        # Seed a stale file inside templates to ensure managed_dirs cleanup works
        stale_file = os.path.join(
            mock_install, "resources", "engine", "_internal", "templates", "__stale_old_template.html"
        )
        os.makedirs(os.path.dirname(stale_file), exist_ok=True)
        with open(stale_file, "w", encoding="utf-8") as fh:
            fh.write("old")

        # Seed a simulated old app.asar and cognitara_app.zip
        old_asar = os.path.join(mock_install, "resources", "app.asar")
        os.makedirs(os.path.dirname(old_asar), exist_ok=True)
        with open(old_asar, "wb") as fh:
            fh.write(b"old-asar-bytes")

        apply_delta_patch_python(mock_install, patch_zip_path, manifest_path)

        if os.path.exists(stale_file):
            raise RuntimeError("Delta patch failed to prune stale file inside managed_dirs")

        for item in manifest["files"]:
            target = os.path.join(mock_install, item["path"].replace("/", os.sep))
            if not os.path.isfile(target):
                raise RuntimeError(f"Patched file missing in mock install: {item['path']}")
            if sha256_file(target) != item["sha256"]:
                raise RuntimeError(f"Patched file checksum mismatch: {item['path']}")

    print(f"[delta-patch] Verify-apply roundtrip PASSED ({manifest['file_count']} files verified, stale pruning verified)")


def main(argv: list[str] | None = None) -> int:
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    default_unpacked = os.path.join(root, "desktop", "release", "win-unpacked")
    default_out = os.path.join(root, "desktop", "release")
    pkg_json = os.path.join(root, "desktop", "package.json")
    default_version = "0.0.0"
    if os.path.isfile(pkg_json):
        with open(pkg_json, "r", encoding="utf-8") as fh:
            default_version = str(json.load(fh).get("version") or "0.0.0")

    parser = argparse.ArgumentParser(description="Build small delta patch ZIP + patch-manifest.json for CogniTara Studio")
    parser.add_argument("--unpacked-dir", default=default_unpacked)
    parser.add_argument("--out-dir", default=default_out)
    parser.add_argument("--version", default=default_version)
    parser.add_argument("--max-mb", type=float, default=25.0)
    parser.add_argument("--verify-apply", action="store_true")
    args = parser.parse_args(argv)

    patch_zip, manifest_path, _ = build_delta_patch(
        unpacked_dir=args.unpacked_dir,
        out_dir=args.out_dir,
        version=args.version,
        max_mb=args.max_mb,
    )
    if args.verify_apply:
        verify_apply_roundtrip(args.unpacked_dir, patch_zip, manifest_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
