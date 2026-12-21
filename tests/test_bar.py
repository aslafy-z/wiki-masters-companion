import json
import tempfile
import unittest
from pathlib import Path

from wm_companion.bar import bar_label, load_settings, save_settings
from wm_companion.state import View


def view(label="3", timer="7:41", alert=False):
    return View(label=label, status="", ready=True, unknown=False, alert=alert, timer=timer)


class BarLabelTest(unittest.TestCase):
    def test_count_and_timer(self):
        self.assertEqual(bar_label(view(), show_timer=True, counted_icon=False), ("3 · 7:41", "10 · 9:59"))

    def test_count_only_when_timer_hidden(self):
        self.assertEqual(bar_label(view(), show_timer=False, counted_icon=False), ("3", "10"))

    def test_no_timer_known(self):
        self.assertEqual(bar_label(view(timer=None), show_timer=True, counted_icon=False), ("3", "10 · 9:59"))

    def test_counted_icon_keeps_only_the_timer(self):
        self.assertEqual(bar_label(view("9", alert=True), show_timer=True, counted_icon=True), ("7:41", "9:59"))

    def test_counted_icon_without_timer_is_bare(self):
        self.assertEqual(bar_label(view("9", alert=True), show_timer=False, counted_icon=True), ("", ""))


class SettingsTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "sub" / "settings.json"

    def tearDown(self):
        self.dir.cleanup()

    def test_defaults_without_file(self):
        self.assertEqual(load_settings(self.path), {"bar_timer": True})

    def test_round_trip(self):
        save_settings(self.path, {"bar_timer": False})
        self.assertEqual(load_settings(self.path), {"bar_timer": False})

    def test_unreadable_file_gives_defaults(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text("{not json")
        self.assertEqual(load_settings(self.path), {"bar_timer": True})

    def test_unknown_keys_dropped_and_missing_filled(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"other": 1}))
        self.assertEqual(load_settings(self.path), {"bar_timer": True})


class ToggleLabelTest(unittest.TestCase):
    def test_window_put_away(self):
        from wm_companion.bar import toggle_label

        self.assertEqual(toggle_label(False), "Ouvrir des paquets")

    def test_window_open(self):
        from wm_companion.bar import toggle_label

        self.assertEqual(toggle_label(True), "Cacher")


class IconTest(unittest.TestCase):
    ICONS = Path(__file__).resolve().parent.parent / "host" / "icons"

    def icon(self, label, ready=True, alert=False):
        from wm_companion.bar import icon_for

        v = View(label=label, status="", ready=ready, unknown=False, alert=alert, timer=None)
        return icon_for(v, self.ICONS)

    def test_every_look_is_an_existing_file(self):
        # The tray extension does not redraw a theme icon after a file icon.
        for args in (("3",), ("0", False), ("?", False), ("9", True, True), ("10", True, True), ("7", True, True)):
            path = Path(self.icon(*args))
            self.assertTrue(path.is_absolute() and path.exists(), args)

    def test_counted_alert_icons(self):
        self.assertTrue(self.icon("9", alert=True).endswith("wm-alert-9.svg"))
        self.assertTrue(self.icon("7", alert=True).endswith("wm-alert.svg"))

    def test_plain_stars_stay_symbolic(self):
        self.assertTrue(self.icon("3").endswith("wm-ready-symbolic.svg"))
        self.assertTrue(self.icon("0", ready=False).endswith("wm-idle-symbolic.svg"))
