"""Anonymous smoke of a non-distribution native x86_64 Android build on a disposable Android emulator, not a physical device."""
import argparse
import csv
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import statistics
import subprocess
import time
import xml.etree.ElementTree as ET

PKG = os.environ.get('COGNITARA_SMOKE_ID', 'net.cognitara.mobile.preview')
if PKG not in ('net.cognitara.mobile.preview', 'net.cognitara.app'):
    raise ValueError('Unexpected package for emulator test')


def run(*args, timeout=35):
    return subprocess.check_output(list(map(str, args)), text=True, timeout=timeout).strip()


def shell(*args):
    return run('adb', 'shell', *args)


def target_in(xml, label):
    """Match only exact accessibility labels of the preview under test."""
    for node in ET.fromstring(xml).iter('node'):
        if (node.get('package') != PKG or node.get('visible-to-user') == 'false'
                or label not in (node.get('text'), node.get('content-desc'))):
            continue
        box = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if box:
            x1, y1, x2, y2 = map(int, box.groups())
            if x2 > x1 and y2 > y1:
                return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def target(label, timeout=35, without=None):
    deadline = time.monotonic() + timeout
    dump = '/data/local/tmp/cognitara-smoke-window.xml'
    last = 'no UI hierarchy returned'
    while time.monotonic() < deadline:
        try:
            # Previously verified on intro and school. Never read a stale dump.
            status = run('adb', 'shell', f'rm -f {dump} && uiautomator dump {dump}',
                         timeout=max(.1, min(13, deadline - time.monotonic())))
            if 'dumped to:' in status:
                xml = run('adb', 'exec-out', 'cat', dump, timeout=3)
                pos = target_in(xml, label)
                if pos and (without is None or not target_in(xml, without)):
                    return pos
                last = 'label absent from fresh UI hierarchy'
            else:
                last = status[-200:]
        except (ValueError, ET.ParseError, subprocess.SubprocessError) as error:
            last = str(error)[-250:]
        time.sleep(.25)
    raise RuntimeError(f'Did not observe {label!r} in {PKG} within {timeout}s: {last}')


def screenshot_png():
    png = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=10)
    if not png.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Android screenshot did not return a PNG')
    return png


def screenshot(path):
    path.write_bytes(screenshot_png())


def foreground_preview():
    # Test-only, no Credentials. Check Android's top-resumed activity and input
    # focus. A notification shade or another app cannot supply modal evidence.
    activities = run('adb', 'shell', 'dumpsys', 'activity', 'activities', timeout=6)
    focus = run('adb', 'shell', 'dumpsys', 'window', 'displays', timeout=6)
    identity = r'\bu0\s+' + re.escape(PKG)
    return (any(re.search(identity + r'/', line) for line in activities.splitlines()
                if re.search(r'\btopResumedActivity[=:]', line))
            and any(re.search(identity + r'(?:/|[\s}])', line) for line in focus.splitlines()
                    if 'mCurrentFocus=Window{' in line))


def modal_capture_matches(text, opened):
    # Sparse text OCR can close kerning (e.g. "Gotit"). Require the unique
    # heading + recovery CTA + close action when open, and visible School
    # chrome without either sheet-specific marker after Android Back.
    words = ' '.join(re.findall(r'[a-z]+', text.casefold()))
    title = 'your school id' in words
    # The underlying page also says "your school ID" in its help prompt.
    # Match the heading as a complete OCR line, not text hidden underneath.
    title = title and any(re.fullmatch(r'[^a-z]*your\s+school\s+id[^a-z]*', line.casefold())
                          for line in text.splitlines())
    recover = 'recover school id by email' in words
    if opened:
        return title and recover and 'gotit' in words.replace(' ', '')
    return ('find your school' in words and 'help' in words.split()
            and not title and not recover)


def ocr_modal_frame(png, opened, deadline):
    # Hosted runner and emulator share CPU. Do not oversubscribe via OpenMP.
    env = dict(os.environ, OMP_THREAD_LIMIT='1', OMP_NUM_THREADS='1', OMP_WAIT_POLICY='PASSIVE')
    from PIL import Image

    with Image.open(io.BytesIO(png)) as image:
        w, h = image.size

        def read_region(box, psm):
            data = io.BytesIO()
            image.crop(box).save(data, format='PNG')
            remaining = deadline - time.monotonic()
            if remaining < .2:
                raise subprocess.TimeoutExpired('modal screenshot OCR budget', 0)
            return subprocess.check_output(
                ['tesseract', 'stdin', 'stdout', '-l', 'eng', '--psm', psm],
                input=data.getvalue(), stderr=subprocess.DEVNULL, env=env,
                timeout=min(16, remaining)).decode('utf-8')

        # OCR the content area, ignoring the status bar and the leading part of
        # the decorative school artwork. It contains either the live form title
        # or the actual Help sheet title and its two actions.
        body = read_region((0, round(h * .18), w, round(h * .98)), '11')
        if opened:
            return body
        # Sparse whole-screen OCR can miss the legible short Help label. Check
        # its distinct header strip at the same instant, from the same PNG.
        header = read_region((0, round(h * .055), round(w * .30), round(h * .16)), '7')
        return body + '\n' + header


def verify_modal(output, opened, timeout=38):
    deadline = time.monotonic() + timeout
    last = ''
    attempted_png = None
    attempts = []
    while time.monotonic() < deadline and len(attempts) < 3:
        if foreground_preview():
            png = screenshot_png()
            if foreground_preview():
                attempted_png = png
                try:
                    last = ocr_modal_frame(png, opened, deadline)
                except subprocess.TimeoutExpired as error:
                    last = ''
                    attempts.append(f'OCR timed out after {error.timeout:.2f}s')
                    print(f'::warning::{attempts[-1]} while checking Help sheet (opened={opened}).', flush=True)
                else:
                    if modal_capture_matches(last, opened):
                        output.write_bytes(png)
                        output.with_suffix('.ocr.txt').write_text(last)
                        return
                    attempts.append('Fresh foreground capture did not contain all expected markers')
        time.sleep(.3)
    if attempted_png is not None:
        output.with_suffix('.last-attempt.png').write_bytes(attempted_png)
    output.with_suffix('.ocr-attempts.txt').write_text('\n'.join([*attempts, last]) + '\n')
    raise RuntimeError(f'Did not verify visible school help sheet (opened={opened}): {attempts!r} {last[:200]!r}')


def frames(raw):
    # The column set varies with API level, so parse by name, not index.
    samples = []
    columns = None
    for row in csv.reader(raw.splitlines()):
        if row and row[0] == 'Flags':
            columns = row
        elif columns and len(row) >= len(columns) - 1 and row[0] == '0':
            data = dict(zip(columns, row))
            start = int(data['IntendedVsync'])
            end = int(data['FrameCompleted'])
            if 0 < start < end < 2**63 - 1:
                samples.append((end - start) / 1_000_000)
    if not samples:
        raise RuntimeError('No valid HWUI frame samples; cannot verify frame timing')
    samples.sort()
    return {'samples': len(samples), 'median_ms': round(statistics.median(samples), 2),
            'p95_ms': round(samples[math.ceil(.95 * len(samples)) - 1], 2),
            'over_50ms': sum(ms > 50 for ms in samples)}


def launch_timing(result):
    """Return OS timing only when Android reports this preview activity, not Launcher."""
    elapsed = re.search(r'TotalTime:\s*(\d+)', result)
    activity = re.search(r'^Activity:\s*(\S+)', result, re.MULTILINE)
    expected = {PKG + '/.MainActivity', PKG + '/' + PKG + '.MainActivity'}
    if (elapsed and activity and activity.group(1) in expected
            and re.search(r'^Status:\s*ok\s*$', result, re.MULTILINE)):
        return int(elapsed.group(1))
    return None


def cold_start(label, output):
    shell('am', 'force-stop', PKG)
    started = time.monotonic()
    # Android's -W can hang or report Launcher after a failure. The exact
    # in-app accessibility target and live process, not the stopwatch, gate launch.
    process = subprocess.Popen(
        ['adb', 'shell', 'am', 'start', '-W', '-n', PKG + '/.MainActivity'],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    result = ''
    try:
        pos = target(label, timeout=45)
        observed_ms = round((time.monotonic() - started) * 1000)
        if not shell('pidof', PKG).strip():
            raise RuntimeError('Preview process not running after matching its UI')
    finally:
        try:
            result, _ = process.communicate(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            result, _ = process.communicate(timeout=5)
            result = (result or '') + '\nActivityManager timing did not complete.\n'
        output.write_text(result or '')
    return {'activity_total_ms': launch_timing(result), 'label_observed_ms': observed_ms}, pos


def observe(apk, output):
    if not re.fullmatch(r'emulator-\d+', os.getenv('ANDROID_SERIAL', '')):
        raise RuntimeError('Refusing to run outside an explicitly selected disposable emulator')
    if shell('getprop', 'ro.kernel.qemu') != '1' or run('adb', 'emu', 'avd', 'name').splitlines()[0].strip() != 'cognitara_ci':
        raise RuntimeError('Not a disposable cognitara_ci emulator')
    if shell('pm', 'list', 'packages', PKG):
        raise RuntimeError('Preview already installed. Use a fresh disposable emulator.')
    abi = shell('getprop', 'ro.product.cpu.abi')
    if abi != 'x86_64' or shell('uname', '-m') != 'x86_64':
        raise RuntimeError('The QA smoke requires native x86_64 Android: ' + abi)
    result = {'apk_sha256': hashlib.sha256(apk.read_bytes()).hexdigest(), 'abi': abi,
              'android': shell('getprop', 'ro.build.version.release'), 'display': shell('wm', 'size')}
    output.mkdir(exist_ok=True, parents=True)
    installed = run('adb', 'install', '--abi', 'x86_64', apk, timeout=120)
    if 'Success' not in installed:
        raise RuntimeError('Install did not succeed: ' + installed)
    blocked = []
    uid = None
    try:
        # Deny network access for the synthetic app UID only. The empty disposable
        # emulator can still render its connected-network anonymous screen.
        uid_match = re.fullmatch(r'package:' + re.escape(PKG) + r' uid:(\d+)',
                                 shell('pm', 'list', 'packages', '-U', PKG))
        if not uid_match:
            raise RuntimeError('Unable to isolate the QA app network')
        uid = uid_match.group(1)
        rules = ('-m', 'owner', '--uid-owner', uid, '-j', 'REJECT')
        for firewall in ('iptables', 'ip6tables'):
            shell(firewall, '-w', '5', '-I', 'OUTPUT', '1', *rules)
            blocked.append(firewall)
            shell(firewall, '-w', '5', '-C', 'OUTPUT', *rules)
        result['app_uid_ipv4_ipv6_rejected_before_launch'] = True
        shell('logcat', '-b', 'crash', '-c')
        result['first_launch'], _ = cold_start('Skip', output / 'first_launch.txt')
        # Skip is mounted before its reveal animation enables touches.
        time.sleep(3)
        skip = target('Skip')
        shell('dumpsys', 'gfxinfo', PKG, 'reset')
        t0 = time.monotonic()
        shell('input', 'tap', *skip)
        shell('input', 'tap', *target('Skip tour'))
        target('Help', without='Skip tour')
        result['school_tour_dismissed'] = True
        result['skip_to_school_observed_ms'] = round((time.monotonic() - t0) * 1000)
        for phase in ('navigation', 'scroll'):
            if phase == 'scroll':
                # Fixed 720 x 1200 / 360dpi (~320 x 533dp) forces the form to scroll.
                shell('dumpsys', 'gfxinfo', PKG, 'reset')
                for y1, y2 in [(895, 355), (350, 880)] * 2:
                    shell('input', 'swipe', 436, y1, 436, y2, 425)
            raw = shell('dumpsys', 'gfxinfo', PKG, 'framestats')
            (output / (phase + '.txt')).write_text(raw)
            result[phase] = frames(raw)
        # Open a real native sheet without typing a school ID, email or password.
        shell('input', 'tap', *target('Help'))
        verify_modal(output / 'school-id-sheet.png', opened=True)
        shell('input', 'keyevent', 'KEYCODE_BACK')
        target('Help', without='Your School ID')
        verify_modal(output / 'school-id-dismissed.png', opened=False)
        result['returning_launch'], _ = cold_start('Help', output / 'returning_launch.txt')
        screenshot(output / 'school-screen-restarted.png')
        result['visible_after_restart'] = True
        report = json.dumps(result, indent=2)
        print(report, flush=True)
        (output / 'metrics.json').write_text(report + '\n')
    except Exception:
        # Fresh CI emulator, no authenticated accounts. Never collect a full device log.
        try:
            screenshot(output / 'failure.png')
        except (ValueError, subprocess.SubprocessError):
            pass
        try:
            (output / 'crash.txt').write_text(run('adb', 'shell', 'logcat', '-b', 'crash', '-d', '-t', 120, timeout=12))
        except subprocess.SubprocessError:
            pass
        raise
    finally:
        for firewall in reversed(blocked):
            try:
                shell(firewall, '-w', '5', '-D', 'OUTPUT', *rules)
            except subprocess.SubprocessError as error:
                print(f'::warning::Disposable emulator firewall cleanup failed: {error}')
        try:
            run('adb', 'uninstall', PKG, timeout=20)
        except subprocess.SubprocessError as error:
            print(f'::warning::Disposable emulator cleanup failed: {error}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    observe(args.apk, args.output)
