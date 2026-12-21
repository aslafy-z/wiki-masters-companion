#!/usr/bin/python3
"""Tray icon and Chrome native messaging host for the Wiki Masters spike.

Chrome starts this process when the extension connects, and closes stdin
when the extension goes away, which ends the process and its tray icon.
"""

import json
import os
import struct
import sys
import time

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("AyatanaAppIndicator3", "0.1")
from gi.repository import AyatanaAppIndicator3 as AppIndicator  # noqa: E402
from gi.repository import GLib, Gtk  # noqa: E402

LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tray.log")
ICON_READY = "starred-symbolic"
ICON_IDLE = "non-starred-symbolic"


def log(msg):
    with open(LOG, "a") as f:
        f.write(time.strftime("%H:%M:%S ") + msg + "\n")


def send(msg):
    data = json.dumps(msg).encode()
    sys.stdout.buffer.write(struct.pack("<I", len(data)) + data)
    sys.stdout.buffer.flush()


def read_message():
    head = sys.stdin.buffer.read(4)
    if len(head) < 4:
        return None
    (length,) = struct.unpack("<I", head)
    return json.loads(sys.stdin.buffer.read(length))


class Tray:
    def __init__(self):
        self.ind = AppIndicator.Indicator.new(
            "wiki-masters-spike", ICON_IDLE, AppIndicator.IndicatorCategory.APPLICATION_STATUS
        )
        self.ind.set_status(AppIndicator.IndicatorStatus.ACTIVE)
        self.ind.set_title("Wiki Masters")

        menu = Gtk.Menu()
        self.status = Gtk.MenuItem(label="En attente de la page…")
        self.status.set_sensitive(False)
        self.toggle = Gtk.MenuItem(label="Ouvrir en petit / remettre")
        self.toggle.connect("activate", lambda _: send({"type": "toggle"}))
        quit_item = Gtk.MenuItem(label="Quitter")
        quit_item.connect("activate", lambda _: Gtk.main_quit())
        for item in (self.status, self.toggle, Gtk.SeparatorMenuItem(), quit_item):
            menu.append(item)
        menu.show_all()
        self.ind.set_menu(menu)
        # Middle click on the icon toggles the window directly.
        self.ind.set_secondary_activate_target(self.toggle)

    def update(self, state):
        available, cap, nxt = state.get("available"), state.get("max"), state.get("next")
        if available is None:
            self.status.set_label(f"Compteur introuvable sur {state.get('path')}")
            self.ind.set_label("", "")
            return
        text = f"{available}/{cap} paquets" + (f" · prochain {nxt}" if nxt else "")
        self.status.set_label(text)
        self.ind.set_label(str(available), "10")
        self.ind.set_icon_full(ICON_READY if available > 0 else ICON_IDLE, text)


def main():
    log(f"start pid={os.getpid()} args={sys.argv[1:]}")
    tray = Tray()

    def on_stdin(_fd, cond):
        if cond & (GLib.IO_HUP | GLib.IO_ERR):
            log("stdin closed, exiting")
            Gtk.main_quit()
            return False
        msg = read_message()
        if msg is None:
            log("stdin closed, exiting")
            Gtk.main_quit()
            return False
        if msg.get("type") == "state":
            log("state " + json.dumps({k: msg.get(k) for k in ("available", "max", "next", "path")}))
            tray.update(msg)
        elif msg.get("type") == "log":
            log("ext: " + msg.get("msg", ""))
        return True

    GLib.io_add_watch(sys.stdin.fileno(), GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, on_stdin)
    Gtk.main()


if __name__ == "__main__":
    main()
