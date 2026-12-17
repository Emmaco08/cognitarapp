"""Check actual 64-bit ELF load segments and uncompressed ZIP offsets in a preview APK."""
import argparse
import json
import re
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

PAGE = 16384


def check(apk):
    results = {}
    with zipfile.ZipFile(apk) as package, open(apk, 'rb') as raw, tempfile.TemporaryDirectory() as tmp:
        for info in package.infolist():
            if not re.fullmatch(r'lib/(arm64-v8a|x86_64)/[^/]+\.so', info.filename):
                continue
            # Don't extract archive-declared paths.
            binary = Path(tmp, 'library.so')
            binary.write_bytes(package.read(info))
            headers = subprocess.check_output(['readelf', '-lW', binary], text=True)
            loads = [line.split() for line in headers.splitlines() if line.strip().startswith('LOAD ')]
            if not loads:
                raise ValueError(f'No LOAD headers found in {info.filename}')
            raw.seek(info.header_offset + 26)
            data_offset = info.header_offset + 30 + sum(struct.unpack('<HH', raw.read(4)))
            results[info.filename] = {
                'min_load_alignment': min(int(fields[-1], 0) for fields in loads),
                'zip_offset_aligned': info.compress_type != zipfile.ZIP_STORED or data_offset % PAGE == 0,
            }
    if not results:
        raise ValueError('No 64-bit native libraries found')
    return results


def require_extraction(apk, manifest):
    """Ensure SoLoader can use the installer-extracted ARM native library directory."""
    # Unspecified is true per Android's manifest default. AGP usually writes true.
    # aapt2 prints Boolean true as 0xffffffff and false as 0x0.
    native_attr = [l for l in manifest.splitlines() if re.search(r'\bextractNativeLibs(?:\(|=)', l)]
    if len(native_attr) > 1 or (native_attr and not re.search(r'=\s*(?:\(type 0x12\))?(?:0xffffffff|true)\s*$', native_attr[0], re.I)):
        raise ValueError('Preview manifest does not permit native library extraction: ' + str(native_attr))
    with zipfile.ZipFile(apk) as package:
        entries = [i for i in package.infolist() if re.fullmatch(r'lib/[^/]+/[^/]+\.so', i.filename)]
        if not entries or any(i.compress_type != zipfile.ZIP_DEFLATED for i in entries):
            raise ValueError('Preview native libraries are not all packaged as compressed ZIP entries')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk', type=Path)
    parser.add_argument('--preview', action='store_true', help='Report compatibility issues without blocking a 4 KB test build')
    parser.add_argument('--extraction-manifest', type=Path, help='Require compressed DSOs and a manifest that allows extraction (aapt2 xmltree text)')
    args = parser.parse_args()
    if args.extraction_manifest:
        require_extraction(args.apk, args.extraction_manifest.read_text())
    result = check(args.apk)
    failing = [path for path, lib in result.items() if lib['min_load_alignment'] < PAGE or not lib['zip_offset_aligned']]
    print(json.dumps({'libraries': result, 'not_16k_aligned': failing}, indent=2))
    if failing:
        print(f'::warning::{len(failing)}/{len(result)} native libraries fail 16 KB alignment. Not Play ready.', file=sys.stderr)
        if not args.preview:
            sys.exit(1)
