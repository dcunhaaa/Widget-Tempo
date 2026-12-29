/* Motor da cena: pinta uma vila de serra em pixel art monocromática.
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
const B8 = bayer(8);

class Cena {
  constructor(W, H) {
    W = Math.max(150, W | 0); H = Math.max(170, H | 0);
    // a composição foi desenhada em 200x230: centra-se na largura e assenta em baixo
    Object.assign(this, { W, H, off: (W - 200) >> 1, oy: H - 230 }); this.hy = Math.max(60, this.oy + 118);
    const n = W * H, F = () => new Float32Array(n);
    this.alb = F(); this.dep = F().fill(2); this.nx = F(); this.up = F(); this.edge = F(); this.agua = new Uint8Array(n);
    this.win = new Uint8Array(n); this.L = F(); this.wins = []; this.fumo = []; this.r = rng(SEMENTE);
    this.cap = F(); this.g1 = F(); this.g2 = F(); this.img = new ImageData(W, H);
    // textura de nuvens repetível
    const cw = this.cw = 256, ch = this.ch = 128; this.nuv = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const f = (X) => { const q = fbm(X / 30, y / 13, 77, 5), w = 1 - Math.abs(2 * noise(X / 13, y / 8, 91) - 1); return q * .78 + w * .22; };
      const k = sm(cw - 50, cw, x); this.nuv[y * cw + x] = mix(f(x), f(x - cw), k);
    }
    const rs = rng(5);
    this.estrelas = Array.from({ length: W * this.hy / 170 | 0 }, () => ({ x: rs() * W | 0, y: rs() ** 1.3 * (this.hy - 6) | 0, b: rs(), f: rs() * 6 }));
    this.pingos = Array.from({ length: W * H / 200 | 0 }, () => ({ x: rs(), y: rs(), v: .7 + rs() * .6, z: rs() }));
    this.brilho = [];
    compor(this);
    this.ceu = []; this.terra = []; this.rio = [];
    for (let k = 0; k < n; k++) { (this.dep[k] > 1.5 ? this.ceu : this.agua[k] ? this.rio : this.terra).push(k); const x = k % W, y = k / W | 0; this.g1[k] = hash(x, y, 12); this.g2[k] = B8[y & 7][x & 7] * .96 + .02; }
    this.nevoa = F(); // textura horizontal para os bancos de nevoeiro (repete em W)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.nevoa[y * W + x] = mix(fbm(x * .025, y * .075, 31, 3), fbm((x - W) * .025, y * .075, 31, 3), sm(W - 60, W, x));
  }
  p(x, y, a, d, nx = 0, up = 0, e = 0) {
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= this.W || y >= this.H) return; const i = y * this.W + x;
    this.alb[i] = a; this.dep[i] = d; this.nx[i] = nx; this.up[i] = up; this.edge[i] = e; this.win[i] = 0; this.agua[i] = 0; this.cap[i] = 0;
  }
  /* serra: crista + vincos que apanham a luz de um lado */
  serra(crista, { dep, alb, f = .05, k = 5, s = 1, neve = -99, tex = .1 }) {
    for (let x = 0; x < this.W; x++) {
      const r = crista(x - this.off);
      for (let y = Math.max(0, Math.floor(r)); y < this.H; y++) {
        const d = y - r, g = X => ridged((X + d * .35 * Math.sin(X * .06 + s)) * f, d * f * .42 + 3, s);
        const nx = cl((g(x - 1.2) - g(x + 1.2)) * k, -1, 1), t = noise(x * .6, y * .6, s + 9) - .5;
        const cap = y < neve + 26 * (g(x) - .5) + 7 * t && nx > -.75 ? 1 : 0;
        this.p(x, y, alb + tex * t * 2, dep, nx, .35 + .5 * t, 0); if (cap) this.cap[y * this.W + x] = 1;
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
  janela(x, y, w, h, dep, mold) {
    if (mold) { for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) this.p(x + i, y + j, j === h ? .98 : .62, dep, 0, j === h ? .9 : 0); if (mold > 1) for (let j = 0; j < h; j++) { this.p(x - 1, y + j, .3 + (j % 2) * .1, dep); this.p(x + w, y + j, .3 + (j % 2) * .1, dep); } }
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
    const jx = (i, yy) => this.janela(inv ? X(i) - jw + 1 : X(i), yy, jw, jh, dep, o.mold);
    for (let a = 0; a < andar; a++) {
      const yy = y - h + 2 + a * (h / 2 | 0);
      for (let i = w + 2; i + jw < W; i += jw + 3) if (this.r() < .86) jx(i, yy);
      if (w >= 9) { jx(2, yy); jx(w - 2 - jw, yy); } else if (a || h > 6) jx(w / 2 - jw / 2 | 0, yy);
    }
    if (r >= 5) jx(w / 2 - 1 | 0, y - h - (r / 3 | 0));
    if (o.varanda) { const yy = y - (h / 2 | 0); for (let i = w + 1; i < W - 1; i++) { P(i, yy, .2, 0, .8, 0); P(i, yy - 2, .24, 0, 0, 0); if (i % 2) P(i, yy - 1, .24, 0, 0, 0); } }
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

  /* S: h, t (s), dt, nascer, por, nuvens, chuva, neve, manto, cume, nevoeiro (0..1), livre (linhas de céu ocupadas por texto), vento (km/h, com sinal), lume, fase, trovoada, calmo, rampa */
  render(ctx, S) {
    const { W, H, L, hy, dep, alb } = this, t = S.t || 0, h = S.h, nas = S.nascer ?? 7.8, por = S.por ?? 17.2;
    const noon = (nas + por) / 2, half = (por - nas) / 2, u = (h - noon) / half; // -1 nascer … 1 pôr
    const elev = Math.cos(cl(u, -2, 2) * Math.PI / 2), dia = sm(-.22, .30, elev), dc = sm(-.36, .1, elev), cre = Math.exp(-((elev - .06) ** 2) / .035);
    const nu = cl(S.nuvens || 0), ch = cl(S.chuva || 0), nv = cl(S.neve || 0), fg = cl(S.nevoeiro || 0), manto = cl(S.manto || 0), cume = cl(S.cume || 0), vento = S.vento ?? 8, av = Math.abs(vento);
    this.desl = (this.desl ?? 40) + (S.dt || 0) * vento; // caminho percorrido pelo vento: nunca salta quando o vento muda
    const cob = Math.max(nu, ch * .95, nv * .85, fg * .6), sombrio = sm(.55, 1, cob);
    const topo = mix(mix(.04, mix(.56, .28, cre * .8), dc), mix(.1, .5 - .14 * ch - .08 * nv, dia), sombrio), hor = mix(mix(.27, mix(.93, .95, cre), dc), mix(.24, .76 - .16 * ch - .1 * nv, dia), sombrio);
    const alt = Math.min(hy - 26, 86, Math.max(38, hy - 18 - (S.livre || 0))), cx = W / 2, sx = cx + u * W * .39, sy = hy - 6 - elev * alt;
    const un = ((h - por + 24) % 24) / (24 - 2 * half), mx = cx + (un - .5) * W * .78, my = hy - 6 - Math.sin(un * Math.PI) * alt, lua = 1 - sm(-.12, .12, elev), fase = S.fase ?? .35;
    const vis = 1 - sm(.5, .85, cob), visL = S.semLua ? 0 : vis;
    let raio = 0; if (S.trovoada && !S.calmo) { const q = t % 11; raio = q < .5 ? 1 - q / .5 : 0; }
    // céu
    const i0 = this.ceu, base = new Float32Array(H); for (let y = 0; y < H; y++) base[y] = mix(topo, hor, cl(y / hy) ** 1.35) + raio * .12;
    for (const i of i0) L[i] = base[i / W | 0];
    const disco = (x0, y0, R, f) => { for (let y = Math.max(0, y0 - R | 0); y < Math.min(H, y0 + R); y++) for (let x = Math.max(0, x0 - R | 0); x < Math.min(W, x0 + R); x++) { const i = y * W + x; if (dep[i] > 1.5) L[i] = f(L[i], x - x0, y - y0, Math.sqrt((x - x0) ** 2 + (y - y0) ** 2)); } };
    if (lua > .05) for (const e of this.estrelas) { const i = e.y * W + e.x; if (dep[i] < 1.5) continue; const b = lua * (1 - sm(.35, .9, cob)) * (S.calmo ? 1 : .72 + .28 * Math.sin(t * 1.6 + e.f)); L[i] += b * (.3 + e.b * .75); if (e.b > .93) for (const k of [-1, 1, -W, W]) if (dep[i + k] > 1.5) L[i + k] += b * .28; }
    if (elev > -.3 && vis > 0) { const f = vis * sm(-.3, .05, elev) * .5, q = 13 + 18 * cre; disco(sx, sy, 80, (v, x, y, d) => { v += f * Math.exp(-d / q); return d < 10.4 ? mix(v, d < 8.6 ? 1.35 : v - .1, vis) : v; }); }
    if (lua > 0 && visL > 0) { const c = Math.cos(fase * 2 * Math.PI); disco(mx, my, 60, (v, x, y, d) => { v += lua * vis * .24 * Math.exp(-d / 15); if (d >= 8) return v; const l = Math.sqrt(64 - y * y) * c, lit = fase < .5 ? x > l : x < -l; return mix(v, lit ? 1.02 - (noise(x * .45 + 9, y * .45 + 9, 2) > .6 ? .26 : 0) : topo + .09, lua * vis); }); }
    const cw = this.cw, cm = this.ch, nt0 = this.nuv, drift = this.desl * .035 + t * .25 + h * 9, lim = mix(.86, .28, Math.min(1, cob) ** .8), corN = mix(.2, 1.02 - .4 * sombrio - .12 * ch, dia), somN = mix(.09, .58 - .24 * sombrio, dia), ld = u < 0 ? -2 : 2;
    if (cob > .02) for (let c = 0; c < 2; c++) {
      const dx = Math.floor(drift * (c ? 1 : .55)) + c * 97, dy = c ? 20 : 61, op = .93 - .3 * sm(.7, 1, cob) * (c ? 0 : 1), l0 = lim + (c ? 0 : .04);
      for (const i of i0) { const x = i % W, y = i / W | 0, X = ((x - dx) % cw + cw) % cw, Y = (y + dy) % cm, n = nt0[Y * cw + X], l = l0 + .1 * Math.abs(y / hy - .5) * (1 - cob); if (n <= l) continue;
        const a = sm(l, l + .1, n) * op, luz = cl((n - nt0[((Y + cm - 3) % cm) * cw + (X + ld + cw) % cw]) * 5.5 + .55); L[i] = mix(L[i], mix(somN, corN, luz), a); }
    }
    if (raio > 0) { let x = cx + 50 * Math.sin((t / 11 | 0) * 2.4), s = t / 11 | 0; for (let y = 20 + (hy - 130) / 2 | 0; y < hy; y++) { x += (hash(y >> 2, s, 8) - .5) * 2.6; for (let q = 0; q < 2; q++) { const i = y * W + (x + q | 0); if (dep[i] > 1.5) L[i] = mix(L[i], 1.2, raio); } } }
    // aves, de dia e com bom tempo
    if (elev > .2 && ch < .1 && nv < .1 && fg < .3) for (let q = 0; q < 5; q++) { const x = Math.round((t * 3.2 + q * 7 + (q % 2) * 3 + 60) % (W + 160)) - 40, y = Math.round(hy - 78 + q * 3 * (q % 2 ? 1 : -.6) + Math.sin(t * .4 + q) * 3), asa = S.calmo || Math.sin(t * 5 + q * 2) > 0 ? -1 : 0; for (const [a, b] of [[0, 0], [-1, asa], [1, asa], [-2, asa], [2, asa]]) if (x + a >= 0 && x + a < W && y + b > 0) { const i = (y + b) * W + x + a; if (dep[i] > 1.5) L[i] = .2; } }
    if (fg > 0) { const f = mix(.3, .88, dia); for (const i of i0) L[i] = mix(L[i], f, fg * (.3 + .62 * cl((i / W) / hy))); }
    // terreno: luz lateral, perspetiva aérea, manto de neve, nevoeiro
    const dir = cl(u, -1, 1) * .75 - .25, k = mix(.2, .5, dia) * (1 - .6 * sombrio), amb = mix(.42 + .1 * vis * lua, 1.05, dia) * (1 - .24 * sombrio * dia), fl = mix(.3, .88, dia), ar = mix(hor * .8, hor, dia), nd = Math.floor(this.desl * .06 + t * .8);
    for (const i of this.terra) {
      const d = dep[i], up = this.up[i]; let a = alb[i];
      if (this.cap[i]) a = mix(a, .97, cume); if (manto > 0 && up > 0) a = mix(a, .97, sm(0, .28, manto * 1.25 - (1 - up) - this.g1[i] * .22));
      let v = a * amb * (1 + k * this.nx[i] * dir / .75);
      v = mix(v, ar * mix(.92, 1, d), d * d * .82); if (this.edge[i]) v *= 1 - this.edge[i] * .42 * (.5 + .5 * dia); v *= 1 - .14 * ch;
      if (fg > 0) { const y = i / W | 0, x = i - y * W, b = this.nevoa[y * W + ((x - nd) % W + W) % W]; v = mix(v, fl, cl(fg * (.12 + d * 1.35 + (b - .5) * 1.2 + .25 * sm(H, H - 80, y)), 0, .97)); }
      L[i] = v;
    }
    // fumo das chaminés: mais lareiras acesas com o frio
    const lume = S.lume ?? .7, fumoL = mix(.42, .95, dia);
    for (const c of this.fumo) if (c.f < lume) for (let q = 0; q < 10; q++) {
      const s = ((t * .05 + c.f * 7 + q / 10) % 1), a = (1 - s) * (.7 - .35 * ch) * (.5 + .5 * sm(.6, -.1, elev)), R = (1 + s * 3.6) * (c.g || 1), X = c.x + s * s * (5 + av * 1.1) * Math.sign(vento || 1) + Math.sin(s * 9 + c.f * 7 + t * .3) * 1.4 * s, Y = c.y - s * (30 - Math.min(16, av * .5)) * (c.g || 1);
      for (let j = Math.floor(-R); j <= R; j++) for (let i = Math.floor(-R); i <= R; i++) { const D = i * i + j * j; if (D > R * R) continue; const x = Math.round(X) + i, y = Math.round(Y) + j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const n = y * W + x; L[n] = mix(L[n], fumoL, a * (1 - .6 * D / (R * R + .1))); }
    }
    // janelas e halo
    const escuro = .55 * sombrio * (ch + fg) * dia, H24 = h < 12 ? h + 24 : h, acesa = this.acesa ||= new Float32Array(256);
    this.wins.forEach((w, n) => {
      let a = 0; if (w.rua) a = sm(.2, .02, elev); else {
        if (H24 >= 12 && H24 < nas + 24) a = sm(por - .1 + w.on, por + .25 + w.on, H24) * (1 - sm(w.off, w.off + .25, H24));
        if (w.m < 99) a = Math.max(a, sm(w.m, w.m + .2, h) * (1 - sm(nas + .1 + w.on * .4, nas + .7 + w.on * .4, h)));
        if (w.sempre) a = Math.max(a, 1 - sm(-.1, .15, elev)); if (escuro > .3 && w.f < 3) a = 1;
      }
      acesa[n + 1] = a; if (a < .02) return;
      const R = w.rua ? 12 : 6, f = a * ((1 - dia) * .8 + .1) * (w.rua ? .5 : .22) * (1 + fg * .6);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const D = Math.sqrt(i * i + j * j) / R; if (D > 1) continue; const x = Math.round(w.x) + i, y = Math.round(w.y) + j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const m = y * W + x; L[m] += f * (1 - D) ** 1.6 * (dep[m] > 1.5 ? .5 : 1); }
    });
    for (let i = 0; i < this.win.length; i++) if (this.win[i]) L[i] = mix(L[i], 1.25, acesa[this.win[i]]);
    // rio: espelha a margem, com ondulação
    const w = S.calmo ? 0 : t, onda = 1 + av / 25;
    for (const i of this.rio) {
      const y = i / W | 0, x = i - y * W, a = this.agua[i] + this.oy, dd = y - a, q = noise(x * .11 + w * .25, y * .55 - w * .2, 5), sh = Math.round((q - .5) * onda * (2 + dd * .22));
      const yy = Math.max(0, a - 1 - Math.round(dd * 1.7)), xx = cl(x + sh, 0, W - 1); let j = yy * W + xx; if (this.agua[j]) j = Math.max(0, (this.agua[j] + this.oy - 2)) * W + xx;
      let v = mix(L[j], mix(topo, hor, .6), .34) * .86 - .03; const c = Math.sin(y * 2.1 + q * 7 + w * .9); if (c > .8) v += .14 * (.35 + dia); else if (c < -.86) v -= .07;
      if (elev > 0 && vis > .2 && Math.abs(x - sx) < 5 + dd * .3 && c > .2) v += .3 * vis * sm(0, .2, elev); if (lua > .4 && visL > .2 && Math.abs(x - mx) < 4 + dd * .25 && c > .3) v += .3 * vis;
      if (ch > 0 && !S.calmo && hash(x >> 1, y, t * 5 | 0) > 1 - .05 * ch) v += .22;
      L[i] = fg > 0 ? mix(v, fl, fg * .5) : v;
    }
    // chuva e neve
    const inc = cl(vento / 45, -.8, .8);
    if (ch > 0) for (let q = 0, N = this.pingos.length * cl(ch * .9 + .12) | 0; q < N; q++) { const o = this.pingos[q], c = 4 + o.z * 6 | 0, y0 = ((o.y + t * o.v * .95) % 1) * (H + 12) - 12, x0 = o.x * (W + 160) - 80 + inc * (y0 - H / 2) * .6; for (let j = 0; j < c; j++) { const x = Math.round(x0 + j * inc * .6), y = y0 + j | 0; if (x < 0 || y < 0 || x >= W || y >= H) continue; const n = y * W + x; L[n] += (L[n] > .66 ? -1 : 1) * (.15 + .22 * o.z); } }
    if (nv > 0) for (let q = 0, N = this.pingos.length * cl(nv * .9 + .12) | 0; q < N; q++) { const o = this.pingos[q], y = ((o.y + t * o.v * .07) % 1) * H | 0, x = Math.floor((((o.x * W + this.desl * .22 * o.v + Math.sin(t * .8 + o.z * 30) * 2.5) % W) + W) % W), n = y * W + x; L[n] = 1.15; if (o.z > .72) { if (x + 1 < W) L[n + 1] = 1.1; if (y + 1 < H) { L[n + W] = 1.1; if (x + 1 < W) L[n + W + 1] = 1.1; } } }
    // quantizar: TONS níveis com trama Bayer 8x8
    const D = this.img.data, R = S.rampa, N = R.length, g2 = this.g2;
    for (let i = 0; i < L.length; i++) { const v = (L[i] - .5) * 1.06 + .5; let q = v * (N - 1) + g2[i] | 0; const c = R[q < 0 ? 0 : q >= N ? N - 1 : q], j = i * 4; D[j] = c[0]; D[j + 1] = c[1]; D[j + 2] = c[2]; D[j + 3] = 255; }
    ctx.putImageData(this.img, 0, 0);
  }
}

/* ================= composição: a vila no vale ================= */
const SEMENTE = 37, TONS = 13;
const pico = (x, c, l, a) => a * Math.max(0, 1 - Math.abs(x - c) / l) ** 1.15;
const rug = (x, s, a) => (fbm(x / 17 + 50, 1, s, 5) - .5) * a;
function compor(c) {
  const o = c.off, Y = c.oy, r = c.r, chao = (cri, q) => c.serra(cri, { f: .03, k: 2, tex: .13, ...q });
  const floresta = (cri, n, y0, y1, h0, h1, dep, a) => { const L = []; for (let i = 0; i < n * c.W / 200; i++) { const x = r() * c.W | 0, q = r(); L.push([x, cri(x - o) + mix(y0, y1, q), mix(h0, h1, q) * (.75 + .5 * r())]); } L.sort((a, b) => a[1] - b[1]).forEach(([x, y, h]) => c.pinheiro(x, y | 0, h | 0, dep, a * (.85 + .3 * r()), .42)); };
  const rocha = (x, y, w, h, dep) => { for (let j = 0; j < h; j++) { const m = w / 2 * Math.sqrt(1 - (j / h) ** 2); for (let i = Math.round(-m); i <= m; i++) c.p(x + i, y - j, .62 + .25 * (hash(x + i, y - j) - .5) - .2 * (1 - j / h), dep, i / (m + .5), j > h * .55 ? .9 : .2); } };
  const alamo = (x, y, h, dep) => { for (let j = 0; j < h; j++) { const w = h * .17 * Math.sin(Math.PI * Math.min(1, (j + 1.5) / h) ** .8) + .4; for (let i = Math.round(-w); i <= w; i++) c.p(x + i, y - 2 - h + j, .3 * (.7 + .7 * noise((x + i) * .8, j * .6, 8)), dep, i / (w + .4), j < h * .3 ? .7 : .25); } c.p(x, y - 1, .1, dep); c.p(x, y - 2, .1, dep); };
  // serras, da mais longe para a mais perto
  c.serra(x => Y + 84 - pico(x, 92, 66, 38) - pico(x, 156, 50, 26) - pico(x, 34, 44, 18) - rug(x, 23, 22), { dep: 1, alb: .5, s: 23, neve: Y + 76, k: 6 });
  c.serra(x => Y + 98 - pico(x, 20, 62, 44) - pico(x, 192, 62, 40) - pico(x, 120, 36, 12) - rug(x, 28, 22), { dep: .84, alb: .42, s: 28, neve: Y + 74, k: 6 });
  c.serra(x => Y + 112 - pico(x, 62, 40, 12) - pico(x, 150, 56, 26) - rug(x, 41, 16), { dep: .72, alb: .38, s: 41, k: 6 });
  const e1 = x => Y + 120 - pico(x, -14, 84, 52) - pico(x, 214, 82, 54) - rug(x, 25, 14); chao(e1, { dep: .57, alb: .33, s: 25, k: 5, f: .045 }); floresta(e1, 120, 0, 24, 3, 6, .54, .2);
  const e2 = x => Y + 133 - pico(x, -20, 96, 50) - pico(x, 222, 84, 44) - 9 * Math.exp(-((x - 92) ** 2) / 1500) - rug(x, 27, 8); chao(e2, { dep: .42, alb: .32, s: 27, k: 4 }); floresta(e2, 190, -1, 20, 5, 10, .38, .17);
  // encosta da vila
  const g = x => Y + 141 - 11 * Math.exp(-((x - 88) ** 2) / 1900) - rug(x, 26, 4) - 7 * Math.sin(x / 17 + 2) * cl((Math.abs(x - 92) - 50) / 60); chao(g, { dep: .27, alb: .52, s: 26, k: 3 });
  for (const [x0, x1, y0, y1] of [[2, 40, 150, 166], [148, 198, 146, 160], [160, 206, 163, 177]]) // leiras e vinha
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) { const yy = y + 2.5 * Math.sin(x * .06) - (x - x0) * .06, k = (y - y0) % 4; c.p(x + o, yy + Y, k === 0 ? .78 : k === 1 && x % 3 ? .2 : .46 + .14 * hash(x, y), .25, 0, k === 1 ? .3 : .7); }
  for (const [x0, x1, y] of [[0, 46, 168], [146, 200, 162], [34, 150, 150], [22, 150, 161], [0, 210, 187]]) c.muro(x0 <= 0 ? 0 : x0 + o, x1 >= 200 ? c.W : x1 + o, y + Y, .22);
  // rua principal a serpentear
  for (let y = 134; y < 190; y++) { const q = (y - 134) / 56, m = 92 + 13 * Math.sin((y - 134) / 8.5) * (.4 + q), w = 1 + q * 2.4; for (let x = Math.round(m - w); x <= m + w; x++) c.p(x + o, y + Y, Math.abs(x - m) > w - 1 ? .4 : .86 - .24 * hash(x, y, 2), .2, 0, .7); }
  // casario em anfiteatro
  c.igreja(o + 84, Y + 137, 1, .28);
  const filas = [
    [139, 6, 8, 6, [52, 66, 113, 128]], [148, 6, 9, 7, [40, 57, 72, 104, 120, 136]], [158, 7, 11, 8, [27, 46, 65, 101, 121]],
    [170, 9, 12, 10, [16, 39, 63, 103, 127]], [185, 10, 15, 13, [4, 31, 58, 108]]];
  filas.forEach(([y, w, d, h, xs], f) => {
    const dep = .26 - f * .03;
    for (let q = 0; q < 7; q++) { const x = o + 10 + r() * 150 | 0, yy = Y + y - 4 + r() * 3 | 0; r() < .4 ? c.pinheiro(x, yy, 8 + r() * 8 | 0, dep, .18) : c.copa(x, yy, 3 + r() * 2 | 0, dep, .3 + r() * .1); }
    for (const x of xs) c.casa(o + x + (r() * 3 | 0), Y + y + (r() * 2 | 0), w, d + (r() * 4 | 0), h + (r() * 3 | 0), dep, { inv: x > 95 ? r() < .75 : r() < .3, a: .74 + r() * .22, pedra: r() < .3, tel: .29 + r() * .13, cx: .25 + r() * .55, ch: r() < .68 ? 1 : 0, mold: f > 3 ? 2 : f > 2 ? 1 : 0, varanda: f > 3 && r() < .7 });
  });
  // fábrica de lanifícios, com chaminé de tijolo
  c.casa(o + 140, Y + 185, 12, 33, 13, .15, { inv: 1, pedra: 1, a: .72, tel: .27, t: .4, ch: 0, mold: 1, jh: 3 });
  for (let j = 0; j < 40; j++) { const w = 2.2 + (40 - j) * .035; for (let i = Math.round(-w); i <= w; i++) c.p(o + 191 + i, Y + 186 - j, j > 37 ? .25 : (j % 3 === 0 ? .42 : .6) - (j > 30 && j < 33 ? .2 : 0), .17, i < 0 ? -.9 : .7, j === 39 ? 1 : 0, Math.abs(i) >= w - 1 ? .3 : 0); }
  c.fumo.push({ x: o + 191, y: Y + 145, f: .1, g: 1.5 });
  // árvores da margem
  for (const [x, h] of [[1, 15], [28, 13], [99, 17], [104, 13], [136, 12], [198, 16]]) alamo(x + o, Y + 187, h, .14);
  // rio e prado
  for (let x = 0; x < c.W; x++) {
    const X = x - o, a = 191 + 1.5 * Math.sin(X / 19) | 0, b = 210 + 4 * Math.sin(X / 26 + 1) + 2 * noise(X * .3, 1, 3) | 0;
    for (let y = a - 3; y < 230; y++) {
      if (y < a) c.p(x, y + Y, y === a - 1 ? .16 : .36 + .2 * hash(x, y), .16, 0, y === a - 1 ? 0 : .7);
      else if (y < b) { c.p(x, y + Y, .5, .12); if (y + Y >= 0) c.agua[(y + Y) * c.W + x] = a; }
      else { const q = noise(X * .16, y * .3, 4), tufo = hash(x, y >> 1, 7) > .9; c.p(x, y + Y, y === b ? .7 : .34 + .26 * q + .2 * (hash(x, y) - .5) - (tufo ? .14 : 0), .05, 0, .5 + .35 * hash(x, y, 5)); }
    }
  }
  for (const [x, y, w, h] of [[34, 199, 7, 4], [44, 203, 4, 2], [66, 197, 4, 2], [88, 206, 8, 4], [187, 200, 6, 3], [80, 214, 9, 6], [147, 217, 11, 7], [156, 218, 6, 4]]) rocha(x + o, y + Y, w, h, .1);
  // ponte de granito
  for (let x = 98; x < 160; x++) { const s = (x - 98) / 62, tp = 193 - Math.sin(s * Math.PI) * 11 + s * 7 | 0; for (let y = tp; y < 216; y++) {
    const c1 = Math.hypot((x - 117) / 10, (y - 212) / 17), c2 = Math.hypot((x - 141) / 9, (y - 215) / 15); if (c1 < 1 || c2 < 1) continue;
    const arco = c1 < 1.16 || c2 < 1.18, junta = (y - tp) % 4 === 3 || (x + ((y - tp) >> 2) * 3) % 6 === 0;
    c.p(x + o, y + Y, (y < tp + 2 ? .84 : arco ? .82 : junta ? .4 : .64) + .1 * (hash(x, y) - .5), .09, 0, y < tp + 1 ? 1 : 0, y === tp + 2 ? .7 : 0); } }
  c.candeeiro(o + 97, Y + 193, .1); c.candeeiro(o + 50, Y + 189, .12); c.candeeiro(o + 160, Y + 200, .08); c.candeeiro(o + 84, Y + 160, .18); c.candeeiro(o + 14, Y + 189, .12);
  // vedação e rebanho
  for (let x = 34; x < 92; x++) { const y = 219 + 2 * Math.sin(x / 11) | 0; if (x % 7 === 0) for (let j = 0; j < 6; j++) c.p(x + o, y + Y - j, .14, .02, 0, j === 5 ? 1 : 0); else { c.p(x + o, y + Y - 4, .2, .02, 0, .8); c.p(x + o, y + Y - 2, .2, .02, 0, 0); } }
  for (const [x, y, s] of [[52, 224, 1], [61, 227, -1], [72, 223, 1], [103, 224, -1], [112, 227, 1], [122, 223, 1]]) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) if (!((j === 0 || j === 3) && (i === 0 || i === 5))) c.p(x + i + o, y + Y - 1 - j, .97 - .2 * hash(i, j, x) - (j === 0 ? .25 : 0), .02, 0, .5);
    const q = s > 0 ? 6 : -2; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) c.p(x + q + i + o, y + Y - 3 + j, .12, .02); c.p(x + 1 + o, y + Y, .1, .02); c.p(x + 4 + o, y + Y, .1, .02);
  }
  // pinhal do primeiro plano, preso às margens do ecrã
  for (const [x, y, h] of [[4, 226, 66], [15, 229, 47], [27, 232, 31], [36, 234, 19]]) c.pinheiro(x, y + Y, h, 0, .12);
  for (const [x, y, h] of [[3, 227, 58], [14, 231, 38], [25, 233, 24]]) c.pinheiro(c.W - 1 - x, y + Y, h, 0, .12);
}
window.Cena = { Cena, rampa, TONS };
})();
