"""Servidor del modo escuadrón: python -m unittest discover tests"""
import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "servidor-escuadron"))
import relay  # noqa: E402

ROOM, A, B = "a" * 32, "1" * 16, "2" * 16


class HubTests(unittest.TestCase):
    def setUp(self):
        self.now = 100.0
        self.hub = relay.Hub(clock=lambda: self.now)

    def drain(self, q):
        out = []
        while not q.empty():
            out.append(q.get())
        return out

    def test_late_member_gets_last_message_with_its_age(self):
        self.hub.join(ROOM, A, "x")
        self.assertEqual(self.hub.send(ROOM, A, "uno"), 204)
        self.now += 5
        self.assertEqual(self.drain(self.hub.join(ROOM, B, "x")), [("hola", {"members": [{"m": A, "d": "uno", "age": 5000}]})])

    def test_messages_stay_in_the_room_and_skip_the_sender(self):
        a, b, c = self.hub.join(ROOM, A, "x"), self.hub.join(ROOM, B, "x"), self.hub.join("b" * 32, B, "x")
        for q in (a, b, c):
            self.drain(q)
        self.hub.send(ROOM, A, "z")
        self.assertEqual([self.drain(q) for q in (a, b, c)], [[], [("msg", {"m": A, "d": "z", "age": 0})], []])

    def test_outsider_cannot_send(self):
        self.assertEqual(self.hub.send(ROOM, A, "z"), 409)

    def test_rate_limit(self):
        self.hub.join(ROOM, A, "x")
        self.assertEqual([self.hub.send(ROOM, A, "z") for _ in range(relay.BURST + 1)][-1], 429)
        self.now += relay.WINDOW + 1
        self.assertEqual(self.hub.send(ROOM, A, "z"), 204)

    def test_short_drop_is_silent_and_long_one_is_announced(self):
        a, b = self.hub.join(ROOM, A, "x"), self.hub.join(ROOM, B, "x")
        self.drain(b)
        self.hub.leave(ROOM, A, "x", a)
        self.hub.sweep()
        self.assertEqual(self.drain(b), [])
        self.now += relay.GRACE + 1
        self.hub.sweep()
        self.assertEqual(self.drain(b), [("sale", {"m": A})])

    def test_reconnecting_closes_the_old_connection_only(self):
        old = self.hub.join(ROOM, A, "x")
        self.drain(old)
        self.hub.join(ROOM, A, "x")
        self.assertEqual(self.drain(old), [None])
        self.hub.leave(ROOM, A, "x", old)
        self.assertEqual(self.hub.send(ROOM, A, "z"), 204)

    def test_limits_and_cleanup(self):
        qs = [self.hub.join(ROOM, f"{i:016x}", str(i)) for i in range(relay.MAX_MEMBERS)]
        with self.assertRaises(relay.Full):
            self.hub.join(ROOM, "f" * 16, "z")
        for i, q in enumerate(qs):
            self.hub.quit(ROOM, f"{i:016x}")
            self.hub.leave(ROOM, f"{i:016x}", str(i), q)
        self.assertEqual((self.hub.rooms, self.hub.by_ip), ({}, {}))


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = relay.serve("127.0.0.1", 0)
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def post(self, member, body, room=ROOM):
        try:
            return urllib.request.urlopen(urllib.request.Request(f"{self.url}/v1/{room}?m={member}", data=body), timeout=5).status
        except urllib.error.HTTPError as exc:
            return exc.code

    def event(self, stream):
        kind = data = None
        for raw in stream:
            text = raw.decode().strip()
            if text.startswith("event:"):
                kind = text[7:]
            elif text.startswith("data:"):
                data = json.loads(text[6:])
            elif not text and kind:
                return kind, data

    def test_round_trip(self):
        with urllib.request.urlopen(f"{self.url}/v1/{ROOM}?m={A}", timeout=5) as a, urllib.request.urlopen(f"{self.url}/v1/{ROOM}?m={B}", timeout=5) as b:
            self.assertEqual(a.headers["Access-Control-Allow-Origin"], "*")
            self.assertEqual(self.event(a)[0], "hola")
            self.assertEqual(self.event(b)[0], "hola")
            self.assertEqual(self.post(A, b"abc_-9"), 204)
            self.assertEqual(self.event(b), ("msg", {"m": A, "d": "abc_-9", "age": 0}))
            self.assertEqual(self.post(A, b""), 204)
            self.assertEqual(self.event(b), ("sale", {"m": A}))

    def test_rejects(self):
        self.assertEqual(self.post(A, b"x", room="zz"), 404)
        self.assertEqual(self.post("no", b"x"), 404)
        self.assertEqual(self.post(A, b"<script>"), 400)
        self.assertEqual(self.post(A, b"x" * (relay.MAX_BODY + 1)), 413)


if __name__ == "__main__":
    unittest.main()
