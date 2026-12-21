"""The tray's log: timestamped lines, capped at two files of max_bytes."""

import time
from pathlib import Path


class LogFile:
    def __init__(self, path: Path, max_bytes: int = 1_000_000) -> None:
        self.path = path
        self.max_bytes = max_bytes
        path.parent.mkdir(parents=True, exist_ok=True)

    def write(self, msg: str) -> None:
        line = (time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n").encode()
        try:
            size = self.path.stat().st_size
        except FileNotFoundError:
            size = 0
        if size and size + len(line) > self.max_bytes:
            # The previous file replaces the older one: at most two remain.
            self.path.replace(self.path.with_name(self.path.name + ".1"))
        with self.path.open("ab") as f:
            f.write(line)
