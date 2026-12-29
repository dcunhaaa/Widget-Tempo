"""Converte o cenas.json de gerar-cenas.js nos PNG usados pelo widget (precisa de Pillow)."""
import base64, json, pathlib, sys
from PIL import Image
pasta = pathlib.Path(__file__).parent / "assets" / "c"
for nome, dados in json.load(open(sys.argv[1])).items():
    Image.frombytes("L", (320, 220), base64.b64decode(dados)).save(pasta / f"{nome}.png", optimize=True)
