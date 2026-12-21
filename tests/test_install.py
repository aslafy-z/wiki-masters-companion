"""Runs the install task against a throwaway HOME."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TASK = ROOT / ".mise" / "tasks" / "install"
HOST_FILE = "wikimasters.companion.json"


class InstallTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.home = Path(self.dir.name)
        for d in ("google-chrome", "chromium", "BraveSoftware/Brave-Browser"):
            (self.home / ".config" / d).mkdir(parents=True)

    def tearDown(self):
        self.dir.cleanup()

    def run_task(self, *args):
        env = {k: v for k, v in os.environ.items() if k not in ("XDG_CONFIG_HOME",)}
        env["HOME"] = str(self.home)
        return subprocess.run(
            [str(TASK), *args], env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            start_new_session=True,  # no terminal: the task must not prompt
        )

    def manifest(self, browser_dir):
        return self.home / ".config" / browser_dir / "NativeMessagingHosts" / HOST_FILE

    def test_named_browser_only(self):
        r = self.run_task("chromium")
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(self.manifest("chromium").read_text())
        self.assertEqual(data["path"], str(ROOT / "host" / "wm-companion"))
        self.assertEqual(data["allowed_origins"], ["chrome-extension://ejgndcgheechcfgmiicpgbhbmcmkajbh/"])
        self.assertFalse(self.manifest("google-chrome").exists())

    def test_firefox_gets_its_own_manifest(self):
        (self.home / ".mozilla").mkdir()
        r = self.run_task("firefox")
        self.assertEqual(r.returncode, 0, r.stderr)
        path = self.home / ".mozilla" / "native-messaging-hosts" / HOST_FILE
        data = json.loads(path.read_text())
        self.assertEqual(data["path"], str(ROOT / "host" / "wm-companion"))
        self.assertEqual(data["allowed_extensions"], ["wiki-masters-companion@aslafy-z"])
        self.assertNotIn("allowed_origins", data)

    def test_all_found(self):
        r = self.run_task("all")
        self.assertEqual(r.returncode, 0, r.stderr)
        for d in ("google-chrome", "chromium", "BraveSoftware/Brave-Browser"):
            self.assertTrue(self.manifest(d).exists(), d)
        self.assertFalse((self.home / ".config" / "vivaldi").exists())

    def test_unknown_browser_fails(self):
        r = self.run_task("netscape")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("netscape", r.stderr)

    def test_no_terminal_and_no_choice_fails(self):
        r = self.run_task()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("all", r.stderr)

    def test_install_sh_from_a_clone_uses_it(self):
        env = {k: v for k, v in os.environ.items() if k not in ("XDG_CONFIG_HOME",)}
        env["HOME"] = str(self.home)
        r = subprocess.run(
            [str(ROOT / "install.sh"), "chromium"], env=env, stdin=subprocess.DEVNULL,
            capture_output=True, text=True, start_new_session=True,
        )
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(self.manifest("chromium").read_text())
        self.assertEqual(data["path"], str(ROOT / "host" / "wm-companion"))
        self.assertFalse((self.home / ".local" / "share" / "wiki-masters-companion").exists())
