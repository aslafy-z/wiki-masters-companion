"""Tray icon and native messaging host.

Chrome starts this process when the extension connects and closes stdin
when the extension goes away; the process, and its icon, then exit.
"""

import json
import os
import sys
import time
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("AyatanaAppIndicator3", "0.1")
from gi.repository import AyatanaAppIndicator3 as AppIndicator  # noqa: E402
from gi.repository import Gio, GLib, Gtk  # noqa: E402

from .bar import bar_label, load_settings, save_settings, toggle_label  # noqa: E402
from .framing import FrameReader, write_message  # noqa: E402
from .logfile import LogFile  # noqa: E402
from .notifier import Notifier  # noqa: E402
from .state import PackState  # noqa: E402

ICON_READY = "starred-symbolic"
ICON_IDLE = "non-starred-symbolic"
# Full colour on purpose: the shell does not recolour it like symbolic icons.
ICON_ALERT = "wm-alert"
ICON_DIR = Path(__file__).resolve().parent.parent / "icons"
NOTICE_TITLE = "Wiki Masters"
REPO_URL = "https://github.com/aslafy-z/wiki-masters-companion"
NOTICE_BODY = {
    "almost": "{n}/{cap} paquets : bientôt plein",
    "full": "{n}/{cap} paquets : la recharge est en pause",
}


LOG = LogFile(Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "wiki-masters" / "companion.log")
SETTINGS = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "wiki-masters" / "companion.json"


def log(msg: str) -> None:
    LOG.write(msg)


class Tray:
    def __init__(self, out) -> None:
        self.out = out
        self.state = PackState()
        self.settings = load_settings(SETTINGS)
        self.notifier = Notifier(NOTICE_TITLE, self.send_open)
        self.ind = AppIndicator.Indicator.new(
            "wiki-masters-companion", ICON_IDLE, AppIndicator.IndicatorCategory.APPLICATION_STATUS
        )
        self.ind.set_status(AppIndicator.IndicatorStatus.ACTIVE)
        self.ind.set_title("Wiki Masters")

        menu = Gtk.Menu()
        toggle = Gtk.MenuItem(label=toggle_label(False))
        toggle.connect("activate", lambda _: self.send_toggle())
        self.toggle_item = toggle
        full = Gtk.MenuItem(label="Ouvrir le site complet")
        full.connect("activate", lambda _: self.send_full())
        self.status = Gtk.MenuItem(label="")
        self.status.set_sensitive(False)
        timer_item = Gtk.CheckMenuItem(label="Minuteur dans la barre")
        timer_item.set_active(self.settings["bar_timer"])
        timer_item.connect("toggled", self.on_timer_toggled)
        repo_item = Gtk.MenuItem(label="Code source sur GitHub")
        repo_item.connect("activate", lambda _: self.open_repo())
        quit_item = Gtk.MenuItem(label="Quitter")
        quit_item.connect("activate", lambda _: self.quit())
        for item in (toggle, full, self.status, Gtk.SeparatorMenuItem(), timer_item, repo_item, quit_item):
            menu.append(item)
        menu.show_all()
        self.ind.set_menu(menu)
        # Middle click reaches the program directly; a left click opens the menu.
        self.ind.set_secondary_activate_target(toggle)
        self.refresh()

    def on_timer_toggled(self, item) -> None:
        self.settings["bar_timer"] = item.get_active()
        try:
            save_settings(SETTINGS, self.settings)
        except OSError as e:
            log(f"settings not saved: {e!r}")
        self.refresh()

    def open_repo(self) -> None:
        try:
            Gio.AppInfo.launch_default_for_uri(REPO_URL, None)
        except GLib.Error as e:
            log(f"repo link failed: {e.message}")

    def send_full(self) -> None:
        log("full site sent")
        write_message(self.out, {"type": "full"})

    def send_toggle(self) -> None:
        log("toggle sent")
        write_message(self.out, {"type": "toggle"})

    def quit(self) -> None:
        # Tells the extension not to start the host again until its next load.
        log("quit")
        write_message(self.out, {"type": "quit"})
        Gtk.main_quit()

    def send_open(self) -> None:
        log("open sent (notification click)")
        write_message(self.out, {"type": "open"})

    def on_message(self, msg: dict) -> None:
        kind = msg.get("type")
        if kind == "state":
            self.state.update(msg, time.monotonic())
            self.refresh()
        elif kind == "window":
            self.toggle_item.set_label(toggle_label(bool(msg.get("open"))))
        elif kind == "log":
            log("ext: " + str(msg.get("msg", "")))

    def refresh(self) -> bool:
        # An exception would remove this timer for good; log and keep going.
        try:
            self._refresh()
        except Exception as e:  # noqa: BLE001
            log(f"refresh failed: {e!r}")
        return True

    def _refresh(self) -> None:
        now = time.monotonic()
        view = self.state.view(now)
        reached = self.state.take_notice(now)
        if reached is not None:
            cap = self.state.cap
            body = NOTICE_BODY["full" if reached >= cap else "almost"].format(n=reached, cap=cap)
            log(f"notice {body!r} id={self.notifier.notify(NOTICE_TITLE, body)}")
        self.status.set_label(view.status)
        # Near the cap the count is drawn inside the amber icon, so the star
        # and the number share one background; the text label then goes.
        # Full paths: a theme path would hide the system symbolic icons.
        counted = ICON_DIR / f"{ICON_ALERT}-{view.label}.svg"
        counted_icon = view.alert and counted.exists()
        self.ind.set_label(*bar_label(view, self.settings["bar_timer"], counted_icon))
        if counted_icon:
            self.ind.set_icon_full(str(counted), view.status)
            return
        icon = str(ICON_DIR / f"{ICON_ALERT}.svg") if view.alert else ICON_READY if view.ready else ICON_IDLE
        self.ind.set_icon_full(icon, view.status)


def main() -> None:
    log(f"start pid={os.getpid()} args={sys.argv[1:]}")
    tray = Tray(sys.stdout.buffer)

    reader = FrameReader()
    fd = sys.stdin.fileno()

    # Raw os.read and every complete frame per wake-up: a buffered reader
    # would hold later frames where the event loop cannot see them.
    def on_stdin(_fd, _cond) -> bool:
        try:
            data = os.read(fd, 65536)
            messages = reader.feed(data)
        except (OSError, ValueError) as e:
            log(f"stdin unreadable ({e!r}), exiting")
            data, messages = b"", []
        if not data:
            log("stdin closed, exiting")
            Gtk.main_quit()
            return False
        for msg in messages:
            try:
                if msg.get("type") == "state":
                    log("state " + json.dumps({k: msg.get(k) for k in ("available", "max", "next")}))
                tray.on_message(msg)
            except Exception as e:  # noqa: BLE001
                log(f"message failed: {e!r}")
        return True

    GLib.io_add_watch(fd, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, on_stdin)
    GLib.timeout_add_seconds(1, tray.refresh)
    Gtk.main()
