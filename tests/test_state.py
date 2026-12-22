import unittest

from wm_companion.state import STALE_AFTER, PackState


def _mmss(seconds):
    seconds = int(seconds)
    return f"{seconds // 60}:{seconds % 60:02d}"


def reading(available, cap=10, nxt=None):
    return {"available": available, "max": cap, "next": nxt}


class PackStateTest(unittest.TestCase):
    def test_counts_down_locally(self):
        s = PackState()
        s.update(reading(3, nxt="3:00"), now=0)
        v = s.view(60)
        self.assertEqual(v.status, "3/10 paquets · prochain 2:00")
        self.assertEqual(v.label, "3")
        self.assertIs(v.ready, True)

    def test_full_has_no_timer(self):
        s = PackState()
        s.update(reading(10), now=0)
        self.assertEqual(s.view(1).status, "10/10 paquets")

    def test_null_keeps_last(self):
        s = PackState()
        s.update(reading(3, nxt="3:00"), now=0)
        s.update({"available": None, "max": None, "next": None}, now=5)
        self.assertEqual(s.view(5).label, "3")

    def test_estimate_after_timeout(self):
        s = PackState()
        s.update(reading(3, nxt="3:00"), now=0)
        s.update({"available": None, "max": None, "next": None}, now=5)
        self.assertEqual(s.view(STALE_AFTER - 1).status, f"3/10 paquets · prochain {_mmss(180 - STALE_AFTER + 1)}")
        v = s.view(STALE_AFTER + 1)
        self.assertIs(v.unknown, False)
        self.assertEqual(v.label, "3")
        self.assertTrue(v.status.startswith("≈ 3/10 paquets"))

    def test_predicts_refills(self):
        s = PackState()
        s.update(reading(3, nxt="1:00"), now=0)
        t = STALE_AFTER + 1
        self.assertEqual(s.view(t).label, "4")
        self.assertEqual(s.view(t).status, f"≈ 4/10 paquets · prochain {_mmss(660 - t)}")
        self.assertEqual(s.view(t + 600).label, "5")

    def test_stale_allows_a_missed_heartbeat(self):
        self.assertGreaterEqual(STALE_AFTER, 2 * 60 + 30)

    def test_no_estimate_while_live_before_the_refill(self):
        s = PackState()
        s.update(reading(3, nxt="0:10"), now=0)
        v = s.view(5)
        self.assertEqual(v.label, "3")
        self.assertEqual(v.status, "3/10 paquets · prochain 0:05")

    def test_estimate_once_the_refill_is_due(self):
        # A hidden Chrome page shows the new pack up to a minute late.
        s = PackState()
        s.update(reading(3, nxt="0:10"), now=0)
        v = s.view(15)
        self.assertEqual(v.label, "4")
        self.assertEqual(v.status, "≈ 4/10 paquets · prochain 9:55")
        self.assertEqual(v.timer, "9:55")

    def test_late_reading_of_the_old_count_keeps_the_estimate(self):
        s = PackState()
        s.update(reading(3, nxt="0:10"), now=0)
        s.update(reading(3, nxt="0:00"), now=20)
        self.assertEqual(s.view(21).label, "4")

    def test_real_refill_reading_drops_the_marker(self):
        s = PackState()
        s.update(reading(3, nxt="0:10"), now=0)
        s.update(reading(4, nxt="9:40"), now=30)
        self.assertEqual(s.view(31).status, "4/10 paquets · prochain 9:39")

    def test_prediction_stops_at_cap(self):
        s = PackState()
        s.update(reading(9, nxt="0:10"), now=0)
        self.assertEqual(s.view(STALE_AFTER + 1).label, "10")
        self.assertEqual(s.view(STALE_AFTER + 1).status, "≈ 10/10 paquets")
        self.assertEqual(s.view(5000).label, "10")

    def test_real_reading_replaces_estimate(self):
        s = PackState()
        s.update(reading(3, nxt="1:00"), now=0)
        s.update(reading(2, nxt="4:00"), now=700)
        self.assertEqual(s.view(701).status, "2/10 paquets · prochain 3:59")

    def test_unknown_before_first_reading(self):
        self.assertIs(PackState().view(0).unknown, True)

    def test_zero_not_ready(self):
        s = PackState()
        s.update(reading(0, nxt="9:00"), now=0)
        self.assertIs(s.view(1).ready, False)

    def test_notice_at_nine_then_ten(self):
        s = PackState()
        s.update(reading(8, nxt="9:00"), now=0)
        self.assertIsNone(s.take_notice(1))
        s.update(reading(9, nxt="9:00"), now=10)
        self.assertEqual(s.take_notice(10), 9)
        self.assertIsNone(s.take_notice(11))
        s.update(reading(10), now=20)
        self.assertEqual(s.take_notice(20), 10)
        self.assertIsNone(s.take_notice(21))

    def test_notices_rearm_after_opening_packs(self):
        s = PackState()
        s.update(reading(9, nxt="9:00"), now=0)
        self.assertEqual(s.take_notice(0), 9)
        s.update(reading(8, nxt="9:00"), now=10)
        s.update(reading(9, nxt="9:00"), now=20)
        self.assertEqual(s.take_notice(20), 9)

    def test_jump_to_cap_gives_one_notice(self):
        s = PackState()
        s.update(reading(8, nxt="9:00"), now=0)
        s.update(reading(10), now=10)
        self.assertEqual(s.take_notice(10), 10)
        self.assertIsNone(s.take_notice(11))

    def test_notice_on_predicted_cap(self):
        s = PackState()
        s.update(reading(9, nxt="0:10"), now=0)
        self.assertEqual(s.take_notice(1), 9)
        self.assertIsNone(s.take_notice(5))
        self.assertEqual(s.take_notice(20), 10)

    def test_odd_next_is_ignored(self):
        s = PackState()
        s.update(reading(3, nxt="bientôt"), now=0)
        self.assertEqual(s.view(1).status, "3/10 paquets")

    def test_timer_for_the_bar(self):
        s = PackState()
        s.update(reading(2, nxt="7:41"), now=0)
        self.assertEqual(s.view(1).timer, "7:40")
        s.update(reading(10), now=5)
        self.assertIsNone(s.view(6).timer)
        self.assertIsNone(PackState().view(0).timer)

    def test_alert_from_nine(self):
        s = PackState()
        s.update(reading(8, nxt="9:00"), now=0)
        self.assertIs(s.view(1).alert, False)
        s.update(reading(9, nxt="9:00"), now=2)
        self.assertIs(s.view(3).alert, True)
        self.assertIs(s.view(3).full, False)
        s.update(reading(10), now=4)
        self.assertIs(s.view(5).full, True)


if __name__ == "__main__":
    unittest.main()
