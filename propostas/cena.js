/* Motor da cena: pinta uma aldeia de serra em pixel art monocromática.
   1) mapas estáticos (albedo, profundidade, orientação, neve, janelas)
   2) por fotograma: luz da hora + meteorologia -> luminância 0..1
   3) dithering para N tons de uma só cor.                              */
(() => {
'use strict';
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = (x, y, s = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v); };
const fbm = (x, y, s, o = 4) => { let a = .5, r = 0, n = 0; while (o--) { r += a * noise(x, y, s + o); n += a; a *= .5; x *= 2; y *= 2; } return r / n; };
const ridged = (x, y, s) => { let a = .5, r = 0; for (let o = 0; o < 4; o++) { r += a * (1 - Math.abs(2 * noise(x, y, s + o) - 1)); a *= .5; x *= 2.05; y *= 2.05; } return r; };

/* ---------- cor: rampa de um só matiz, em OKLCH ---------- */
function oklch(L, C, H) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map(v => Math.round(255 * cl(v <= .0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - .055)));
}
const rampa = (cor, n) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return oklch(mix(cor.escuro ?? .19, cor.claro ?? .96, t), cor.croma * (.55 + .45 * Math.sin(Math.PI * (.15 + .7 * t))) * (1 - .45 * t), cor.matiz); });

/* ---------- matrizes de dithering ---------- */
const bayer = n => { let m = [[0]]; while (m.length < n) { const k = m.length, r = []; for (let y = 0; y < 2 * k; y++) { r[y] = []; for (let x = 0; x < 2 * k; x++) r[y][x] = 4 * m[y % k][x % k] + [[0, 2], [3, 1]][y / k | 0][x / k | 0]; } m = r; } return m.map(r => r.map(v => (v + .5) / (n * n))); };
const B4 = bayer(4), B8 = bayer(8);

class Cena {
  constructor(W, H, est) {
    Object.assign(this, { W, H, est });
    const n = W * H, F = () => new Float32Array(n);
    this.alb = F(); this.dep = F().fill(2); this.nx = F(); this.up = F(); this.edge = F(); this.agua = new Uint8Array(n);
    this.win = new Uint8Array(n); this.L = F(); this.wins = []; this.fumo = []; this.r = rng(est.semente);
    this.thr = F(); this.img = new ImageData(W, H);
    this.off = (W - 160) >> 1;
    // textura de nuvens repetível
    const cw = this.cw = 256, ch = this.ch = 128; this.nuv = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const f = (X) => { const q = fbm(X / 30, y / 13, 77, 5), w = 1 - Math.abs(2 * noise(X / 13, y / 8, 91) - 1); return q * .78 + w * .22; };
      const k = sm(cw - 50, cw, x); this.nuv[y * cw + x] = mix(f(x), f(x - cw), k);
    }
    const rs = rng(5); this.estrelas = Array.from({ length: 95 }, () => ({ x: rs() * W | 0, y: rs() ** 1.4 * 100 | 0, b: rs(), f: rs() * 6 }));
    this.pingos = Array.from({ length: 170 }, () => ({ x: rs(), y: rs(), v: .7 + rs() * .6, z: rs() }));
    est.compor(this);
    this.tramas();
  }
  p(x, y, a, d, nx = 0, up = 0, e = 0) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.W || y >= this.H) return; const i = y * this.W + x;
    this.alb[i] = a; this.dep[i] = d; this.nx[i] = nx; this.up[i] = up; this.edge[i] = e; this.win[i] = 0; this.agua[i] = 0;
  }
  /* serra: crista + vincos que apanham a luz de um lado */
  serra(crista, { dep, alb, f = .05, k = 5, s = 1, neve = -99, tex = .1 }) {
    for (let x = 0; x < this.W; x++) {
      const r = crista(x - this.off);
      for (let y = Math.max(0, Math.floor(r)); y < this.H; y++) {
        const d = y - r, g = X => ridged((X + d * .35 * Math.sin(X * .06 + s)) * f, d * f * .42 + 3, s);
        const nx = cl((g(x - 1.2) - g(x + 1.2)) * k, -1, 1), t = noise(x * .6, y * .6, s + 9) - .5;
        const cap = y < neve + 16 * (g(x) - .5) + 5 * t ? 1 : 0;
        this.p(x, y, cap ? .95 : alb + tex * t * 2, dep, nx, cap ? 1 : .35 + .5 * t, 0);
      }
    }
  }
  pinheiro(x, y, h, dep, a = .2, nev = .85) {
    for (let j = 0; j < h; j++) {
      const t = j / h, c = 3 + h / 9 | 0, w = Math.max(0, (t * h * .30) * (.62 + .5 * ((j % c) / c)));
      for (let i = -Math.round(w); i <= Math.round(w); i++) { const e = i / (w + .6); this.p(x + i, y - h + j, a * (1.25 - .55 * ((j % c) / c)) + (hash(x + i, y + j) - .5) * .1, dep, e, (j % c) < c * .45 ? nev : .15); }
    }
    this.p(x, y, .08, dep); this.p(x, y + 1, .08, dep);
  }
  copa(x, y, R, dep, a = .34) {
    for (let j = 0; j < R; j++) this.p(x, y - j, .1, dep);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const q = Math.hypot(i, j * 1.12) + (noise((x + i) * .7, (y + j) * .7, 4) - .5) * 2.6; if (q > R) continue;
      const g = noise((x + i) * .55, (y + j) * .55, 8); this.p(x + i, y - R - 1 + j, a * (.75 + .6 * g) * (1 - .3 * j / R), dep, i / R, j < 0 ? .75 * g + .2 : .1);
    }
  }
  janela(x, y, w, h, dep) {
    const r = this.r, id = this.wins.length + 1; if (id > 250) return;
    // acende ao cair da noite, apaga-se à hora de dormir; algumas de madrugada
    this.wins.push({ x: x + w / 2 - .5, y: y + h / 2 - .5, on: r() * 1.3 - .35, off: 21.3 + r() * 3.4, m: r() < .45 ? 5.6 + r() * 1.6 : 99, sempre: r() < .06, f: r() * 9 });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { this.p(x + i, y + j, .1, dep, 0, 0); const X = x + i | 0, Y = y + j | 0; if (X >= 0 && X < this.W && Y >= 0 && Y < this.H) this.win[Y * this.W + X] = id; }
  }
  /* casa a 3/4: empena à esquerda (ou direita, se inv) e telhado corrido */
  casa(x, y, w, d, h, dep, o = {}) {
    const inv = o.inv, X = i => inv ? x + w + d - 1 - i : x + i, s = inv ? 1 : -1, r = Math.round(w * (o.t ?? .5)), wall = o.a ?? .8, tel = o.tel ?? .36, W = w + d;
    const P = (i, yy, a, nx, up, e) => this.p(X(i), yy, a, dep, nx, up, e);
    for (let j = 0; j < h; j++) for (let i = 0; i < W; i++) { // paredes
      const front = i < w, yy = y - j, q = hash(X(i), yy, 3), pedra = o.pedra ? ((yy + (i / 3 | 0)) % 3 === 0 || q < .2 ? -.2 : q > .8 ? .1 : 0) : q < .06 ? -.12 : 0;
      P(i, yy, (front ? wall : wall * .78) + pedra - (j < 1 ? .2 : 0) - (!front && j >= h - 1 ? .25 : 0), front ? s : -s * .7, 0, i === 0 || i === W - 1 ? .7 : 0);
    }
    for (let j = 0; j <= r; j++) { // empena
      const m = w / 2 * (j / r); for (let i = Math.floor(m); i < Math.ceil(w - m); i++) P(i, y - h - j, wall, s, 0, 0);
    }
    for (let j = 0; j <= r + 1; j++) { // telhado
      const t = j / (r + 1), l = w - w / 2 * t; 
      for (let i = Math.round(l); i <= Math.round(l + d); i++) { const yy = y - h - j + 1, telha = ((i + (j >> 1)) % 3 === 0 ? -.09 : 0) + (j % 2 ? .06 : -.03); P(i, yy, tel + telha + (hash(X(i), yy) - .5) * .1, -s * .8, 1, j === r + 1 || j === 0 || i === Math.round(l + d) ? 1 : 0); }
      P(Math.round(w / 2 * t) - 1, y - h - j + 1, tel * .8, s, 1, 1);
    }
    const jw = o.jw ?? (h > 8 ? 2 : 2), jh = o.jh ?? (h > 8 ? 3 : 2), andar = h > 13 ? 2 : 1, ph = Math.max(3, Math.min(6, h * .55 | 0));
    const jx = (i, yy) => this.janela(inv ? X(i) - jw + 1 : X(i), yy, jw, jh, dep);
    for (let a = 0; a < andar; a++) {
      const yy = y - h + 2 + a * (h / 2 | 0);
      for (let i = w + 2; i + jw < W; i += jw + 3) if (this.r() < .86) jx(i, yy);
      if (w >= 9) { jx(2, yy); jx(w - 2 - jw, yy); } else if (a || h > 6) jx(w / 2 - jw / 2 | 0, yy);
    }
    if (r >= 5) jx(w / 2 - 1 | 0, y - h - (r / 3 | 0));
    const pw = h > 9 ? 3 : 2, pi = w + d / 2 - 1 | 0; if (h > 6) for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) P(pi + i, y - j, .14, 0, 0, .3); // porta
    if (o.ch !== 0) { const cx = Math.round(w / 2 + d * (o.cx ?? .7)), cy = y - h - r, hh = h > 9 ? 5 : 3, cw = h > 9 ? 3 : 2; for (let j = -2; j < hh; j++) for (let i = 0; i < cw; i++) P(cx + i, cy - j, j === hh - 1 ? .3 : .68 - .2 * (i / cw), i ? -s : s, j === hh - 1 ? 1 : 0, 0); this.fumo.push({ x: X(cx + (cw >> 1)), y: cy - hh, dep, f: this.r() }); }
  }
  igreja(x, y, k, dep) {
    const w = Math.round(9 * k), h = Math.round(27 * k), r = this.r; this.casa(x + w - 1, y, Math.round(8 * k), Math.round(17 * k), Math.round(11 * k), dep, { ch: 0, a: .9 });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y - j, (i < w * .6 ? .92 : .68) - (j === Math.round(h * .62) || j === h - 1 ? .35 : 0) - (hash(i, j) < .07 ? .12 : 0), dep, i < w * .6 ? -1 : .8, 0, i === 0 || i === w - 1 ? .6 : 0);
    const g = Math.round(11 * k); for (let j = 0; j < g; j++) { const m = (w / 2 + 1) * (1 - j / g); for (let i = Math.round(-m); i <= Math.round(m) - (w % 2 ? 0 : 1); i++) this.p(x + (w >> 1) + i, y - h - j, .32 + (j % 2) * .06, dep, i / m, 1, Math.abs(i) >= m - 1 ? 1 : 0); }
    for (let j = 0; j < 5; j++) this.p(x + (w >> 1), y - h - g - j + 1, .1, dep, 0, 0, 1); this.p(x + (w >> 1) - 1, y - h - g - 2, .1, dep, 0, 0, 1); this.p(x + (w >> 1) + 1, y - h - g - 2, .1, dep, 0, 0, 1);
    this.janela(x + (w >> 1) - 1, y - Math.round(h * .85), 3, 4, dep); this.janela(x + (w >> 1), y - Math.round(h * .42), 2, 3, dep);
    for (let j = 0; j < 5 * k; j++) for (let i = -1; i < 2; i++) this.p(x + (w >> 1) + i, y - j, .12, dep);
  }
  candeeiro(x, y, dep) { for (let j = 0; j < 9; j++) this.p(x, y - j, .1, dep, 0, 0, .5); this.janela(x - 1, y - 11, 3, 2, dep); Object.assign(this.wins[this.wins.length - 1], { on: -.2, off: 99, m: -1, rua: 1 }); }
  muro(x0, x1, y, dep) { for (let x = x0; x < x1; x++) for (let j = 0; j < 4; j++) { const yy = Math.round(y + 1.5 * Math.sin(x * .07)) - j; this.p(x, yy, ((x + (j >> 1) * 2) % 4 === 0 || j === 0 ? .3 : .6) + hash(x, j) * .12, dep, 0, j === 3 ? 1 : 0, 0); } }

  /* limiares por píxel: cada estilo tem a sua trama */
  tramas() {
    const { W, H, est } = this;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, d = this.dep[i]; let t;
      if (est.trama === 'gravura') {
        const tri = v => { v = ((v % 1) + 1) % 1; return Math.abs(2 * v - 1); }, j = hash(x, y, 6);
        if (d > 1.5) t = tri((y + 1.2 * Math.sin(x * .05 + y * .3)) / 4) * .8 + j * .2;             // céu: linhas horizontais
        else if (d > .3) t = tri((this.nx[i] > 0 ? x + y : x * .9 - y) / 4) * .68 + B4[y & 3][x & 3] * .32; // serras: tracejado que segue a encosta
        else t = B4[y & 3][x & 3];
      } else t = est.trama === 'fina' ? B8[y & 7][x & 7] : B4[y & 3][x & 3];
      this.thr[i] = t;
    }
  }

  render(ctx, S) {
    const { W, H, L, est } = this, t = S.t || 0, h = S.h, nas = S.nascer ?? 7.2, por = S.por ?? 18.6;
    const noon = (nas + por) / 2, half = (por - nas) / 2, u = (h - noon) / half; // -1 nascer … 1 pôr
    const elev = Math.cos(cl(u, -2, 2) * Math.PI / 2), dia = sm(-.22, .30, elev), dc = sm(-.36, .1, elev), cre = Math.exp(-((elev - .06) ** 2) / .035);
    const nu = cl(S.nuvens), ch = cl(S.chuva), nv = cl(S.neve), fg = cl(S.nevoeiro), manto = cl(S.manto ?? nv), vento = S.vento ?? 8;
    const cob = Math.max(nu, ch * .95, nv * .85, fg * .6), sombrio = sm(.55, 1, cob);
    const cz = est.ceu ?? 1, topo = mix(mix(.04, mix(.6, .3, cre * .8) * cz, dc), mix(.1, .5 - .14 * ch - .08 * nv, dia), sombrio), hor = mix(mix(.27, mix(.97 * cz, .95, cre), dc), mix(.24, .76 - .16 * ch - .1 * nv, dia), sombrio);
    const hy = est.horizonte;
    // astros
    const sx = this.off + 80 + u * 62, sy = hy - 8 - elev * (hy - 26), un = ((h - por + 24) % 24) / (24 - 2 * half), mx = this.off + 18 + un * 124, my = hy - 8 - Math.sin(un * Math.PI) * (hy - 26), lua = 1 - sm(-.12, .12, elev), fase = S.fase ?? .35;
    const vis = 1 - sm(.5, .85, cob);
    // céu
    const nd = this.cw, drift = t * (.35 + vento * .035) + h * 9;
    const nuvem = (x, y, dx, dy) => this.nuv[(((y + dy) % this.ch + this.ch) % this.ch) * nd + ((Math.floor(x + dx) % nd) + nd) % nd];
    const lim = mix(.86, .28, Math.min(1, cob) ** .8), corN = mix(.2, 1.02 - .4 * sombrio - .12 * ch, dia), somN = mix(.09, .6 - .24 * sombrio, dia);
    for (let y = 0; y < H; y++) {
      const g = cl(y / hy); const base = mix(topo, hor, g ** 1.25);
      for (let x = 0; x < W; x++) {
        const i = y * W + x; if (this.dep[i] < 1.5) continue;
        let v = base;
        if (elev > -.3) { const d = Math.hypot(x - sx, y - sy); v += vis * sm(-.3, .05, elev) * (.5 * Math.exp(-d / (13 + 16 * cre))); if (d < 9.4 && vis > 0) v = mix(v, d < 7.6 ? 1.35 : v - (est.aro ?? .1), vis); else if (est.raios && d > 11 && d < 19) { const q = Math.atan2(y - sy, x - sx) / Math.PI * 8, l = Math.abs(q - Math.round(q)); if (l * d < 1.5) v = mix(v, v - .6, vis * sm(-.05, .15, elev)); } }
        if (lua > 0) { const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy); v += lua * vis * .26 * Math.exp(-d / 15); if (d < 7) { const lim = Math.sqrt(49 - dy * dy) * Math.cos(fase * 2 * Math.PI), lit = fase < .5 ? dx > lim : dx < -lim; v = mix(v, lit ? 1.02 - (noise(dx * .5 + 9, dy * .5 + 9, 2) > .62 ? .3 : 0) : topo + .09, lua * vis); } }
        L[i] = v;
      }
    }
    if (lua > .05) for (const e of this.estrelas) { const i = e.y * W + e.x; if (this.dep[i] < 1.5 || Math.hypot(e.x - mx, e.y - my) < 10) continue; const b = lua * (1 - sm(.35, .9, cob)) * (S.calmo ? 1 : .72 + .28 * Math.sin(t * 1.6 + e.f)); L[i] += b * (.4 + e.b * .7); if (e.b > .9) for (const k of [-1, 1, -W, W]) if (L[i + k] !== undefined && this.dep[i + k] > 1.5) L[i + k] += b * .28; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (this.dep[i] < 1.5) continue;
      for (let c = 0; c < 2; c++) { // duas camadas de nuvens
        const dx = drift * (c ? 1 : .55) + c * 97, dy = c ? 20 : 61, n = nuvem(x, y, dx, dy), l = lim + (c ? 0 : .04) + .1 * Math.abs(y / hy - .45) * (1 - cob), a = sm(l, l + (est.nitidez ?? .05), n);
        if (a > 0) { const luz = cl((n - nuvem(x, y, dx + (u < 0 ? -2 : 2), dy - 3)) * 5.5 + .55), o = .93 - .3 * sm(.7, 1, cob) * (c ? 0 : 1); L[i] = mix(L[i], mix(somN, corN, luz), a * o); }
      }
    }
    // terreno: luz lateral, perspetiva aérea, manto de neve, nevoeiro
    const dir = cl(u, -1, 1) * .75 - .25, k = mix(.2, .48, dia) * (1 - .6 * sombrio), amb = mix(est.noite ?? .3, 1.04, dia) * (1 - .24 * sombrio * dia), nt = 1 - dia;
    const fl = mix(.3, .9, dia), ar = mix(hor * .8, hor, dia);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, d = this.dep[i]; if (d > 1.5) { if (fg > 0) L[i] = mix(L[i], fl, fg * (.35 + .6 * cl(y / hy))); continue; }
      let a = this.alb[i], up = this.up[i];
      if (manto > 0 && up > 0) a = mix(a, .97, sm(0, .28, manto * 1.25 - (1 - up) - hash(x, y, 12) * .22));
      let v;
      if (this.agua[i]) { const my2 = Math.max(0, 2 * this.agua[i] - y - 2), w = S.calmo ? 0 : t; v = mix(topo, hor, .55) * .85 + .13 * Math.sin(y * 1.7 + w * 1.3 + 4 * noise(x * .12, y * .5 + w * .25, 5)) + (hash(x >> 2, y + (w * 1.5 | 0), 4) > .93 ? .25 * (.3 + dia) : 0) - (this.up[i] ? 0 : 0); if (my2 < 0) v = 0; }
      else v = a * amb * (1 + k * this.nx[i] * dir / .75);
      v = mix(v, ar * mix(.92, 1, d), d * d * (est.ar ?? .72));
      if (this.edge[i]) v *= 1 - this.edge[i] * est.contorno * (.5 + .5 * dia);
      if (ch > 0) v *= 1 - .14 * ch;
      if (fg > 0) { const b = fbm((x + t * 1.4) * .025, y * .075, 31, 2), f = fg * cl(.12 + d * 1.35 + (b - .5) * 1.1 + .25 * sm(H, H - 80, y)); v = mix(v, fl, cl(f, 0, .97)); }
      L[i] = v;
    }
    // fumo das chaminés
    for (const c of this.fumo) for (let q = 0; q < 9; q++) {
      const s = ((t * .055 + c.f + q / 9) % 1), a = (1 - s) * (.75 - .35 * ch) * (.35 + .65 * Math.max(sm(.4, -.1, elev), .55)), R = 1 + s * 3.4, X = c.x + s * s * (6 + vento * 1.1) + Math.sin(s * 9 + c.f * 7 + t * .3) * 1.3 * s, Y = c.y - s * (26 - Math.min(14, vento * .5));
      for (let j = Math.floor(-R); j <= R; j++) for (let i = Math.floor(-R); i <= R; i++) { const D = i * i + j * j; if (D > R * R) continue; const x = Math.round(X) + i, y = Math.round(Y) + j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const n = y * W + x; L[n] = mix(L[n], mix(.42, .93, dia), a * (1 - .6 * D / (R * R + .1))); }
    }
    // janelas e halo
    const escur = cl(sm(.42, -.02, elev) + .55 * sombrio * (ch + fg) * .5 * dia);
    const H24 = h < 12 ? h + 24 : h, acesa = new Float32Array(this.wins.length + 1);
    this.wins.forEach((w, n) => {
      let a = 0; if (w.rua) a = sm(.2, .02, elev); else {
        if (H24 >= 12 && H24 < nas + 24) a = sm(por - .1 + w.on, por + .25 + w.on, H24) * (1 - sm(w.off, w.off + .25, H24));
        if (w.m < 99) a = Math.max(a, sm(w.m, w.m + .2, h) * (1 - sm(nas + .1 + w.on * .4, nas + .7 + w.on * .4, h)));
        if (w.sempre) a = Math.max(a, 1 - sm(-.1, .15, elev)); if (escur > .3 && elev > .1) a = Math.max(a, w.f < 3 ? 1 : 0);
      }
      acesa[n + 1] = a; if (a < .02) return;
      const R = w.rua ? 11 : 6, f = a * (nt * .8 + .1) * (w.rua ? .5 : .24) * (1 + fg * .6);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const D = Math.hypot(i, j) / R; if (D > 1) continue; const x = Math.round(w.x) + i, y = Math.round(w.y) + j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const m = y * W + x; L[m] += f * (1 - D) ** 1.6 * (this.dep[m] > 1.5 ? .5 : 1); }
    });
    for (let i = 0; i < this.win.length; i++) if (this.win[i]) { const a = acesa[this.win[i]]; L[i] = mix(L[i], 1.25, a); }
    // chuva e neve
    if (ch > 0) { const inc = cl(vento / 45, 0, .8), N = this.pingos.length * cl(ch * 1.1) | 0; for (let q = 0; q < N; q++) { const o = this.pingos[q], c = 4 + o.z * 5 | 0, y0 = ((o.y + t * o.v * .95) % 1) * (H + 12) - 12, x0 = ((o.x + 9 - t * o.v * .95 * inc * 0) % 1) * (W + 60) - 30 + inc * y0 * .6; for (let j = 0; j < c; j++) { const x = Math.round(x0 + j * inc * .6), y = y0 + j | 0; if (x < 0 || y < 0 || x >= W || y >= H) continue; const n = y * W + x; L[n] += (L[n] > .62 ? -1 : 1) * (.16 + .22 * o.z) * (est.risco ?? 1); } } }
    if (nv > 0) { const N = this.pingos.length * cl(nv * 1.1) | 0; for (let q = 0; q < N; q++) { const o = this.pingos[q], y = ((o.y + t * o.v * .075) % 1) * H | 0, x = ((((o.x * W + t * vento * .22 * o.v + Math.sin(t * .8 + o.z * 30) * 2.5) % W) + W) % W) | 0, n = y * W + x; L[n] = 1.15; if (o.z > .72) { if (x + 1 < W) L[n + 1] = 1.1; if (y + 1 < H) { L[n + W] = 1.1; if (x + 1 < W) L[n + W + 1] = 1.1; } } } }
    // quantizar
    const N = est.tons, D = this.img.data, R = S.rampa, ct = est.contraste ?? 1;
    for (let i = 0; i < L.length; i++) { let v = (L[i] - .5) * ct + .5; const c = R[cl(Math.floor(v * (N - 1) + this.thr[i] * .96 + .02), 0, N - 1)], j = i * 4; D[j] = c[0]; D[j + 1] = c[1]; D[j + 2] = c[2]; D[j + 3] = 255; }
    ctx.putImageData(this.img, 0, 0);
  }
}

/* ================= três propostas ================= */
const pico = (x, c, l, a) => a * Math.max(0, 1 - Math.abs(x - c) / l) ** 1.15;
const rug = (x, s, a) => (fbm(x / 17 + 50, 1, s, 5) - .5) * a;
const chao = (c, cri, o) => c.serra(cri, { f: .03, k: 2, tex: .13, ...o });
const floresta = (c, cri, n, y0, y1, h0, h1, dep, a) => { const L = []; for (let i = 0; i < n; i++) { const x = c.r() * c.W | 0, q = c.r(); L.push([x, cri(x - c.off) + mix(y0, y1, q), mix(h0, h1, q) * (.75 + .5 * c.r())]); } L.sort((a, b) => a[1] - b[1]).forEach(([x, y, h]) => c.pinheiro(x, y | 0, h | 0, dep, a, .42)); };
const trilho = (c, fx, y0, y1, l0, l1, dep) => { for (let y = y0; y < y1; y++) { const t = (y - y0) / (y1 - y0), w = mix(l0, l1, t), m = fx(y) + c.off; for (let x = Math.round(m - w); x <= m + w; x++) { const e = Math.abs(x - m) > w - 1; c.p(x, y, e ? .4 : .82 - .22 * hash(x, y, 2), dep, 0, .7, 0); } } };

const ESTILOS = {
  socalcos: { nome: 'Socalcos', tons: 4, trama: 'bayer', contorno: .75, horizonte: 104, semente: 11, noite: .5, ar: .6, ceu: .8, aro: .3, risco: 1.8, contraste: 1.08, nitidez: .02,
    compor(c) {
      const o = c.off;
      c.serra(x => 82 - pico(x, 38, 46, 34) - pico(x, 112, 52, 42) - rug(x, 3, 22), { dep: .92, alb: .5, s: 3, neve: 56, k: 6 });
      c.serra(x => 100 - pico(x, 5, 60, 32) - pico(x, 150, 46, 28) - rug(x, 8, 18), { dep: .66, alb: .38, s: 8, k: 6 });
      const m = x => 118 - 14 * Math.cos((x - 88) / 34) * (Math.abs(x - 88) < 90 ? 1 : 0) - rug(x, 5, 7);
      chao(c, x => m(x) - 3, { dep: .42, alb: .34, s: 5 }); floresta(c, m, 105, -3, 12, 6, 10, .4, .2);
      const g = x => 124 - 10 * Math.exp(-((x - 84) ** 2) / 1900) - rug(x, 6, 4); chao(c, g, { dep: .22, alb: .56, s: 6 });
      for (const y of [136, 149, 163, 178]) c.muro(0, c.W, y, .16);
      trilho(c, y => 80 + 21 * Math.sin((y - 120) / 10.5), 122, 200, 1.2, 5, .1);
      const L = [[118, 'i', 74]];
      const F = [[124, 6, 8, 6, [50, 62, 98, 112]], [135, 7, 10, 7, [22, 41, 66, 101, 122]], [148, 8, 12, 8, [6, 28, 72, 96, 119, 139]], [162, 10, 13, 10, [-4, 22, 48, 98, 126]], [178, 11, 16, 11, [2, 36, 88, 122]]];
      c.igreja(o + 76, 124, .85, .2);
      for (const [y, w, d, h, xs] of F) { for (let q = 0; q < 6; q++) { const x = c.r() * c.W | 0; c.r() < .5 ? c.pinheiro(x, y - 3, 8 + c.r() * 7 | 0, .16, .2) : c.copa(x, y - 3, 3 + c.r() * 2 | 0, .16); }
        for (const x of xs) c.casa(o + x + (c.r() * 3 | 0), y + (c.r() * 3 | 0), w, d + (c.r() * 4 | 0), h + (c.r() * 3 | 0), .12, { inv: c.r() < .45, a: .72 + c.r() * .22, pedra: c.r() < .35, tel: .3 + c.r() * .12, cx: .25 + c.r() * .55, ch: c.r() < .6 ? 1 : 0 }); }
      c.candeeiro(o + 86, 182, .05); c.candeeiro(o + 62, 158, .1);
      for (const [x, y, h] of [[-2, 201, 34], [10, 206, 27], [150, 203, 40], [163, 205, 30], [137, 207, 22], [24, 207, 17]]) c.pinheiro(x + o, y, h, 0, .15);
      for (let x = 0; x < c.W; x++) { const y0 = 196 - 4 * noise(x * .1, 3, 1) + hash(x, 1) * 3 | 0; for (let y = y0; y < c.H; y++) c.p(x, y, .16 + hash(x, y) * .16, 0, 0, y < y0 + 2 ? .9 : .4); }
    } },
  gravura: { nome: 'Gravura', tons: 2, trama: 'gravura', contorno: 1, horizonte: 92, semente: 23, noite: .44, ar: .5, ceu: .86, aro: .8, raios: 1, risco: 2.6, contraste: 1.3, nitidez: .015,
    compor(c) {
      const o = c.off;
      c.serra(x => 86 - pico(x, 96, 60, 58) - pico(x, 34, 40, 34) - rug(x, 13, 20), { dep: .85, alb: .6, s: 13, neve: 50, k: 9, f: .045 });
      c.serra(x => 104 - pico(x, 0, 66, 34) - pico(x, 160, 40, 30) - rug(x, 18, 14), { dep: .55, alb: .42, s: 18, k: 9 });
      const m = x => 116 - 8 * Math.sin(x / 30) - rug(x, 15, 6); floresta(c, m, 62, -2, 8, 8, 14, .32, .12);
      chao(c, x => m(x) + 6, { dep: .2, alb: .8, s: 16, k: 1, tex: .06 });
      trilho(c, y => 84 + 24 * Math.sin((y - 128) / 15) * (1 - (y - 128) / 110), 126, 200, 1.5, 13, .1);
      c.igreja(o + 98, 133, .95, .18);
      c.casa(o + 62, 135, 7, 11, 7, .16, { a: .95, tel: .2 }); c.casa(o + 36, 137, 7, 12, 8, .16, { inv: 1, a: .95, tel: .2, ch: 0 }); c.pinheiro(o + 32, 138, 19, .15, .1);
      c.copa(o + 140, 143, 6, .14, .25);
      c.casa(o + 6, 152, 11, 17, 12, .1, { a: .95, tel: .22 }); c.casa(o + 122, 153, 10, 20, 12, .1, { inv: 1, a: .95, tel: .22 });
      c.copa(o + 46, 158, 6, .1, .22);
      c.muro(0, o + 50, 172, .06); c.muro(o + 118, c.W, 174, .06);
      c.casa(o + 104, 184, 17, 30, 18, .04, { inv: 1, pedra: 1, a: .9, tel: .2, t: .62, jh: 4, cx: .3 });
      c.casa(o + -14, 190, 18, 31, 18, .04, { a: .95, tel: .2, t: .62, jh: 4 });
      c.candeeiro(o + 62, 183, .02); c.pinheiro(o + 157, 203, 58, 0, .08); c.pinheiro(o + 3, 206, 30, 0, .08);
      for (let x = 0; x < c.W; x++) if (Math.abs(x - o - 70) > 22) { const y0 = 197 - hash(x, 9) * 5 | 0; for (let y = y0; y < c.H; y++) c.p(x, y, .1, 0, 0, y < y0 + 1 ? .9 : .2); }
    } },
  vale: { nome: 'Vale', tons: 12, trama: 'fina', contorno: .4, horizonte: 112, semente: 37, noite: .4, ar: .86, ceu: .95, contraste: 1.04, nitidez: .12,
    compor(c) {
      const o = c.off;
      c.serra(x => 88 - pico(x, 74, 50, 30) - pico(x, 128, 40, 22) - rug(x, 23, 20), { dep: 1, alb: .5, s: 23, neve: 66 });
      c.serra(x => 100 - pico(x, 18, 58, 40) - pico(x, 152, 52, 34) - rug(x, 28, 20), { dep: .84, alb: .42, s: 28, neve: 62 });
      c.serra(x => 116 - pico(x, -4, 62, 42) - pico(x, 116, 34, 14) - pico(x, 172, 60, 52) - rug(x, 25, 14), { dep: .64, alb: .34, s: 25 });
      const e = x => 128 - pico(x, -10, 78, 44) - pico(x, 170, 70, 38) - rug(x, 27, 8); chao(c, e, { dep: .46, alb: .3, s: 27, k: 4 }); floresta(c, e, 150, -1, 15, 5, 8, .42, .17);
      const g = x => 137 - 3 * Math.sin(x / 25) - rug(x, 26, 4); chao(c, g, { dep: .28, alb: .5, s: 26 });
      c.igreja(o + 70, 146, .75, .26);
      for (const [x, y, w, d, h, inv] of [[28, 143, 5, 8, 5, 0], [46, 144, 6, 8, 6, 1], [95, 144, 5, 9, 6, 0], [113, 145, 6, 8, 5, 1], [16, 151, 6, 10, 7, 0], [38, 152, 6, 10, 7, 0], [56, 153, 6, 9, 6, 1], [88, 153, 7, 10, 7, 1], [108, 153, 6, 10, 8, 0], [128, 153, 6, 10, 6, 1]]) c.casa(o + x, y, w, d, h, .22, { inv, a: .7 + c.r() * .25, ch: c.r() < .65 ? 1 : 0, cx: .3 + c.r() * .4 });
      for (const [x, y, R] of [[12, 146, 4], [86, 145, 3], [106, 147, 3], [146, 151, 5], [32, 153, 3], [82, 155, 3]]) c.copa(o + x, y, R, .22, .32);
      // rio com margens
      for (let x = 0; x < c.W; x++) { const a = 160 + 2 * Math.sin(x / 19) | 0, b = 180 + 4 * Math.sin(x / 26 + 1) | 0; for (let y = a - 2; y < c.H; y++) { if (y < a) c.p(x, y, .25, .2, 0, .5); else if (y < b) { c.p(x, y, .5, .14); c.agua[y * c.W + x] = a; } else c.p(x, y, .36 + .3 * (hash(x, y) - .5) + .1 * noise(x * .2, y * .3, 4), .05, 0, .55 + .3 * hash(x, y, 5)); } }
      // ponte de pedra em arco
      for (let x = 92; x < 146; x++) { const s = (x - 92) / 54, topo = 164 - Math.sin(s * Math.PI) * 9 + s * 6, X = x + o; for (let y = topo | 0; y < 184; y++) { const c1 = Math.hypot((x - 109) / 9, (y - 182) / 15), c2 = Math.hypot((x - 130) / 8, (y - 184) / 13); if (c1 < 1 || c2 < 1) { continue; } const ar = c1 < 1.16 || c2 < 1.18; c.p(X, y, (ar ? .76 : (y + (x / 4 | 0)) % 3 === 0 || (x + (y / 3 | 0) * 2) % 5 === 0 ? .42 : .6), .1, 0, y < topo + 2 ? 1 : 0, y < topo + 1 ? .6 : 0); } }
      c.candeeiro(o + 88, 163, .1); 
      for (const [x, y, h] of [[4, 204, 52], [16, 207, 38], [28, 209, 26], [157, 206, 44], [146, 209, 27], [40, 208, 15], [133, 209, 15]]) c.pinheiro(x + o, y, h, 0, .11);
    } }
};
window.Cena = { Cena, ESTILOS, rampa };
})();
