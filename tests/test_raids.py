"""Historial de incursiones: python -m unittest discover tests"""
import os
import sys
import tempfile
import time
import types
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["LOCALAPPDATA"] = tempfile.mkdtemp()   # no tocar el progreso de verdad
try:
    import winreg  # noqa: F401
except ImportError:                                # fuera de Windows solo hace falta que exista
    sys.modules["winreg"] = types.ModuleType("winreg")

from backend import raids                          # noqa: E402
from backend.logs import LogWatcher, _ms           # noqa: E402

V = "|0.16.9.0.40087|Info|application|"


def line(at, text):
    return f"2026-12-28 {at}.123 +01:00{V}{text}\n"


RAID = (line("20:00:00", "scene preset path:maps/customs_preset.bundle rcid:customs.scenespreset.asset")
        + line("20:01:00", "TRACE-NetworkGameCreate profileStatus: 'Profileid: a, Status: Busy, RaidMode: Online, Ip: 1.1.1.1, Port: 1, Location: bigmap, Sid: x, GameMode: deathmatch, shortId: ABC123'")
        + line("20:02:00", "GameStarting:00 real:1")
        + line("20:02:10", "GameStarted:00 real:1"))
END = line("20:30:10", "SelectProfile ProfileId:abc AccountId:1")


def feed(store, text, session=False):
    ev = [(_ms(ts), k, d) for ts, k, d in LogWatcher._parse_raids(text)]
    store.feed(([(ev[0][0], "session", {})] if session else []) + ev)


class RaidTests(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), "i.json")
        self.store = raids.RaidStore(self.path)

    def test_whole_raid(self):
        feed(self.store, RAID + END, True)
        r, = self.store.list()
        self.assertEqual((r["map"], r["short"], r["online"]), ("bigmap", "ABC123", True))
        self.assertEqual(r["end"] - r["start"], 28 * 60e3)

    def test_rereading_changes_nothing(self):
        feed(self.store, RAID + END, True)
        before = self.store.list()
        again = raids.RaidStore(self.path)
        feed(again, RAID + END, True)
        self.assertEqual(again.list(), before)

    def test_cancelled_matching_is_not_a_raid(self):
        feed(self.store, line("20:00:00", "scene preset path:maps/woods_preset.bundle") + line("20:01:00", "Network game matching cancelled"), True)
        feed(self.store, END)
        self.assertEqual(self.store.list(), [])

    def test_local_raid_without_server_line(self):
        feed(self.store, line("20:00:00", "scene preset path:maps/woods_preset.bundle") + line("20:01:00", "GameStarted:00 real:1") + END, True)
        self.assertEqual(self.store.list()[0]["map"], "Woods")

    def test_reconnect_after_crash_is_the_same_raid(self):
        feed(self.store, RAID, True)
        feed(self.store, line("20:09:00", "SelectProfile ProfileId:abc AccountId:1") + RAID.replace("20:0", "20:1").replace("20:12:10", "20:12:30") + END, True)
        r, = self.store.list()
        self.assertEqual(r["end"] - r["start"], 28 * 60e3)

    def test_restart_does_not_end_the_previous_raid(self):
        feed(self.store, RAID, True)
        feed(self.store, line("23:00:00", "SelectProfile ProfileId:abc AccountId:1"), True)
        self.assertIsNone(self.store.list()[0]["end"])

    def test_match_over_notification(self):
        text = '2026-12-28 20:25:00.000 +01:00|0.16|Info|push-notifications|Got notification | UserMatchOver\n{\n  "location": "bigmap",\n  "shortId": "ABC123"\n}\n'
        self.assertEqual(LogWatcher._parse_match_over(text), [("2026-12-28 20:25:00", "end", {"short": "ABC123"})])

    def test_shots_go_to_their_raid_in_any_order(self):
        at = lambda t: _ms("2026-12-28 " + t)
        self.store.add_shots([("b", at("20:20:00"), [3, 0, 4]), ("a", at("20:10:00"), [0, 0, 0]), ("later", at("22:30:00"), [9, 9, 9])])
        feed(self.store, RAID + END, True)
        loose, raid = self.store.list()
        self.assertEqual([p[1:] for p in raid["trail"]], [[0, 0, 0], [3, 0, 4]])
        self.assertTrue(loose["loose"])
        self.assertEqual(len(loose["trail"]), 1)

    def test_annotations_survive_and_delete_hides(self):
        feed(self.store, RAID + END, True)
        rid = self.store.list()[0]["id"]
        self.assertTrue(self.store.annotate(rid, {"result": "vivo", "note": "LEDX"}))
        self.assertFalse(self.store.annotate(rid, {"result": "otro"}))
        self.assertFalse(self.store.annotate("nope", {"result": "vivo"}))
        again = raids.RaidStore(self.path)
        feed(again, RAID + END, True)
        self.assertEqual((again.list()[0]["result"], again.list()[0]["note"]), ("vivo", "LEDX"))
        again.annotate(rid, {"deleted": True})
        feed(again, RAID + END, True)
        self.assertEqual(again.list(), [])
        self.assertTrue(again.annotate(rid, {"deleted": False}))   # Deshacer
        self.assertEqual(again.list()[0]["note"], "LEDX")

    def test_damaged_file_is_set_aside(self):
        with open(self.path, "w") as f:
            f.write("{nope")
        self.assertEqual(raids.RaidStore(self.path).list(), [])
        self.assertEqual(len(os.listdir(os.path.dirname(self.path))), 1)
        self.assertNotIn("i.json", os.listdir(os.path.dirname(self.path)))

    def test_shot_time_prefers_file_seconds_unless_copied(self):
        p = os.path.join(tempfile.mkdtemp(), "2026-12-28[20-10]_1.00, 2.00, 3.00_0.0, 0.0, 0.0, 1.0 (0).png")
        open(p, "w").close()
        named = time.mktime((2026, 12, 28, 20, 10, 0, 0, 0, -1))
        os.utime(p, (named + 25, named + 25))
        self.assertEqual(raids.shot_time(p), (named + 25) * 1000)
        os.utime(p, (named + 9999, named + 9999))
        self.assertEqual(raids.shot_time(p), named * 1000)


if __name__ == "__main__":
    unittest.main()
