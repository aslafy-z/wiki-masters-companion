"""Text next to the tray icon, and the owner's saved tray settings."""

import json
from pathlib import Path

from .state import View

DEFAULTS = {"bar_timer": True}


def bar_label(view: View, show_timer: bool, counted_icon: bool) -> tuple[str, str]:
    """(label, guide) for the indicator. The guide is the widest text the
    label can hold, so the bar does not jump as the timer counts down. A
    counted icon already draws the count, so only the timer can remain."""
    timer = view.timer if show_timer else None
    if counted_icon:
        return (timer or "", "9:59" if show_timer else "")
    label = f"{view.label} · {timer}" if timer else view.label
    return (label, "10 · 9:59" if show_timer else "10")


def icon_for(view: View, icon_dir: Path) -> str:
    """Full path of the icon. Every look is a file: the tray extension does
    not redraw a theme icon name once it has shown a file icon. Near the cap
    the count is drawn inside a full-colour icon; the plain stars are named
    -symbolic so the shell recolours them like system icons."""
    if view.alert:
        counted = icon_dir / f"wm-alert-{view.label}.svg"
        return str(counted if counted.exists() else icon_dir / "wm-alert.svg")
    return str(icon_dir / ("wm-ready-symbolic.svg" if view.ready else "wm-idle-symbolic.svg"))


def toggle_label(window_open: bool) -> str:
    """First menu item, following the small window's state."""
    return "Cacher" if window_open else "Ouvrir des paquets"


def load_settings(path: Path) -> dict:
    try:
        saved = json.loads(path.read_text())
    except (OSError, ValueError):
        saved = {}
    if not isinstance(saved, dict):
        saved = {}
    return {k: type(v)(saved.get(k, v)) for k, v in DEFAULTS.items()}


def save_settings(path: Path, settings: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(settings) + "\n")
