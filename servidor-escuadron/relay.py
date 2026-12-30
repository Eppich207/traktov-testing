"""Servidor del modo escuadrón: pasa mensajes cifrados entre los miembros de una sala. Solo biblioteca estándar.

No sabe quién juega ni dónde está: los mensajes llegan cifrados con una clave que sale del código del escuadrón, y ese código
nunca se envía. No escribe nada en disco: guarda en memoria el último mensaje de cada uno mientras dura la sala.

  GET  /v1/<sala>?m=<miembro>   eventos en vivo: hola {members}, msg {m, d, age}, sale {m}
  POST /v1/<sala>?m=<miembro>   un mensaje (texto cifrado), solo para quien ya está escuchando en esa sala
  GET  /salud                   ok
"""
import json
import os
import queue
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

MAX_MEMBERS = 10          # por sala (un escuadrón son 5; el resto, para quien abre la app dos veces)
MAX_LISTENERS = 500       # en total
MAX_PER_IP = 15
MAX_BODY = 2048
BURST, WINDOW = 20, 10.0  # mensajes por miembro cada tantos segundos
PING = 15.0               # más corto que el corte por inactividad de Cloudflare (100 s)
GRACE = 45.0              # un corte más breve que esto no se anuncia como salida
ROOM_RE = re.compile(r"/v1/([0-9a-f]{32})")
MEMBER_RE = re.compile(r"[0-9a-f]{16}")
BLOB_RE = re.compile(rb"[A-Za-z0-9_-]+")


class Full(Exception):
    pass


class Hub:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.rooms = {}   # sala -> {miembro: {"q": cola o None, "d": último mensaje, "at": hora, "gone": hora, "sent": [horas]}}
        self.by_ip = {}

    def join(self, room, member, ip):
        with self.lock:
            if sum(self.by_ip.values()) >= MAX_LISTENERS or self.by_ip.get(ip, 0) >= MAX_PER_IP:
                raise Full
            members = self.rooms.setdefault(room, {})
            if member not in members and len(members) >= MAX_MEMBERS:
                raise Full
            me = members.setdefault(member, {"q": None, "d": None, "at": 0, "gone": None, "sent": []})
            if me["q"]:
                self._close(me["q"])   # la misma persona se conectó de nuevo: la conexión vieja se cierra
            q = queue.Queue(maxsize=200)
            me["q"], me["gone"] = q, None
            self.by_ip[ip] = self.by_ip.get(ip, 0) + 1
            now = self.clock()
            q.put(("hola", {"members": [{"m": k, "d": v["d"], "age": round((now - v["at"]) * 1000)}
                                        for k, v in members.items() if k != member and v["d"]]}))
            return q

    def leave(self, room, member, ip, q):
        with self.lock:
            self.by_ip[ip] -= 1
            if not self.by_ip[ip]:
                del self.by_ip[ip]
            me = self.rooms.get(room, {}).get(member)
            if me and me["q"] is q:
                me["q"], me["gone"] = None, self.clock()

    def send(self, room, member, blob):
        """Código HTTP de la respuesta."""
        with self.lock:
            members = self.rooms.get(room, {})
            me = members.get(member)
            if not me or not me["q"]:
                return 409
            now = self.clock()
            me["sent"] = [t for t in me["sent"] if now - t < WINDOW]
            if len(me["sent"]) >= BURST:
                return 429
            me["sent"].append(now)
            me["d"], me["at"] = blob, now
            self._tell(members, member, "msg", {"m": member, "d": blob, "age": 0})
            return 204

    def quit(self, room, member):
        """Salió a propósito: se avisa al momento."""
        with self.lock:
            self._remove(room, member)

    def sweep(self):
        with self.lock:
            now = self.clock()
            for room in list(self.rooms):
                for k, v in list(self.rooms[room].items()):
                    if v["gone"] is not None and now - v["gone"] > GRACE:
                        self._remove(room, k)

    def _remove(self, room, member):
        members = self.rooms.get(room, {})
        me = members.pop(member, None)
        if me and me["q"]:
            self._close(me["q"])
        if me:
            self._tell(members, member, "sale", {"m": member})
        if not members:
            self.rooms.pop(room, None)

    @staticmethod
    def _close(q):
        try:
            q.put_nowait(None)
        except queue.Full:       # nadie la está leyendo: se vacía para que quepa el aviso de cierre
            q.queue.clear()
            q.put_nowait(None)

    @staticmethod
    def _tell(members, sender, kind, data):
        for k, v in members.items():
            if k != sender and v["q"]:
                try:
                    v["q"].put_nowait((kind, data))
                except queue.Full:
                    pass   # conexión trabada: al volver a conectarse recibe lo último de todos


hub = Hub()


class Handler(BaseHTTPRequestHandler):
    timeout = 30
    server_version, sys_version = "escuadron", ""

    def log_message(self, fmt, *args):
        pass   # ni direcciones IP ni salas quedan en un registro

    def _ip(self):
        # Solo Caddy llega hasta aquí (docker-compose no publica este puerto) y él pone la dirección real.
        return self.headers.get("X-Real-Ip") or self.client_address[0]

    def _target(self):
        url = urlparse(self.path)
        room, member = ROOM_RE.fullmatch(url.path), (parse_qs(url.query).get("m") or [""])[0]
        return (room.group(1), member) if room and MEMBER_RE.fullmatch(member) else (None, None)

    def _answer(self, status, body=b""):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/salud":
            return self._answer(200, b"ok")
        room, member = self._target()
        if not room:
            return self._answer(404)
        ip = self._ip()
        try:
            q = hub.join(room, member, ip)
        except Full:
            return self._answer(503)
        try:
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            while True:
                try:
                    item = q.get(timeout=PING)
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                    continue
                if item is None:
                    return
                self.wfile.write(f"event: {item[0]}\ndata: {json.dumps(item[1])}\n\n".encode())
        except OSError:
            pass
        finally:
            hub.leave(room, member, ip, q)

    def do_POST(self):
        room, member = self._target()
        length = self.headers.get("Content-Length") or ""
        if not room or not length.isdigit() or int(length) > MAX_BODY:
            return self._answer(404 if not room else 413)
        body = self.rfile.read(int(length))
        if body == b"":
            hub.quit(room, member)
            return self._answer(204)
        if not BLOB_RE.fullmatch(body):
            return self._answer(400)
        self._answer(hub.send(room, member, body.decode()))


def sweeper():
    while True:
        time.sleep(5)
        hub.sweep()


def serve(host="0.0.0.0", port=8790):
    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    threading.Thread(target=sweeper, daemon=True).start()
    return server


if __name__ == "__main__":
    serve(port=int(os.environ.get("PORT", "8790"))).serve_forever()
