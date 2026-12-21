"""Builds the Firefox package into a throwaway folder."""

import json
import os
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TASK = ROOT / ".mise" / "tasks" / "package"


class PackageTest(unittest.TestCase):
    def test_xpi_has_the_extension_at_its_root(self):
        version = json.loads((ROOT / "extension" / "manifest.json").read_text())["version"]
        with tempfile.TemporaryDirectory() as out:
            r = subprocess.run([str(TASK)], env={**os.environ, "WMC_DIST": out}, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            xpi = Path(out) / f"wiki-masters-companion-{version}.xpi"
            names = set(zipfile.ZipFile(xpi).namelist())
        expected = {str(p.relative_to(ROOT / "extension")) for p in (ROOT / "extension").rglob("*") if p.is_file()}
        self.assertEqual(names, expected)
        self.assertIn("manifest.json", names)
