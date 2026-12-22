"""Pack count as the tray shows it, from the readings the extension sends.

The tray shows the last reading until the next refill is due. From then
on, or when readings stop (Chrome froze the hidden tab), the count is
carried forward with the game's refill rule (one pack per period, up to
the cap the page shows) and marked as an estimate; the next reading that
shows the refill replaces it.
"""

from dataclasses import dataclass

REFILL_PERIOD = 600.0
# The page reports changes at once and a heartbeat every minute; this
# allows one missed heartbeat before the count turns into an estimate.
STALE_AFTER = 150.0


@dataclass(frozen=True)
class View:
    label: str
    status: str
    ready: bool
    unknown: bool
    alert: bool = False
    full: bool = False
    timer: str | None = None


UNKNOWN_VIEW = View(label="?", status="Compteur inconnu · ouvre la fenêtre", ready=False, unknown=True)


def _seconds(mmss: str) -> int | None:
    minutes, _, seconds = mmss.partition(":")
    try:
        return int(minutes) * 60 + int(seconds or 0)
    except ValueError:
        return None


class PackState:
    def __init__(self) -> None:
        self._available = 0
        self._max = 0
        self._deadline: float | None = None
        self._last_seen: float | None = None
        self._notified: set[int] = set()

    def update(self, reading: dict | None, now: float) -> None:
        if not reading or reading.get("available") is None:
            return
        self._available = int(reading["available"])
        self._max = int(reading["max"])
        nxt = reading.get("next")
        left = _seconds(nxt) if nxt else None
        self._deadline = now + left if left is not None else None
        self._last_seen = now
        self._notified = {t for t in self._notified if self._available >= t}

    def _current(self, now: float) -> tuple[int, float | None]:
        available, deadline = self._available, self._deadline
        # Before the refill is due, the reading stands; past it, the next pack
        # is predicted until a reading shows it (a hidden page redraws late).
        if deadline is None or available >= self._max or now < deadline:
            return available, deadline
        refills = 1 + int((now - deadline) // REFILL_PERIOD)
        available = min(self._max, available + refills)
        deadline = deadline + refills * REFILL_PERIOD if available < self._max else None
        return available, deadline

    def view(self, now: float) -> View:
        if self._last_seen is None:
            return UNKNOWN_VIEW
        available, deadline = self._current(now)
        stale = now - self._last_seen > STALE_AFTER
        estimated = stale or (available, deadline) != (self._available, self._deadline)
        status = f"{available}/{self._max} paquets"
        timer = None
        if deadline is not None:
            left = max(0, int(deadline - now))
            timer = f"{left // 60}:{left % 60:02d}"
            status += f" · prochain {timer}"
        if estimated:
            status = "≈ " + status
        return View(
            label=str(available),
            status=status,
            ready=available > 0,
            unknown=False,
            alert=available >= self._max - 1,
            full=available >= self._max,
            timer=timer,
        )

    @property
    def cap(self) -> int:
        return self._max

    def take_notice(self, now: float) -> int | None:
        """The threshold (cap - 1 or cap) the count, real or estimated, has
        just reached, once per fill; the highest one when both are crossed.
        Opening packs below a threshold arms it again."""
        if self._last_seen is None:
            return None
        available = self._current(now)[0]
        thresholds = (self._max - 1, self._max)
        reached = [t for t in thresholds if available >= t and t not in self._notified]
        if not reached:
            return None
        self._notified.update(t for t in thresholds if available >= t)
        return max(reached)
