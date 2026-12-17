"""Fail if the signed ARM deliverable or native x86_64 QA APK is incomplete or JS differs."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile

JS = 'assets/index.android.bundle'
LIBS = frozenset({'libc++_shared.so', 'libhermes.so', 'libreactnative.so', 'libexpo-modules-core.so',
                  'libreanimated.so', 'librnscreens.so', 'librnskia.so', 'libworklets.so'})


def verify_apk(apk, expected):
    with zipfile.ZipFile(apk) as z:
        libraries = {}
        for name in z.namelist():
            match = re.fullmatch(r'lib/([^/]+)/([^/]+\.so)', name)
            if match:
                abi, so = match.groups()
                libraries.setdefault(abi, set()).add(so)
        if set(libraries) != set(expected):
            raise ValueError(f'{apk.name}: expected exact ABIs {sorted(expected)}, got {sorted(libraries)}')
        for abi, contents in libraries.items():
            if absent := LIBS.difference(contents):
                raise ValueError(f'{apk.name}/{abi} lacks {sorted(absent)}')

        # APK file hashes differ by design. Match the executable Hermes bytecode
        # and merged manifest, not merely a common Git SHA or version string.
        return {
            'app_id_manifest_sha256': hashlib.sha256(z.read('AndroidManifest.xml')).hexdigest(),
            'hermes_js_sha256': hashlib.sha256(z.read(JS)).hexdigest(),
        }


def equivalent(arm, qa):
    reference = verify_apk(arm, {'arm64-v8a', 'armeabi-v7a'})
    if reference != verify_apk(qa, {'x86_64'}):
        raise ValueError('ARM release and x86_64 QA APK have different Hermes bundles or Android manifests')
    return dict(reference, native_qa_abi='x86_64', download_abis=['arm64-v8a', 'armeabi-v7a'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('arm', type=Path)
    parser.add_argument('qa', type=Path)
    args = parser.parse_args()
    print(json.dumps(equivalent(args.arm, args.qa), indent=2))
