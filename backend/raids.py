"""Historial de incursiones: cuándo empezó y terminó cada una (de los registros) y por dónde pasaste (de las capturas).

Se guarda en incursiones.json, así que sigue ahí aunque el juego borre sus registros o tú tus capturas. Las capturas
no se asignan a una incursión al guardarlas, sino al mostrarlas (por la hora): da igual qué se lea primero."""
import bisect
import json
import os
import re
import threading
import time

from . import config

PATH = os.path.join(config.APP_DIR, "incursiones.json")
MAX_RAIDS = 400
MAX_SHOTS = 5000
MAX_RAID_MS = 2 * 3600e3      # más tarde que esto, la captura es de otra partida (lo mismo que js/app.js: mapaViejo)
LOOSE_GAP_MS = 40 * 60e3      # capturas sin registro: una pausa más larga separa dos incursiones
RESULTS = ("", "vivo", "muerto")
NAME_TIME_RE = re.compile(r"(\d{4}-\d{2}-\d{2})\[(\d{2}-\d{2})\]")
FIELDS = ("result", "note", "map", "deleted")


def shot_time(path):
    """Cuándo se sacó una captura (ms). La fecha del archivo trae los segundos; si no calza con la del nombre
    (el archivo se copió o se movió), vale la del nombre, que llega hasta el minuto."""
    try:
        written = os.stat(path).st_mtime * 1000
    except OSError:
        written = time.time() * 1000
    m = NAME_TIME_RE.search(os.path.basename(path))
    try:
        named = time.mktime(time.strptime(" ".join(m.groups()), "%Y-%m-%d %H-%M")) * 1000
    except (AttributeError, ValueError, OverflowError):
        return written
    return written if -60e3 <= written - named <= 180e3 else named


class RaidStore:
    def __init__(self, path=PATH, on_change=None):
        self.path = path
        self.on_change = on_change
        self._lock = threading.RLock()
        self._raids = {}    # id -> {id, load, start, end, map, mode, short, online}: sale de los registros
        self._shots = {}    # nombre de la captura -> [hora, x, y, z]
        self._notes = {}    # id -> lo que anotó el jugador: {result, note, map, deleted}
        self._cur = None    # incursión en curso mientras se leen los registros
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
            self._raids = {r["id"]: r for r in data.get("raids", [])}
            self._shots = dict(data.get("shots", {}))
            self._notes = dict(data.get("notes", {}))
        except FileNotFoundError:
            pass
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            # Archivo dañado: se aparta en vez de pisarlo.
            try:
                os.replace(path, path + ".dañado")
            except OSError:
                pass

    # ------------------------------------------------------------ registros del juego
    def feed(self, events):
        """Eventos de los registros en orden: (hora en ms, tipo, datos). Releer los mismos registros no cambia nada."""
        with self._lock:
            before = json.dumps(self._raids, sort_keys=True)
            for at, kind, data in events:
                if at is not None:
                    self._event(at, kind, data)
            for old in sorted(self._raids.values(), key=lambda r: r["load"])[:-MAX_RAIDS]:
                del self._raids[old["id"]]
            changed = json.dumps(self._raids, sort_keys=True) != before
            if changed:
                self._save()
        if changed:
            self._changed()

    def _event(self, at, kind, data):
        cur = self._cur
        if kind == "session":          # el juego se abrió de nuevo: lo que venga no cierra la incursión anterior
            self._cur = None
        elif kind == "load":
            rid = str(int(at))
            self._cur = self._raids.setdefault(rid, {"id": rid, "load": at, "start": None, "end": None, "map": None,
                                                     "mode": None, "short": None, "online": None})
            self._cur.update(map=data["map"], mode=data.get("mode"))
        elif kind == "create":
            same = next((r for r in self._raids.values() if data.get("short") and r["short"] == data["short"] and r is not cur), None)
            if same:                   # volvió a entrar a la misma incursión (se cayó el juego o la conexión)
                if cur and not cur["start"]:
                    self._raids.pop(cur["id"], None)
                same["end"] = None
                self._cur = same
                return
            if not cur or (cur["start"] and cur["short"] != data.get("short")):   # (ya empezada con el mismo código: es una relectura)
                self._event(at, "load", data)
                cur = self._cur
            cur.update(map=cur["map"] or data["map"], short=data.get("short"), online=data.get("online"))
        elif cur is None:
            return
        elif kind == "start":
            cur["start"] = cur["start"] or at
        elif kind == "cancel":
            if not cur["start"]:
                self._raids.pop(cur["id"], None)
            self._cur = None
        elif kind == "end" and cur["start"]:
            if not data.get("short") or not cur["short"] or data["short"] == cur["short"]:
                cur["end"] = at
                self._cur = None

    # ------------------------------------------------------------ capturas
    def add_shots(self, shots):
        """shots: [(nombre, hora en ms, [x, y, z])]"""
        with self._lock:
            fresh = [s for s in shots if s[0] not in self._shots]
            for name, at, pos in fresh:
                self._shots[name] = [round(at), *pos]
            for name in sorted(self._shots, key=lambda n: self._shots[n][0])[:-MAX_SHOTS]:
                del self._shots[name]
            if fresh:
                self._save()
        if fresh:
            self._changed()

    # ------------------------------------------------------------ lo que ve la app
    def list(self):
        """Incursiones de la más nueva a la más vieja, cada una con su recorrido: [[hora, x, y, z], …]"""
        with self._lock:
            raids = [dict(r, trail=[]) for r in sorted(self._raids.values(), key=lambda r: r["load"])]
            loads = [r["load"] for r in raids]
            loose = []
            for name, shot in sorted(self._shots.items(), key=lambda kv: (kv[1][0], kv[0])):
                at = shot[0]
                i = bisect.bisect_right(loads, at) - 1
                r = raids[i] if i >= 0 else None
                if r and at - r["load"] < MAX_RAID_MS and (not r["end"] or at <= r["end"] + 60e3):
                    r["trail"].append(shot)
                    continue
                last = loose[-1] if loose else None
                if not last or at - last["trail"][-1][0] > LOOSE_GAP_MS:
                    last = {"id": f"s{at}", "load": at, "start": at, "end": None, "map": None, "mode": None, "short": None,
                            "online": None, "loose": True, "trail": []}
                    loose.append(last)
                last["trail"].append(shot)
            out = []
            for r in raids + loose:
                note = self._notes.get(r["id"], {})
                if note.get("deleted") or not (r["start"] or r["trail"]):
                    continue
                r.update(result=note.get("result", ""), note=note.get("note", ""), map=r["map"] or note.get("map"))
                out.append(r)
            return sorted(out, key=lambda r: -r["load"])

    def annotate(self, rid, changes):
        """Resultado, nota o mapa (si el registro no lo dijo) que pone el jugador; deleted la saca del historial."""
        with self._lock:
            if rid not in self._notes and not any(r["id"] == rid for r in self.list()):
                return False
            note = dict(self._notes.get(rid, {}))
            for k in FIELDS:
                if k in changes:
                    note[k] = changes[k]
            if note.get("result", "") not in RESULTS:
                return False
            note["note"] = str(note.get("note") or "")[:300]
            self._notes[rid] = {k: v for k, v in note.items() if v}
            self._save()
        self._changed()
        return True

    def _save(self):
        data = {"raids": list(self._raids.values()), "shots": self._shots, "notes": self._notes}
        try:
            with open(self.path + ".tmp", "w", encoding="utf-8") as f:
                json.dump(data, f)
            os.replace(self.path + ".tmp", self.path)
        except OSError as exc:
            print(f"No pude guardar el historial de incursiones: {exc}")

    def _changed(self):
        if self.on_change:
            self.on_change()


def _publish():
    from .events import bus
    bus.publish("raids", {"time": time.time() * 1000})


store = RaidStore(on_change=_publish)
