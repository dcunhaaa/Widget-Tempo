# Tempo na Covilhã

PWA que mostra a previsão do dia, hora a hora, numa vila de serra em pixel art monocromática.
HTML, CSS e JavaScript simples, sem dependências nem compilação.

- `config.js`: localidade, cores e resolução da cena
- `cena.js`: motor da cena (canvas, luz, meteorologia, dithering)
- `app.js`: previsão, textos, slider e cópia guardada
- `sw.js`: abertura sem internet

Para experimentar localmente: `python3 -m http.server` e abrir `http://localhost:8000`.

Dados: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Tipo de letra: Jersey 15 (OFL, em `tipos/OFL.txt`).
