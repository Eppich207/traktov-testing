"""Configuración y carpetas de la app (en %LOCALAPPDATA%\\Traktov)."""
import ctypes
import json
import os
import re
import secrets
import sys
import uuid

_BASE = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
APP_DIR = os.path.join(_BASE, "Traktov")
# Si existe la carpeta de un nombre anterior, se reutiliza (progreso, configuración, caché de ítems, perfil de la ventana).
# Si no se puede mover porque la versión vieja sigue abierta, se sigue usando donde está: nunca se parte de cero.
for _old in ("Bitacora", "TarkovTracker"):
    _old_dir = os.path.join(_BASE, _old)
    if not os.path.exists(APP_DIR) and os.path.isdir(_old_dir):
        try:
            os.rename(_old_dir, APP_DIR)
        except OSError:
            APP_DIR = _old_dir
        break
os.makedirs(APP_DIR, exist_ok=True)
CONFIG_PATH = os.path.join(APP_DIR, "config.json")

DEFAULTS = {"shotsDir": "", "mode": "regular"}


def documents_dir():
    """Carpeta Documentos real (también si está redirigida a OneDrive)."""
    try:
        class GUID(ctypes.Structure):
            _fields_ = [("d1", ctypes.c_ulong), ("d2", ctypes.c_ushort), ("d3", ctypes.c_ushort), ("d4", ctypes.c_ubyte * 8)]
        g = uuid.UUID("{FDD39AD0-238F-46AF-ADB4-6C85480369C7}")
        guid = GUID(g.fields[0], g.fields[1], g.fields[2], (ctypes.c_ubyte * 8)(*g.bytes[8:]))
        path = ctypes.c_wchar_p()
        if ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, None, ctypes.byref(path)) == 0:
            result = path.value
            ctypes.windll.ole32.CoTaskMemFree(path)
            return result
    except (AttributeError, OSError):
        pass
    return os.path.join(os.path.expanduser("~"), "Documents")


def default_shots_dir():
    return os.path.join(documents_dir(), "Escape From Tarkov", "Screenshots")


def maps3d_dir():
    """Carpeta con los datos de los mapas 3D: junto al ejecutable o en la carpeta de más arriba.
    None si no está (queda entonces el plano abstracto)."""
    base = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else os.path.dirname(__file__)))
    for d in (base, os.path.dirname(base)):
        full = os.path.join(d, "mapa3d", "datos")
        if os.path.isdir(full):
            return full
    return None


def load():
    cfg = dict(DEFAULTS)
    try:
        with open(CONFIG_PATH, encoding="utf-8") as f:
            cfg.update(json.load(f))
    except (OSError, ValueError):
        pass
    return cfg


def save(cfg):
    global _lang, _squad
    _lang, _squad = cfg.get("lang"), squad_url(cfg.get("squadServer")) or SQUAD_SERVER
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)


_lang = None


def tr(es, en):
    """Texto en el idioma elegido en la app (antes de abrirla por primera vez, el de Windows)."""
    global _lang
    if _lang is None:
        _lang = load().get("lang")
    if not _lang:
        try:
            _lang = "es" if ctypes.windll.kernel32.GetUserDefaultUILanguage() & 0x3FF == 0x0A else "en"
        except AttributeError:
            _lang = "es"
    return en if _lang == "en" else es


# Servidor del modo escuadrón (carpeta servidor-escuadron). Solo se usa si el jugador entra a un escuadrón.
SQUAD_SERVER = "https://traktov.eppich.nl"
SQUAD_RE = re.compile(r"https://[a-z0-9.-]+(:\d+)?|http://(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?")
_squad = None


def squad_url(text):
    """Dirección de un servidor de escuadrón, sin ruta. Vacía: el de siempre. None si no sirve (sin https solo vale en la red de casa)."""
    text = str(text or "").strip().lower().rstrip("/")
    if not text:
        return ""
    text = text if "://" in text else "https://" + text
    return text if SQUAD_RE.fullmatch(text) else None


def squad_server():
    """La página solo puede conectarse a este servidor: va en la política de contenido."""
    global _squad
    if _squad is None:
        _squad = squad_url(load().get("squadServer")) or SQUAD_SERVER
    return _squad


def phone_key():
    """Clave que va en el QR del celular: sin ella, nadie más de la red puede ver ni tocar Traktov."""
    cfg = load()
    if not cfg.get("phoneKey"):
        cfg["phoneKey"] = secrets.token_urlsafe(12)
        save(cfg)
    return cfg["phoneKey"]


def shots_dir(cfg):
    """Carpeta de capturas en uso: la elegida o, si no hay o ya no existe, la de Documentos."""
    chosen = cfg.get("shotsDir")
    return chosen if chosen and os.path.isdir(chosen) else default_shots_dir()
