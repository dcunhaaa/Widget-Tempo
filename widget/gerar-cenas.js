/* Pinta com o motor da app (cena.js) os cenários do widget: 7 estados do tempo x 24 horas.
   Cada píxel guarda o número do tom (x20); a cor é aplicada no telemóvel.  
   node gerar-cenas.js cenas.json && python3 cenas-para-png.py cenas.json */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), raiz = path.join(__dirname, '..');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const f of ['config.js', 'cena.js']) await p.addScriptTag({ path: path.join(raiz, f) });
  const r = await p.evaluate(() => {
    const { Cena: M, rampa, TONS } = Cena, m = new M(320, 220), v = document.createElement('canvas'); v.width = 320; v.height = 220; const x = v.getContext('2d', { willReadFrequently: true }), cinza = Array.from({ length: TONS }, (_, i) => [i * 20, i * 20, i * 20]), out = {};
    const T = { limpo: { nuvens: .1 }, nuvens: { nuvens: .5 }, coberto: { nuvens: .95 }, chuva: { nuvens: .95, chuva: .5 }, temporal: { nuvens: 1, chuva: 1, vento: 25 }, nevoeiro: { nuvens: .5, nevoeiro: .85 }, neve: { nuvens: .85, neve: .7, manto: .75, cume: 1 } };
    for (const k in T) for (let h = 0; h < 24; h++) { m.desl = 40; m.render(x, { h, nascer: 7, por: 19, vento: 8, t: 20, lume: .6, semLua: 1, rampa: cinza, ...T[k] }); const d = x.getImageData(0, 0, 320, 220).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(d[i]); out[k + '_' + h] = btoa(s); }
    return { out, cores: CONFIG.cores.map(c => ({ nome: c.nome, tons: rampa(c, TONS).map(([a, b, c]) => a << 16 | b << 8 | c) })) };
  });
  fs.writeFileSync(path.join(__dirname, 'assets/cores.json'), JSON.stringify(r.cores)); fs.writeFileSync(process.argv[2], JSON.stringify(r.out)); await b.close();
})();
