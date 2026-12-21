"""Chrome native messaging framing: 4-byte little-endian length, then JSON."""

import json
import struct
from typing import BinaryIO


def read_message(stream: BinaryIO) -> dict | None:
    head = stream.read(4)
    if len(head) < 4:
        return None
    (length,) = struct.unpack("<I", head)
    body = stream.read(length)
    if len(body) < length:
        return None
    return json.loads(body.decode("utf-8"))


def write_message(stream: BinaryIO, msg: dict) -> None:
    body = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    stream.write(struct.pack("<I", len(body)) + body)
    stream.flush()


class FrameReader:
    """Splits raw bytes from a pipe into messages. Fed from os.read on the
    fd, so no frame waits in a Python buffer the event loop cannot see."""

    def __init__(self) -> None:
        self._buf = bytearray()

    def feed(self, data: bytes) -> list[dict]:
        self._buf += data
        messages = []
        while len(self._buf) >= 4:
            (length,) = struct.unpack("<I", self._buf[:4])
            if len(self._buf) < 4 + length:
                break
            body = bytes(self._buf[4 : 4 + length])
            del self._buf[: 4 + length]
            messages.append(json.loads(body.decode("utf-8")))
        return messages
