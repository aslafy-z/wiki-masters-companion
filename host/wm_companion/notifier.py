"""Desktop notifications over org.freedesktop.Notifications.

Each notice replaces the previous one, and a click on it calls on_click.
"""

from gi.repository import Gio, GLib

BUS_NAME = "org.freedesktop.Notifications"
PATH = "/org/freedesktop/Notifications"


class Notifier:
    def __init__(self, app_name: str, on_click) -> None:
        self.app_name = app_name
        self.on_click = on_click
        self.last_id = 0
        self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        self.bus.signal_subscribe(
            BUS_NAME, BUS_NAME, "ActionInvoked", PATH, None, Gio.DBusSignalFlags.NONE, self._on_action
        )

    def notify(self, summary: str, body: str) -> int:
        # The shell may hand out a new id instead of replacing, so the old
        # notice is closed first.
        if self.last_id:
            self.bus.call_sync(
                BUS_NAME, PATH, BUS_NAME, "CloseNotification", GLib.Variant("(u)", (self.last_id,)),
                None, Gio.DBusCallFlags.NONE, -1, None,
            )
        params = GLib.Variant(
            "(susssasa{sv}i)",
            (self.app_name, self.last_id, "", summary, body, ["default", "Ouvrir"], {}, -1),
        )
        reply = self.bus.call_sync(BUS_NAME, PATH, BUS_NAME, "Notify", params, None, Gio.DBusCallFlags.NONE, -1, None)
        self.last_id = reply.unpack()[0]
        return self.last_id

    def _on_action(self, _conn, _sender, _path, _iface, _signal, params) -> None:
        notification_id, _action = params.unpack()
        if notification_id == self.last_id:
            self.on_click()
