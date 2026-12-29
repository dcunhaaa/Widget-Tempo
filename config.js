/* Tudo o que é fácil de mudar está aqui. */
const CONFIG = {
  local: { nome: 'Covilhã', lat: 40.2806, lon: -7.5044, fuso: 'Europe/Lisbon' },
  cume: { lat: 40.3218, lon: -7.6131 }, // Torre: decide se há neve nas serras ao fundo
  larguraCena: 195,                     // píxeis da cena na horizontal (aproximado)
  // Cada cor é um matiz (0-360) e um croma (0 = cinzento). O botão da cor percorre esta lista.
  cores: [
    { nome: 'azul', matiz: 250, croma: .1 },
    { nome: 'verde', matiz: 155, croma: .09 },
    { nome: 'sépia', matiz: 65, croma: .075 },
    { nome: 'barro', matiz: 35, croma: .1 },
    { nome: 'violeta', matiz: 305, croma: .1 },
    { nome: 'cinzento', matiz: 0, croma: 0 }
  ]
};
