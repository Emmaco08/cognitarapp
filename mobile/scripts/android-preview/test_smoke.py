import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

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


if __name__ == '__main__':
    unittest.main()
