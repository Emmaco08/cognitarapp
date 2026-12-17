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


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk', type=Path)
    parser.add_argument('--preview', action='store_true', help='Report compatibility issues without blocking a 4 KB test build')
    args = parser.parse_args()
    result = check(args.apk)
    failing = [path for path, lib in result.items() if lib['min_load_alignment'] < PAGE or not lib['zip_offset_aligned']]
    print(json.dumps({'libraries': result, 'not_16k_aligned': failing}, indent=2))
    if failing:
        print(f'::warning::{len(failing)}/{len(result)} native libraries fail 16 KB alignment. Not Play ready.', file=sys.stderr)
        if not args.preview:
            sys.exit(1)
