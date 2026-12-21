import tempfile
import unittest
from pathlib import Path

from wm_companion.logfile import LogFile


class LogFileTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "sub" / "companion.log"

    def tearDown(self):
        self.dir.cleanup()

    def test_appends_timestamped_lines(self):
        log = LogFile(self.path, max_bytes=1000)
        log.write("hello")
        log.write("again")
        lines = self.path.read_text().splitlines()
        self.assertEqual(len(lines), 2)
        self.assertTrue(lines[0].endswith(" hello"))

    def test_rotates_past_the_cap_and_keeps_one_old_file(self):
        log = LogFile(self.path, max_bytes=200)
        for i in range(100):
            log.write(f"line {i:03d}")
        old = self.path.with_name("companion.log.1")
        self.assertTrue(old.exists())
        self.assertLessEqual(self.path.stat().st_size, 200)
        self.assertLessEqual(old.stat().st_size, 200)
        self.assertEqual(sorted(p.name for p in self.path.parent.iterdir()), ["companion.log", "companion.log.1"])
        self.assertIn("line 099", self.path.read_text())
