"""Servidor del escuadrón en la configuración: python -m unittest discover tests"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("LOCALAPPDATA", tempfile.mkdtemp())   # no tocar la configuración de verdad

from backend import config                        # noqa: E402


class SquadServerTests(unittest.TestCase):
    def test_accepts_https_and_home_network(self):
        for text, want in [("", ""), ("Squad.Example.com/", "https://squad.example.com"), ("http://192.168.1.5:8790", "http://192.168.1.5:8790")]:
            self.assertEqual(config.squad_url(text), want)

    def test_rejects_what_could_break_the_policy(self):
        for text in ("http://example.com", "https://a.com; script-src *", "https://a.com/x", "https://a.com https://b.com", "javascript://x"):
            self.assertIsNone(config.squad_url(text))

    def test_saving_never_falls_back_to_the_default(self):
        """Guardar borra el archivo un instante: quien pregunta justo ahí no puede quedarse con el servidor de siempre."""
        path, config.CONFIG_PATH = config.CONFIG_PATH, os.path.join(tempfile.mkdtemp(), "c.json")
        try:
            config.save({"squadServer": "https://mio.example"})
            open(config.CONFIG_PATH, "w").close()
            self.assertEqual(config.squad_server(), "https://mio.example")
            config.save({})
            self.assertEqual(config.squad_server(), config.SQUAD_SERVER)
        finally:
            config.CONFIG_PATH = path


if __name__ == "__main__":
    unittest.main()
