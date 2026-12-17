import os
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import apk_equivalence
import check_alignment
import smoke


class PreviewTest(unittest.TestCase):
    def test_only_exact_visible_control_in_preview(self):
        xml = ('<hierarchy>'
               '<node package="other" text="Skip" bounds="[8,5][20,35]"/>'
               '<node package="net.cognitara.mobile.preview" text="Skip tour" bounds="[0,1][2,4]"/>'
               '<node package="net.cognitara.mobile.preview" text="Help" bounds="[0,0][0,0]"/>'
               '<node package="net.cognitara.mobile.preview" content-desc="Skip" bounds="[10,4][24,22]"/>'
               '</hierarchy>')
        self.assertEqual(smoke.target_in(xml, 'Skip'), (17, 13))
        self.assertIsNone(smoke.target_in(xml, 'Help'))

    def test_incomplete_and_flagged_frames_not_scored(self):
        stats = ('garbage\nFlags,IntendedVsync,Vsync,FrameCompleted,\n'
                 '0,1,2,10000001,\n1,1,2,4000000,\n0,1,2,0,\n'
                 '0,1,2,9223372036854775807,\n0,1,2,60000001,\n')
        self.assertEqual(smoke.frames(stats), {'samples': 2, 'median_ms': 35, 'p95_ms': 60, 'over_50ms': 1})
        with self.assertRaises(RuntimeError):
            smoke.frames('')

    @patch.dict(os.environ, {'ANDROID_SERIAL': 'physical-device'})
    @patch.object(smoke, 'run')
    def test_refuses_real_devices(self, run):
        with self.assertRaisesRegex(RuntimeError, 'disposable emulator'):
            smoke.observe(None, None)
        run.assert_not_called()

    @patch.dict(os.environ, {'ANDROID_SERIAL': 'emulator-5554'})
    @patch.object(smoke, 'run', side_effect=['1', 'cognitara_ci\nOK', 'package:net.cognitara.mobile.preview'])
    def test_refuses_existing_installations(self, run):
        with self.assertRaisesRegex(RuntimeError, 'already installed'):
            smoke.observe(None, None)
        self.assertEqual(run.call_count, 3)

    @patch.object(check_alignment.subprocess, 'check_output',
                  return_value='LOAD 0x0 0x4000\nLOAD 0x0 0x1000\n')
    def test_alignment_checks_all_segments_and_zip_offsets(self, readelf):
        with tempfile.TemporaryDirectory() as tmp:
            apk = Path(tmp, 'test.apk')
            with zipfile.ZipFile(apk, 'w') as z:
                z.writestr('lib/arm64-v8a/libdemo.so', 'fixture')
                z.writestr('lib/armeabi-v7a/libdemo.so', 'fixture')
            self.assertEqual(check_alignment.check(apk), {
                'lib/arm64-v8a/libdemo.so': {'min_load_alignment': 4096, 'zip_offset_aligned': False}
            })
            readelf.assert_called_once()


    def test_activity_timing_never_mistakes_launcher_for_preview(self):
        self.assertIsNone(smoke.launch_timing('Status: ok\nActivity: com.android.launcher/.Launcher\nTotalTime: 7'))
        self.assertEqual(smoke.launch_timing('Status: ok\nActivity: net.cognitara.mobile.preview/.MainActivity\nTotalTime: 314\n'), 314)
        self.assertIsNone(smoke.launch_timing('Status: timeout\nActivity: net.cognitara.mobile.preview/.MainActivity\nTotalTime: 314\n'))

    @patch.object(smoke.subprocess, 'Popen')
    @patch.object(smoke, 'shell', side_effect=['', '155'])
    @patch.object(smoke, 'target', return_value=(80, 100))
    def test_launch_requires_real_ui_not_activity_timing(self, target, shell, popen):
        process = popen.return_value
        process.communicate.return_value = ('Status: ok\nActivity: com.android.launcher/.Launcher', None)
        with tempfile.TemporaryDirectory() as tmp:
            report, point = smoke.cold_start('Skip', Path(tmp, 'launch.txt'))
        self.assertEqual(point, (80, 100))
        self.assertIsNone(report['activity_total_ms'])
        target.assert_called_once_with('Skip', timeout=45)
        first, last = shell.call_args_list
        self.assertEqual(first.args, ('am', 'force-stop', smoke.PKG))
        self.assertEqual(last.args, ('pidof', smoke.PKG))

    @patch.object(smoke.subprocess, 'Popen')
    @patch.object(smoke, 'shell', return_value='')
    @patch.object(smoke, 'target', side_effect=RuntimeError('No preview screen'))
    def test_successful_am_does_not_override_missing_app_ui(self, target, shell, popen):
        popen.return_value.communicate.return_value = ('Status: ok\nActivity: net.cognitara.mobile.preview/.MainActivity\nTotalTime: 314\n', None)
        with tempfile.TemporaryDirectory() as tmp:
            launch = Path(tmp, 'launch.txt')
            with self.assertRaisesRegex(RuntimeError, 'No preview screen'):
                smoke.cold_start('Skip', launch)
            self.assertIn('TotalTime: 314', launch.read_text())

    def test_preview_requires_manifest_extraction_and_real_compression(self):
        with tempfile.TemporaryDirectory() as tmp:
            apk = Path(tmp, 'test.apk')
            allowed = '  A: android:extractNativeLibs(0x010104ea)=(type 0x12)0xffffffff'
            denied = '  A: android:extractNativeLibs(0x010104ea)=(type 0x12)0x0'
            with zipfile.ZipFile(apk, 'w', compression=zipfile.ZIP_STORED) as z:
                z.writestr('lib/arm64-v8a/libdemo.so', 'fixture')
            with self.assertRaisesRegex(ValueError, 'compressed ZIP entries'):
                check_alignment.require_extraction(apk, allowed)
            with zipfile.ZipFile(apk, 'w', compression=zipfile.ZIP_DEFLATED) as z:
                z.writestr('lib/arm64-v8a/libdemo.so', 'fixture')
            check_alignment.require_extraction(apk, allowed)
            check_alignment.require_extraction(apk, 'E: application')
            with self.assertRaisesRegex(ValueError, 'does not permit'):
                check_alignment.require_extraction(apk, denied)


    @patch.object(smoke, 'run')
    def test_stock_ui_dump_never_uses_stale_xml(self, run):
        run.side_effect = ['ERROR: could not get idle state.',
                           'UI hierchary dumped to: /data/local/tmp/cognitara-smoke-window.xml',
                           '<hierarchy><node package="net.cognitara.mobile.preview" text="Skip" bounds="[10,4][24,22]"/></hierarchy>']
        self.assertEqual(smoke.target('Skip'), (17, 13))
        self.assertIn('rm -f /data/local/tmp/cognitara-smoke-window.xml && uiautomator dump', run.call_args_list[0].args[2])
        self.assertEqual(run.call_args_list[2].args, ('adb', 'exec-out', 'cat', '/data/local/tmp/cognitara-smoke-window.xml'))

    @patch.object(smoke, 'run')
    def test_foreground_probe_requires_real_preview_activity_and_input_focus(self, run):
        active = 'topResumedActivity=ActivityRecord{123 u0 net.cognitara.mobile.preview/.MainActivity t13}'
        preview = 'mCurrentFocus=Window{456 u0 net.cognitara.mobile.preview/net.cognitara.mobile.preview.MainActivity}'
        system_ui = 'mCurrentFocus=Window{789 u0 com.android.systemui.NotificationShade}'
        run.side_effect = [active, preview]
        self.assertTrue(smoke.foreground_preview())
        run.side_effect = [active, system_ui]
        self.assertFalse(smoke.foreground_preview())
        run.side_effect = [active.replace('.preview/', '.preview.other/'), preview]
        self.assertFalse(smoke.foreground_preview())

    def test_modal_image_proof_uses_visible_open_and_dismissed_markers(self):
        modal = 'Your School ID\n\nGotit\n\n™ Recover School ID by email\n'
        base = 'Help\n\nFind your school.\n\nEnter your School ID\nContinue\n'
        self.assertTrue(smoke.modal_capture_matches(modal, True))
        self.assertFalse(smoke.modal_capture_matches(modal, False))
        self.assertFalse(smoke.modal_capture_matches(base, True))
        self.assertTrue(smoke.modal_capture_matches(base, False))
        self.assertFalse(smoke.modal_capture_matches('Help\nYour School ID', True))
        self.assertFalse(smoke.modal_capture_matches('', False))

    @patch.object(smoke, 'foreground_preview', return_value=True)
    @patch.object(smoke, 'screenshot_png', return_value=b'fresh mock PNG')
    @patch.object(smoke, 'ocr_modal_frame', return_value='Your School ID\nGotit\nRecover School ID by email\n')
    def test_modal_observation_saves_the_exact_recognized_screenshot(self, ocr, png, focus):
        with tempfile.TemporaryDirectory() as tmp:
            shot = Path(tmp, 'sheet.png')
            smoke.verify_modal(shot, opened=True)
            self.assertEqual(shot.read_bytes(), png.return_value)
            self.assertIn('Recover School ID', shot.with_suffix('.ocr.txt').read_text())
            self.assertEqual(ocr.call_args.args[:2], (png.return_value, True))
            self.assertEqual(focus.call_count, 2)

    @patch.object(smoke.time, 'sleep')
    @patch.object(smoke, 'foreground_preview', return_value=True)
    @patch.object(smoke, 'screenshot_png', side_effect=[b'old timed-out capture', b'new verified capture'])
    @patch.object(smoke, 'ocr_modal_frame', side_effect=[
        subprocess.TimeoutExpired('tesseract', 8),
        'Find your school.\nSchool ID\nContinue\nHelp\n'])
    def test_ocr_timeout_retries_a_fresh_capture_with_no_weakened_markers(self, ocr, png, focus, sleep):
        with tempfile.TemporaryDirectory() as tmp:
            shot = Path(tmp, 'sheet.png')
            smoke.verify_modal(shot, opened=False)
            self.assertEqual(shot.read_bytes(), b'new verified capture')
            self.assertEqual(focus.call_count, 4)

    @patch.object(smoke.time, 'sleep')
    @patch.object(smoke, 'foreground_preview', return_value=True)
    @patch.object(smoke, 'screenshot_png', return_value=b'diagnostic capture')
    @patch.object(smoke, 'ocr_modal_frame', side_effect=subprocess.TimeoutExpired('tesseract', 8))
    def test_repeated_timeouts_fail_and_preserve_attempt_without_passing(self, ocr, png, focus, sleep):
        with tempfile.TemporaryDirectory() as tmp:
            shot = Path(tmp, 'sheet.png')
            with self.assertRaisesRegex(RuntimeError, 'OCR timed out'):
                smoke.verify_modal(shot, opened=False)
            self.assertFalse(shot.exists())
            self.assertEqual(shot.with_suffix('.last-attempt.png').read_bytes(), b'diagnostic capture')
            self.assertEqual(shot.with_suffix('.ocr-attempts.txt').read_text().count('OCR timed out'), 3)

    def test_release_equivalence_rejects_changed_js_and_incomplete_or_mixed_abis(self):
        with tempfile.TemporaryDirectory() as tmp:
            arm = Path(tmp, 'arm.apk')
            qa = Path(tmp, 'qa.apk')
            def make(file, abis, bundle=b'bytecode', omit=None):
                with zipfile.ZipFile(file, 'w') as z:
                    z.writestr('AndroidManifest.xml', b'same manifest')
                    z.writestr(apk_equivalence.JS, bundle)
                    for abi in abis:
                        for lib in apk_equivalence.LIBS - {omit}:
                            z.writestr(f'lib/{abi}/{lib}', b'fixture native library')
            make(arm, {'arm64-v8a', 'armeabi-v7a'})
            make(qa, {'x86_64'})
            self.assertEqual(apk_equivalence.equivalent(arm, qa)['native_qa_abi'], 'x86_64')
            make(qa, {'x86_64'}, bundle=b'changed bytecode')
            with self.assertRaisesRegex(ValueError, 'different Hermes bundles'):
                apk_equivalence.equivalent(arm, qa)
            make(qa, {'x86_64'}, omit='libhermes.so')
            with self.assertRaisesRegex(ValueError, 'lacks.+libhermes.so'):
                apk_equivalence.equivalent(arm, qa)
            make(qa, {'x86_64', 'arm64-v8a'})
            with self.assertRaisesRegex(ValueError, 'expected exact ABIs'):
                apk_equivalence.equivalent(arm, qa)


if __name__ == '__main__':
    unittest.main()
