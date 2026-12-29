'use strict';
const $ = i => document.getElementById(i), { Cena: Motor, rampa, TONS } = Cena, CHAVE = 'tempo-previsao-v1';
const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch { } }, le = k => { try { return localStorage.getItem(k); } catch { return null; } };
const calmo = matchMedia('(prefers-reduced-motion: reduce)'), num = v => typeof v === 'number' && isFinite(v);
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- data e hora no local, seja qual for o fuso do telemóvel ---------- */
function relogio(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.local.fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: +p.hour, hm: `${p.hour}:${p.minute}` };
}
const horas = iso => { const [h, m] = iso.slice(11, 16).split(':'); return +h + m / 60; }, diaMes = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/* ---------- previsão ---------- */
const HORA = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation_probability', 'precipitation', 'snow_depth', 'weather_code', 'cloud_cover', 'wind_speed_10m', 'wind_direction_10m'];
const DIA = ['sunrise', 'sunset', 'temperature_2m_max', 'temperature_2m_min'], SO_DIA = ['weather_code', 'precipitation_probability_max'];
let dados = null, semRede = false, aPedir = false, ultimaTentativa = 0;
try { dados = JSON.parse(le(CHAVE)); if (!dados?.local?.hourly?.time) dados = null; } catch { dados = null; }

async function atualizar() {
  if (aPedir) return; aPedir = true; ultimaTentativa = Date.now(); mostrarEstado();
  const { local, cume } = CONFIG, corte = new AbortController(), rel = setTimeout(() => corte.abort(), 12000);
  const url = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: `${local.lat},${cume.lat}`, longitude: `${local.lon},${cume.lon}`, hourly: HORA.join(), daily: [...DIA, ...SO_DIA].join(), timezone: local.fuso, forecast_days: 7 });
  try {
    const r = await fetch(url, { signal: corte.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status);
    const j = await r.json(), l = Array.isArray(j) ? j : [j]; if (!l[0]?.hourly?.time?.length) throw new Error('resposta vazia');
    dados = { local: { hourly: l[0].hourly, daily: l[0].daily }, cume: l[1]?.hourly?.snow_depth ?? null, obtida: Date.now() };
    guarda(CHAVE, JSON.stringify(dados)); semRede = false;
  } catch { semRede = true; }
  clearTimeout(rel); aPedir = false; mostrar();
}

let escolhido = null; // data escolhida na semana; null = hoje
function diaMostrado() { const b = diaBase(); return escolhido && escolhido > b && dados.local.daily.time.includes(escolhido) ? escolhido : b; }
/* o dia de hoje na previsão; se já não estiver lá, o último dia guardado */
function diaBase() {
  if (!dados) return null; const hoje = relogio().dia, d = dados.local.daily.time; if (d.includes(hoje)) return hoje; return hoje > d[d.length - 1] ? d[d.length - 1] : d[0];
}
function ler(h) {
  const dia = diaMostrado(); if (!dia) return null; const H = dados.local.hourly, i = H.time.indexOf(`${dia}T${String(h).padStart(2, '0')}:00`); if (i < 0) return null;
  const o = { dia, i }; for (const k of HORA) o[k] = H[k]?.[i] ?? null; o.cume = dados.cume?.[i] ?? null;
  const d = dados.local.daily, j = d.time.indexOf(dia); for (const k of DIA) o[k] = d[k]?.[j] ?? null; return o;
}
const WMO = { 0: 'Céu limpo', 1: 'Pouco nublado', 2: 'Parcialmente nublado', 3: 'Muito nublado', 45: 'Nevoeiro', 48: 'Nevoeiro gelado', 51: 'Chuvisco fraco', 53: 'Chuvisco', 55: 'Chuvisco intenso', 56: 'Chuvisco gelado', 57: 'Chuvisco gelado intenso', 61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte', 66: 'Chuva gelada', 67: 'Chuva gelada forte', 71: 'Neve fraca', 73: 'Neve', 75: 'Neve forte', 77: 'Grãos de neve', 80: 'Aguaceiros fracos', 81: 'Aguaceiros', 82: 'Aguaceiros fortes', 85: 'Aguaceiros de neve', 86: 'Aguaceiros de neve fortes', 95: 'Trovoada', 96: 'Trovoada com granizo', 99: 'Trovoada com granizo forte' };
const ROSA = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

/* ---------- da previsão para o cenário ---------- */
const FORCA = { 51: .22, 53: .35, 55: .5, 56: .3, 57: .5, 61: .4, 63: .65, 65: 1, 66: .45, 67: .9, 71: .4, 73: .7, 75: 1, 77: .4, 80: .45, 81: .7, 82: 1, 85: .55, 86: 1, 95: .85, 96: .9, 99: 1 };
function fase(d) { return (((d - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1 + 1) % 1; }
function cenario(h) {
  const o = ler(h), s = { h, nuvens: .3, chuva: 0, neve: 0, manto: 0, cume: 0, nevoeiro: 0, vento: 8, lume: .6, nascer: 7.2, por: 18.5 }; if (!o) return s;
  const c = o.weather_code ?? 0, f = FORCA[c] ?? 0, neva = c >= 71 && c <= 77 || c === 85 || c === 86;
  s.nuvens = num(o.cloud_cover) ? o.cloud_cover / 100 : [0, .25, .5, .95][c] ?? .9; if (f) s.nuvens = Math.max(s.nuvens, .7);
  if (neva) s.neve = f; else if (f) s.chuva = Math.max(f, lim((o.precipitation || 0) / 6)); if (c === 45 || c === 48) s.nevoeiro = .85;
  s.manto = lim((o.snow_depth || 0) / .05); if (neva) s.manto = Math.max(s.manto, .35 + .4 * f); s.cume = Math.max(s.manto, lim((o.cume || 0) / .08));
  if (num(o.wind_speed_10m)) { const q = -Math.sin((o.wind_direction_10m ?? 270) * Math.PI / 180); s.vento = (q < 0 ? -1 : 1) * o.wind_speed_10m * (.4 + .6 * Math.abs(q)); }
  if (num(o.temperature_2m)) s.lume = lim((22 - o.temperature_2m) / 16, .08, 1);
  if (o.sunrise && o.sunset) { s.nascer = horas(o.sunrise); s.por = horas(o.sunset); }
  s.trovoada = c >= 95; s.fase = fase(Date.parse(o.dia + 'T21:00Z')); return s;
}

/* ---------- textos ---------- */
const slider = $('hora'); let segue = true; // segue a hora atual até alguém mexer no slider
function mostrar() {
  if (segue) slider.value = relogio().hora;
  const h = +slider.value, o = ler(h), g = (v, u = '') => num(v) ? (Math.round(v) || 0) + u : '--';
  const dm = diaMostrado(); $('local').textContent = CONFIG.local.nome + (dm && dm !== relogio().dia ? `, ${semanaDe(dm, 'long').replace('-feira', '')} ${diaMes(dm)}` : ''); $('qual').textContent = h + 'h'; $('agora').disabled = segue;
  $('temp').textContent = (num(o?.temperature_2m) ? g(o.temperature_2m).replace('-', '−') : '--') + '°';
  const noite = o?.sunrise && (h < horas(o.sunrise) || h > horas(o.sunset));
  $('desc').textContent = o ? (o.weather_code === 0 && noite ? 'Noite limpa' : WMO[o.weather_code] ?? 'Sem descrição') : aPedir ? 'A carregar…' : 'Sem previsão';
  $('sente').textContent = num(o?.apparent_temperature) ? `Sensação de ${g(o.apparent_temperature, '°')}` : '';
  $('chuva').textContent = g(o?.precipitation_probability, '%');
  $('vento').textContent = num(o?.wind_speed_10m) ? `${g(o.wind_speed_10m)} km/h${num(o.wind_direction_10m) ? ' ' + ROSA[Math.round(o.wind_direction_10m / 45) % 8] : ''}` : '--';
  $('hum').textContent = g(o?.relative_humidity_2m, '%');
  $('solinfo').textContent = o?.sunrise ? `Sol ${o.sunrise.slice(11, 16)} às ${o.sunset.slice(11, 16)}` : '';
  slider.setAttribute('aria-valuetext', `${h} horas` + (o ? `, ${g(o.temperature_2m)} graus, ${$('desc').textContent}, chuva ${$('chuva').textContent}, vento ${$('vento').textContent}` : ''));
  alvo = cenario(h); sujo = true; mostrarEstado(); grafico(); semana();
}
function mostrarEstado() {
  const e = $('estado'); let t;
  if (!dados) t = aPedir ? 'A obter a previsão…' : 'Não foi possível obter a previsão e ainda não há nenhuma guardada. Toque aqui para tentar de novo.';
  else {
    const q = relogio(new Date(dados.obtida)), hoje = relogio().dia, quando = `às ${q.hm}` + (q.dia === hoje ? '' : ` de ${diaMes(q.dia)}`), dm = diaBase();
    t = semRede ? `${navigator.onLine === false ? 'Sem internet' : 'Sem ligação à Open-Meteo'}. Previsão guardada, obtida ${quando}.` : `Previsão obtida ${quando}. Dados: Open-Meteo.`;
    if (dm !== hoje) t += ` Mostra o dia ${diaMes(dm)}.`;
  }
  e.textContent = t; e.classList.toggle('aviso', semRede);
}
$('estado').addEventListener('click', atualizar);

/* ---------- gráfico do dia: temperatura (linha) e probabilidade de chuva (barras) ---------- */
let tons = [];
const css = c => `rgb(${c})`;
function grafico() {
  const c = $('grafico'), larg = c.clientWidth, alt = c.clientHeight; if (!larg || !tons.length) return;
  const W = c.width = Math.round(larg / 2), H = c.height = Math.round(alt / 2), x = c.getContext('2d'), d = Array.from({ length: 24 }, (_, h) => ler(h)), T = d.map(o => o?.temperature_2m).filter(num); if (!T.length) return;
  const mn = Math.min(...T), mx = Math.max(...T), X = h => 7 + h / 23 * (W - 14), Y = v => Math.round(3 + (mx - v) / Math.max(4, mx - mn) * (H - 12)), sel = +slider.value;
  d.forEach((o, h) => { const p = o?.precipitation_probability || 0, b = Math.round(p / 100 * (H - 2)), l = Math.max(3, Math.floor(W / 23) - 2); x.fillStyle = css(tons[h === sel ? 6 : 3]); x.fillRect(Math.round(X(h) - l / 2), H - b, l, b); x.fillRect(Math.round(X(h)), H - 1, 1, 1); });
  x.fillStyle = css(tons[12]); let a = null; for (let i = Math.round(X(0)); i <= X(23); i++) { const q = (i - 7) / (W - 14) * 23, h = lim(Math.floor(q), 0, 22), u = d[h]?.temperature_2m, v = d[h + 1]?.temperature_2m; if (!num(u) || !num(v)) { a = null; continue; } const y = Y(u + (v - u) * lim(q - h)); x.fillRect(i, Math.min(y, a ?? y), 1, Math.abs(y - (a ?? y)) + 1); a = y; }
  const s = d[sel]?.temperature_2m; if (num(s)) x.fillRect(Math.round(X(sel)) - 2, Y(s) - 2, 5, 5);
}

/* ---------- semana ---------- */
const semanaDe = (d, f) => new Intl.DateTimeFormat('pt-PT', { weekday: f, timeZone: 'UTC' }).format(new Date(d + 'T12:00Z'));
const NUVEM = ['....###......', '...#####.##..', '..#########..', '.###########.', '.###########.', '..#########..'], VAZIO = '.............';
const ICONES = {
  sol: ['......#......', '..#.......#..', '.....###.....', '....#####....', '#..#######..#', '...#######...', '....#####....', '.....###.....', '..#.......#..', '......#......', VAZIO],
  poucas: ['........#....', '.....#.....#.', '.......###...', '......#####..', '...oo.#####.#', '..ooooo####..', '.oooooooo#...', 'oooooooooo.#.', 'oooooooooo...', '.oooooooo....', VAZIO],
  nuvens: [VAZIO, VAZIO, ...NUVEM, VAZIO, VAZIO, VAZIO], chuva: [...NUVEM, VAZIO, '...o..o..o...', '..o..o..o....', '....o..o..o..', '...o..o..o...'],
  neve: [...NUVEM, VAZIO, '...o...o.....', '.........o...', '..o..o.......', '.......o..o..'], trovoada: [...NUVEM, '......oo.....', '.....oo......', '....oooo.....', '......oo.....', '.....oo......'],
  nevoeiro: [VAZIO, '..#########..', VAZIO, '#########....', VAZIO, '...##########', VAZIO, '.#########...', VAZIO, '....#######..', VAZIO]
};
const icone = c => c >= 95 ? 'trovoada' : c >= 71 && c <= 77 || c === 85 || c === 86 ? 'neve' : c >= 51 ? 'chuva' : c === 45 || c === 48 ? 'nevoeiro' : c === 3 ? 'nuvens' : c > 0 ? 'poucas' : 'sol';
function semana() {
  const cx = $('semana'), base = diaBase(), d = dados?.local.daily, dias = base ? d.time.filter(t => t >= base) : [], g = v => num(v) ? `${Math.round(v) || 0}°`.replace('-', '−') : '--';
  while (cx.children.length > dias.length) cx.lastChild.remove();
  while (cx.children.length < dias.length) { const b = document.createElement('button'), n = document.createElement('span'), c = document.createElement('canvas'), mx = document.createElement('span'), mn = document.createElement('small'); b.type = 'button'; c.width = 13; c.height = 11; b.append(n, c, mx, mn); b.addEventListener('click', () => { escolhido = b.dataset.dia === diaBase() ? null : b.dataset.dia; segue = false; mostrar(); }); cx.append(b); }
  dias.forEach((t, k) => {
    const j = d.time.indexOf(t), b = cx.children[k], [n, c, mx, mn] = b.children, cod = d.weather_code?.[j], hoje = t === relogio().dia, x = c.getContext('2d'), p = d.precipitation_probability_max?.[j]; b.dataset.dia = t;
    n.textContent = hoje ? 'Hoje' : semanaDe(t, 'short').replace('.', '').slice(0, 3); mx.textContent = g(d.temperature_2m_max?.[j]); mn.textContent = g(d.temperature_2m_min?.[j]);
    b.setAttribute('aria-pressed', t === diaMostrado()); b.setAttribute('aria-label', `${hoje ? 'Hoje' : semanaDe(t, 'long')}: ${WMO[cod] ?? 'sem descrição'}, máxima ${mx.textContent}, mínima ${mn.textContent}` + (num(p) ? `, chuva até ${p}%` : ''));
    x.clearRect(0, 0, 13, 11); if (num(cod)) ICONES[icone(cod)].forEach((l, y) => [...l].forEach((q, i) => { if (q !== '.') { x.fillStyle = css(tons[q === '#' ? 12 : 8]); x.fillRect(i, y, 1, 1); } }));
  });
}

/* ---------- cor ---------- */
let iCor = lim(parseInt(le('tempo-cor')) || 0, 0, CONFIG.cores.length - 1);
function pintar() {
  const c = CONFIG.cores[iCor]; tons = rampa(c, TONS); tons.forEach((t, i) => document.documentElement.style.setProperty('--t' + i, css(t)));
  document.querySelector('meta[name=theme-color]').content = css(tons[0]); $('cor').setAttribute('aria-label', `Mudar a cor (agora: ${c.nome})`); sujo = true; grafico(); semana();
}
$('cor').addEventListener('click', () => { iCor = (iCor + 1) % CONFIG.cores.length; guarda('tempo-cor', iCor); pintar(); });

/* ---------- cena: cada píxel ocupa um número inteiro de píxeis do ecrã ---------- */
const tela = $('cena'), ctx = tela.getContext('2d'); let motor = null, alvo = cenario(+slider.value), S = null, sujo = true;
function medir() {
  const p = $('palco'), dpr = devicePixelRatio || 1, lw = p.clientWidth, lh = p.clientHeight; if (!lw || !lh) return;
  let e = Math.max(1, Math.round(lw * dpr / CONFIG.larguraCena));
  while (e > 1 && lh * dpr / e < 245 && lw * dpr / (e - 1) <= 270) e--; // palco baixo: píxeis mais pequenos, para caberem as serras
  const W = Math.ceil(lw * dpr / e), H = Math.max(170, Math.ceil(lh * dpr / e));
  if (motor && motor.W === W && motor.H === H) return; 
  motor = new Motor(W, H); tela.width = motor.W; tela.height = motor.H; tela.style.width = motor.W * e / dpr + 'px'; tela.style.height = motor.H * e / dpr + 'px'; sujo = true;
}
let livre = 0; new ResizeObserver(() => { livre = $('leitura').offsetHeight; sujo = true; }).observe($('leitura')); // o sol e a lua passam por baixo do texto
let espera; new ResizeObserver(() => { clearTimeout(espera); espera = setTimeout(() => { medir(); grafico(); }, motor ? 150 : 0); }).observe($('palco'));
let ant = 0, tempo = 20;
function quadro(agora) {
  requestAnimationFrame(quadro); if (!motor) return; const parado = calmo.matches;
  if (!S) S = { ...alvo }; let muda = false; for (const k in alvo) if (num(alvo[k]) && num(S[k]) && Math.abs(alvo[k] - S[k]) > .003) muda = true;
  if (agora - ant < (muda && !parado ? 32 : 98)) return; const dt = Math.min(.25, (agora - ant) / 1000); ant = agora;
  if (parado && !muda && !sujo) return; sujo = false;
  const f = parado ? 1 : 1 - Math.exp(-dt * 4.5); for (const k in alvo) S[k] = muda && num(alvo[k]) && num(S[k]) && k !== 'fase' ? S[k] + (alvo[k] - S[k]) * f : alvo[k];
  if (!parado) tempo += dt; motor.render(ctx, { ...S, t: tempo, dt: parado ? 0 : dt, livre: (livre + tela.clientHeight - $('palco').clientHeight) * motor.H / tela.clientHeight, calmo: parado, rampa: tons });
}

/* ---------- arranque ---------- */
slider.addEventListener('input', () => { segue = false; mostrar(); });
$('agora').addEventListener('click', () => { segue = true; escolhido = null; mostrar(); });
const rever = () => { if (document.hidden) return; mostrar(); if (Date.now() - ultimaTentativa > (semRede ? 6e4 : 18e5)) atualizar(); };
document.addEventListener('visibilitychange', rever); setInterval(rever, 3e4);
addEventListener('online', atualizar); addEventListener('offline', () => { semRede = true; mostrarEstado(); });
pintar(); medir(); mostrar(); atualizar(); requestAnimationFrame(quadro);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
