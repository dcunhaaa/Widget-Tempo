# Tempo na Covilhã

PWA que mostra a previsão do dia, hora a hora, numa vila de serra em pixel art monocromática.
HTML, CSS e JavaScript simples, sem dependências nem compilação.

- `config.js`: localidade, cores e resolução da cena
- `cena.js`: motor da cena (canvas, luz, meteorologia, dithering)
- `app.js`: previsão, textos, slider e cópia guardada
- `sw.js`: abertura sem internet

## Widget para Android

`widget-tempo.apk` põe no ecrã principal o tempo atual e, ao tocar, abre a PWA. O código está em `widget/` (Java, sem bibliotecas);
`widget/build.sh` compila-o e `widget/gerar-cenas.js` volta a pintar os cenários a partir de `cena.js`.

## Experimentar

Para experimentar localmente: `python3 -m http.server` e abrir `http://localhost:8000`.

Dados: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Tipo de letra: Jersey 15 (OFL, em `tipos/OFL.txt`).
