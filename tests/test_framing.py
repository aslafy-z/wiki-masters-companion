import io
import unittest

from wm_companion.framing import FrameReader, read_message, write_message


class FramingTest(unittest.TestCase):
    def test_round_trip(self):
        buf = io.BytesIO()
        write_message(buf, {"type": "log", "msg": "é"})
        buf.seek(0)
        self.assertEqual(read_message(buf), {"type": "log", "msg": "é"})

    def test_read_message_eof(self):
        self.assertIsNone(read_message(io.BytesIO(b"")))
        self.assertIsNone(read_message(io.BytesIO(b"\x05\x00")))


    def test_reader_returns_every_complete_frame(self):
        buf = io.BytesIO()
        for n in (1, 2, 3):
            write_message(buf, {"n": n})
        data = buf.getvalue()
        reader = FrameReader()
        first = reader.feed(data[:-3])
        self.assertEqual(first, [{"n": 1}, {"n": 2}])
        self.assertEqual(reader.feed(data[-3:]), [{"n": 3}])
        self.assertEqual(reader.feed(b""), [])


if __name__ == "__main__":
    unittest.main()
