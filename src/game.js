{
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const nf = new Intl.NumberFormat('tr-TR', {maximumFractionDigits: 3, useGrouping: 'always'}), fmt = n => nf.format(n);
const CATS = {futbol: 'Futbol', basket: 'Basketbol', tenis: 'Tenis', boks: 'Boks', mma: 'MMA', diger: 'Karışık'};
const COLORS = ['#dff24a', '#7fd4ff', '#ff9ec4', '#ffffff', '#8ff0b4', '#ffb347', '#c9a8ff', '#ff7d6b', '#5be0d6', '#e3c9a0'];
const PTS = [10, 7, 5, 4, 3, 2, 1], EXACT = 5, MAXP = 10;
const Q = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));
const store = (k, v, s = localStorage) => { try { if (v === undefined) return JSON.parse(s.getItem('tr.' + k)); if (v === null) s.removeItem('tr.' + k); else s.setItem('tr.' + k, JSON.stringify(v)); } catch { return null; } };
const ses = (k, v) => store(k, v, sessionStorage);
const rid = n => { const a = new Uint8Array(n), h = 'ABCDEFGHJKLMNPRSTUVYZ23456789'; crypto.getRandomValues(a); return [...a].map(x => h[x % h.length]).join(''); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

let me = ses('pid') || rid(12); ses('pid', me);
let name = store('name') || '', muted = !!store('mute');
let code = '', S = null, isHost = false, seen = {}, lastState = 0, lastPub = 0, lastHello = 0, opened = 0, dl = 0;
let draft = '', ans = ses('ans') || null, key = '', msg = '', hostGone = false, buzz = '', pseq = 0;

/* ---------- ses, titreşim, ekranı açık tutma ---------- */
let ac;
function beep(f, d = .09, when = 0, type = 'triangle') {
  if (muted || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + when;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
}
let lock;
async function keepAwake() { try { if (!lock && code) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => lock = null; } } catch {} }
addEventListener('pointerdown', () => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} keepAwake(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { Net.wake(); keepAwake(); hello(true); } });

/* ---------- kurucu tarafı ---------- */
const now = () => Date.now();
const online = p => p.id === me || now() - (seen[p.id] || 0) < 9000;
function publish() {
  if (!isHost) return;
  lastPub = lastState = now();
  S.seq = Math.max(now(), (S.seq || 0) + 1);
  S.left = S.phase === 'q' ? Math.max(0, dl - now()) : 0;
  S.players.forEach(p => p.on = online(p));
  ses('host', {code, S, dl});
  Net.send('s', S);
}
function addPlayer(id, nm) {
  nm = String(nm || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Oyuncu';
  let p = S.players.find(p => p.id === id);
  if (p) return p;
  // Aynı isimle geri dönen, bağlantısı kopmuş oyuncu puanını geri alır
  p = S.players.find(p => p.name === nm && !online(p));
  if (p) { p.id = id; return p; }
  if (S.players.length >= MAXP) return null;
  const base = nm; let i = 2; while (S.players.some(p => p.name === nm)) nm = base + ' ' + i++;
  const used = S.players.map(p => p.c), c = COLORS.findIndex((_, i) => !used.includes(i));
  p = {id, name: nm, c, score: 0, on: true, ok: false}; S.players.push(p); return p;
}
const roundKey = () => S.gid + ':' + S.round;
let answers = {};
function fromPlayer(m) {
  const id = String(m.id || '').slice(0, 20); if (!id) return;
  if (m.bye) { seen[id] = 0; if (S.phase === 'lobby') S.players = S.players.filter(p => p.id !== id); publish(); return paint(); }
  const was = S.players.length, old = S.players.find(p => p.id === id), wasOn = old && online(old);
  const p = addPlayer(id, m.name);
  if (!p) return;
  seen[id] = now();
  let ch = !old || !wasOn || was !== S.players.length;
  if (S.phase === 'q' && m.a && m.a.k === roundKey() && Number.isFinite(m.a.v) && !(id in answers)) { answers[id] = Math.min(Math.abs(m.a.v), 1e12); p.ok = true; ch = true; }
  if (ch) { publish(); paint(); }
}
function deckNext() {
  let hist = store('used') || [];
  const pool = QUESTIONS.filter(q => S.set.cats.includes(q.c) && !S.used.includes(q.id));
  if (!pool.length) return null;
  let fresh = pool.filter(q => !hist.includes(q.id));
  if (!fresh.length) { hist = hist.filter(id => !pool.some(q => q.id === id)); fresh = pool; }
  // Branşlar sırayla dönsün: bu oyunda en az sorulan branştan seç
  const cnt = c => S.used.filter(id => Q[id].c === c).length;
  const cs = shuffle([...new Set(fresh.map(q => q.c))]).sort((a, b) => cnt(a) - cnt(b));
  const q = shuffle(fresh.filter(q => q.c === cs[0]))[0];
  store('used', [...hist, q.id]);
  return q;
}
function nextRound() {
  if (!isHost) return;
  const q = S.round < S.set.n ? deckNext() : null;
  if (!q) { S.phase = 'end'; publish(); return paint(); }
  S.round++; S.qid = q.id; S.used.push(q.id); S.phase = 'q'; S.res = null; answers = {};
  S.players.forEach(p => p.ok = false);
  dl = now() + S.set.sec * 1000; publish(); paint();
}
function startGame() {
  const avail = QUESTIONS.filter(q => S.set.cats.includes(q.c)).length;
  S.gid = rid(6); S.round = 0; S.used = []; S.total = Math.min(S.set.n, avail);
  S.players.forEach(p => p.score = 0); nextRound();
}
const errOf = (a, v) => Array.isArray(a) ? (v < a[0] ? a[0] - v : v > a[1] ? v - a[1] : 0) : Math.abs(v - a);
function score(q, given) {
  const r = given.map(({id, g}) => ({id, g, err: g == null ? null : +errOf(q.a, g).toFixed(6)}));
  r.sort((a, b) => (a.err ?? Infinity) - (b.err ?? Infinity) || 0);
  r.forEach((x, i) => {
    x.rank = x.err == null ? null : i && r[i - 1].err === x.err ? r[i - 1].rank : i + 1;
    x.pts = x.err == null ? 0 : (PTS[x.rank - 1] ?? 1) + (x.err === 0 ? EXACT : 0);
  });
  return r;
}
function reveal() {
  S.res = score(Q[S.qid], S.players.map(p => ({id: p.id, g: answers[p.id] ?? null})));
  S.res.forEach(r => S.players.find(p => p.id === r.id).score += r.pts);
  S.phase = 'rev'; publish(); paint();
}

/* ---------- oyuncu tarafı ---------- */
function hello(force) {
  if (!code || (!force && now() - lastHello < 2500)) return;
  lastHello = now();
  const m = {id: me, name, a: ans, n: ++pseq};
  if (isHost) fromPlayer(m); else Net.send('p', m);
}
function onMsg(ch, m) {
  if (ch === 'p') { if (isHost && m.id !== me) fromPlayer(m); return; }
  if (ch !== 's' || !Array.isArray(m.players) || !m.set || (m.qid && !Q[m.qid])) return;
  if (m.host === me && isHost) return;
  if (S) {
    if (m.ep < S.ep) return;
    if (m.ep === S.ep && m.host !== S.host && m.host > S.host) return;
    if (m.ep === S.ep && m.host === S.host && m.seq <= S.seq) return;
  }
  if (isHost) { isHost = false; ses('host', null); }
  const fresh = !S;
  S = m; lastState = now(); hostGone = !!m.bye;
  if (S.phase === 'q') { const d = now() + S.left; if (Math.abs(d - dl) > 700) dl = d; }
  if (fresh) hello(true);
  paint();
}
function submit() {
  if (!S || S.phase !== 'q' || locked()) return;
  const v = parse(); if (v == null) return;
  ans = {k: roundKey(), v}; ses('ans', ans); beep(520); beep(780, .12, .08); navigator.vibrate?.(25);
  hello(true); paint();
}
const locked = () => !!(S && ans && ans.k === roundKey());
const parse = () => draft === '' || draft === ',' ? null : Number(draft.replace(',', '.'));
const pretty = () => { if (!draft) return ''; const [i, d] = draft.split(','); return fmt(+i || 0) + (d !== undefined ? ',' + d : ''); };
function press(k) {
  if (!S || S.phase !== 'q' || locked()) return;
  if (k === 'del') draft = draft.slice(0, -1);
  else if (k === ',') { if (!draft.includes(',')) draft = (draft || '0') + ','; }
  else if (draft.replace(',', '').length < 10 && !(/,\d{3}$/.test(draft))) draft = draft === '0' ? k : draft + k;
  beep(300, .04); patchQ();
}

/* ---------- oda ---------- */
function enter(c, host) {
  code = c; msg = ''; hostGone = false; opened = lastState = now(); seen = {}; key = '';
  ses('room', code); try { history.replaceState(null, '', '#' + code); } catch {}
  Net.open(code, onMsg, () => { if (Net.up()) hello(true); if (isHost) publish(); status(); });
  isHost = !!host; paint(); keepAwake();
}
function create() {
  const set = store('set') || {n: 10, sec: 30, cats: Object.keys(CATS)};
  S = {ep: 1, seq: 0, host: me, phase: 'lobby', set, gid: '', round: 0, total: 0, qid: null, used: [], players: [], res: null};
  isHost = true; addPlayer(me, name); enter(rid(5), true); publish();
}
function join(c) {
  c = c.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 5) { msg = 'Oda kodu 5 karakter olmalı.'; return paint(true); }
  S = null; enter(c, false);
}
function leave() {
  if (isHost && S) { S.bye = true; publish(); } else if (code) Net.send('p', {id: me, bye: 1});
  const n = Net.cs; Net.cs = []; setTimeout(() => n.forEach(c => c.end()), 400);
  code = ''; S = null; isHost = false; draft = ''; ses('room', null); ses('host', null);
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  paint(true);
}
function takeOver() {
  S = JSON.parse(JSON.stringify(S)); S.ep++; S.host = me; delete S.bye; isHost = true; hostGone = false; answers = {};
  S.players.forEach(p => { if (p.on) seen[p.id] = now(); if (S.phase === 'q') p.ok = false; });
  if (S.phase === 'q') dl = Math.max(dl, now() + 12000);
  hello(true); publish(); key = ''; paint();
}

/* ---------- ekranlar ---------- */
const ic = (c, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 100 100" aria-hidden="true"><use href="#i-${c}"/></svg>`;
const dot = p => `<i class="dot" style="background:${COLORS[p.c] || '#fff'}"></i>`;
const P = id => S.players.find(p => p.id === id) || {name: '?', c: 3};
const bar = () => `<header class="bar"><b>${esc(code)}</b><span id="net"></span><button class="tiny" data-a="mute">${muted ? 'Sesi aç' : 'Sesi kapat'}</button><button class="tiny" data-a="ask-leave">Çık</button></header>`;
const wait = t => `<p class="wait">${t}</p>`;

function home() {
  const h = location.hash.slice(1).toUpperCase(), inv = /^[A-Z0-9]{5}$/.test(h) ? h : '';
  return `<main class="home"><div class="hero"><h1>Tahmin Ringi</h1><p>Sporun tuhaf sayıları. En yakın tahmin en çok puanı alır.</p>
  ${ic('tenis', 'h1')}${ic('basket', 'h2')}${ic('boks', 'h3')}</div>
  <form class="panel" id="f"><label for="nm">Adın</label><input id="nm" maxlength="14" autocomplete="nickname" placeholder="Örneğin Kaptan" value="${esc(name)}">
  ${inv ? `<button class="big" data-a="join">${inv} odasına katıl</button><input id="cd" type="hidden" value="${inv}"><button class="line" data-a="create" type="button">Yeni oda kur</button>`
  : `<button class="big" data-a="create" type="button">Oda kur</button><label for="cd">Oda kodun varsa</label><div class="row"><input id="cd" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="KOD"><button class="line" data-a="join">Katıl</button></div>`}
  <p class="err" role="alert">${esc(msg)}</p></form></main>`;
}
function joining() {
  return `${bar()}<main class="mid">${ic('basket', 'spin')}<h2>Odaya bağlanılıyor</h2><p id="jw"></p></main>`;
}
const link = () => location.protocol.startsWith('http') ? location.origin + location.pathname + '#' + code : '';
function qr() {
  if (!link()) return '';
  const q = qrcode(0, 'M'); q.addData(link()); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="Oda bağlantısının karekodu"><path d="${d}"/></svg>`;
}
function lobby() {
  const s = S.set, seg = (k, vs, u) => `<div class="seg">${vs.map(v => `<button data-a="set" data-k="${k}" data-v="${v}" aria-pressed="${s[k] === v}" ${isHost ? '' : 'disabled'}>${v}${u}</button>`).join('')}</div>`;
  return `${bar()}<main class="lobby"><section class="ticket"><div><p>Oda kodu</p><h2 class="code">${esc(code)}</h2><button class="line" data-a="share" id="sh">Daveti paylaş</button></div>${qr()}</section>
  <section class="panel"><h3>Oyuncular</h3><ul class="chips">${S.players.map(p => `<li class="${p.on ? '' : 'off'}">${dot(p)}${esc(p.name)}${p.id === S.host ? ' <small>kurucu</small>' : ''}</li>`).join('')}</ul>
  <h3>Soru sayısı</h3>${seg('n', [5, 10, 15, 20], '')}<h3>Cevap süresi</h3>${seg('sec', [20, 30, 45, 60], ' sn')}
  <h3>Branşlar</h3><div class="cats">${Object.entries(CATS).map(([k, v]) => `<button data-a="cat" data-v="${k}" aria-pressed="${s.cats.includes(k)}" ${isHost ? '' : 'disabled'}>${ic(k)}${v}</button>`).join('')}</div>
  <p class="how">Birinci 10, ikinci 7, üçüncü 5 puan alır, sonrası azalır. Tam isabete 5 puan ek.</p></section>
  <div class="foot">${isHost ? '<button class="big" data-a="start">Oyunu başlat</button>' : wait('Kurucu oyunu başlatınca soru gelecek.')}</div></main>`;
}
function question() {
  const q = Q[S.qid], L = locked();
  return `${bar()}<main class="q"><div class="qh">${ic(q.c, 'qi')}<div><p>${CATS[q.c]} · ${S.round}/${S.total}</p><h2>${esc(q.q)}</h2></div></div>
  <div class="clock"><i id="tb"></i><b id="ts"></b></div>
  <div class="disp ${L ? 'locked' : ''}" aria-live="polite"><b id="dv"></b><span>${esc(q.u)}</span></div>
  ${L ? `<div class="mid"><h3>Tahminin kilitlendi</h3><p>Diğerleri bekleniyor.</p></div>` : `<div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map(k => `<button data-a="key" data-v="${k}" ${k === 'del' ? 'aria-label="Sil"' : ''}>${k === 'del' ? 'Sil' : k}</button>`).join('')}</div><button class="big" data-a="lock" id="lk">Tahmini kilitle</button>`}
  <ul class="chips sm" id="who"></ul></main>`;
}
function patchQ() {
  const v = $('#dv'); if (!v) return;
  v.textContent = locked() ? fmt(ans.v) : pretty() || '?'; v.classList.toggle('empty', !locked() && !draft);
  const b = $('#lk'); if (b) b.disabled = parse() == null;
  $('#who').innerHTML = S.players.map(p => `<li class="${p.ok ? 'ok' : ''} ${p.on ? '' : 'off'}">${dot(p)}${esc(p.name)}${p.ok ? ' <small>hazır</small>' : ''}</li>`).join('');
}
function result() {
  const q = Q[S.qid], A = Array.isArray(q.a), mid = A ? (q.a[0] + q.a[1]) / 2 : q.a, mx = Math.max(...S.res.map(r => r.err || 0), 1e-9);
  const last = S.round >= S.total, tot = [...S.players].sort((a, b) => b.score - a.score);
  return `${bar()}<main class="res"><p class="ask">${esc(q.q)}</p><div class="ans">${ic(q.c, 'ai')}<h2>${A && q.a[1] !== q.a[0] ? fmt(q.a[0]) + '–' + fmt(q.a[1]) : fmt(q.a)} <small>${esc(q.u)}</small></h2></div>
  <p class="note">${esc(q.n)}</p><p class="src">Kaynak: <a href="${esc(q.s[1])}" target="_blank" rel="noopener noreferrer">${esc(q.s[0])}</a></p>
  <section class="panel"><ol class="rows">${S.res.map(r => { const p = P(r.id), side = r.err ? (r.g < mid ? -1 : 1) : 0, x = 50 + side * 44 * Math.pow((r.err || 0) / mx, .28);
    return `<li class="${r.id === me ? 'me' : ''}"><span class="nm">${dot(p)}${esc(p.name)}</span><span class="g">${r.g == null ? 'cevap yok' : fmt(r.g)}</span><b class="p">+${r.pts}</b>
    ${r.g == null ? '' : `<span class="tr"><i style="left:${x}%;background:${COLORS[p.c] || '#fff'}"></i></span><span class="d">${r.err ? fmt(r.err) + (side < 0 ? ' az' : ' fazla') : 'tam isabet!'}</span>`}</li>`; }).join('')}</ol>
  <h3>Puan durumu</h3><ul class="tot">${tot.map(p => `<li>${dot(p)}<span>${esc(p.name)}</span><b>${p.score}</b></li>`).join('')}</ul></section>
  <div class="foot">${isHost ? `<button class="big" data-a="next">${last ? 'Sonuçları gör' : 'Sonraki soru'}</button>` : wait('Kurucu devam ettirecek.')}</div></main>`;
}
function end() {
  const t = [...S.players].sort((a, b) => b.score - a.score), rk = p => t.findIndex(x => x.score === p.score) + 1, w = t.filter(p => p.score === t[0].score);
  const pod = [t[1], t[0], t[2]];
  return `${bar()}<main class="end"><h2>${w.length > 1 ? 'Kemer paylaşıldı' : 'Kemer ' + esc(w[0].name) + ' için!'}</h2>
  <div class="pod">${pod.map(p => p ? `<div class="r${rk(p)}"><span>${esc(p.name)}</span><div style="background:${COLORS[p.c]}"><b>${rk(p)}</b><small>${p.score} puan</small></div></div>` : '<div></div>').join('')}</div>
  ${t.length > 3 ? `<section class="panel"><ul class="tot">${t.slice(3).map(p => `<li>${rk(p)}. ${dot(p)}<span>${esc(p.name)}</span><b>${p.score}</b></li>`).join('')}</ul></section>` : ''}
  <div class="foot">${isHost ? '<button class="big" data-a="again">Yeni oyun</button>' : wait('Kurucu yeni oyun açabilir.')}</div></main>`;
}
function status() {
  const e = $('#net'); if (!e) return;
  const n = Net.up(); e.textContent = n ? 'bağlı' : 'bağlanıyor…'; e.className = n ? '' : 'bad';
}
function paint(force) {
  let k = !code ? 'home' : !S ? 'join' : S.phase + (S.phase === 'q' ? S.gid + S.round + locked() : S.phase === 'lobby' ? JSON.stringify([S.set, S.players, S.host]) : S.gid + S.round) + isHost;
  if (force || k !== key) {
    const phaseNew = S && buzz !== S.phase + S.gid + S.round;
    if (S?.phase === 'q' && phaseNew) { draft = ''; beep(660, .2); }
    if (S?.phase === 'rev' && phaseNew) { const r = S.res.find(r => r.id === me); if (r?.rank === 1) [523, 659, 784].forEach((f, i) => beep(f, .18, i * .1)); else beep(240, .25); navigator.vibrate?.(r?.rank === 1 ? [40, 40, 40] : 30); }
    if (S) buzz = S.phase + S.gid + S.round;
    const scroll = key.slice(0, 3) === k.slice(0, 3) ? scrollY : 0;
    key = k;
    app.innerHTML = !code ? home() : !S ? joining() : {lobby, q: question, rev: result, end}[S.phase]();
    scrollTo(0, scroll);
  }
  if (S?.phase === 'q') patchQ();
  status(); banner();
}
function banner() {
  const b = $('#ban'), show = code && S && !isHost && hostGone;
  if (b.hidden === !show) return;
  b.hidden = !show;
}

/* ---------- döngü ---------- */
let lastTick = 0;
setInterval(() => {
  if (!code) return;
  hello();
  if (isHost) {
    if (S.phase === 'q') {
      const on = S.players.filter(online);
      if (on.length && on.every(p => p.id in answers) || now() > dl + 1600) reveal();
    }
    if (S.phase === 'lobby') { const a = S.players.filter(p => p.id === me || now() - (seen[p.id] || 0) < 25000); if (a.length !== S.players.length) { S.players = a; publish(); } }
    if (now() - lastPub > 2000) { publish(); paint(); }
  } else if (S && !hostGone && now() - lastState > 10000 && Net.up()) { hostGone = true; paint(); }
  if (!S) {
    const w = now() - opened, e = $('#jw');
    if (e) e.textContent = w < 9000 ? 'Birkaç saniye sürebilir.' : !Net.up() ? 'Sunucuya ulaşılamıyor. İnternetini ya da Wi-Fi yerine mobil veriyi dene.' : 'Bu kodla açık bir oda bulunamadı. Kodu ve kurucunun ekranının açık olduğunu kontrol et.';
  }
  if (S?.phase === 'q') {
    const l = Math.max(0, dl - now()), s = Math.ceil(l / 1000), t = $('#ts');
    if (t) { t.textContent = s; $('#tb').style.transform = `scaleX(${Math.min(1, l / (S.set.sec * 1000))})`; t.parentNode.classList.toggle('hot', s <= 5); }
    if (s !== lastTick && s <= 5 && s > 0 && !locked()) beep(880, .06);
    lastTick = s;
    if (l === 0 && !locked() && parse() != null) submit(); // süre bitti: yazılan tahmin gider
  }
}, 200);

/* ---------- olaylar ---------- */
function saveName() { name = ($('#nm')?.value || '').trim().slice(0, 14); if (!name) { msg = 'Önce adını yaz.'; paint(true); $('#nm').focus(); return false; } store('name', name); msg = ''; return true; }
const acts = {
  create: () => saveName() && create(),
  join: () => { const c = $('#cd').value; if (saveName()) join(c); },
  mute: b => { muted = !muted; store('mute', muted); b.textContent = muted ? 'Sesi aç' : 'Sesi kapat'; },
  'ask-leave': () => $('#dlg').showModal(), leave: () => { $('#dlg').close(); leave(); }, stay: () => $('#dlg').close(),
  set: b => { S.set[b.dataset.k] = +b.dataset.v; store('set', S.set); publish(); paint(); },
  cat: b => { const c = S.set.cats, v = b.dataset.v; if (c.includes(v)) { if (c.length > 1) S.set.cats = c.filter(x => x !== v); } else c.push(v); store('set', S.set); publish(); paint(); },
  async share(b) {
    const url = link(), text = `Tahmin Ringi’ne gel! Oda kodu: ${code}`;
    try { if (navigator.share) return await navigator.share(url ? {text, url} : {text}); await navigator.clipboard.writeText(text + (url ? '\n' + url : '')); b.textContent = 'Kopyalandı'; } catch {}
  },
  start: startGame, next: nextRound, key: b => press(b.dataset.v), lock: submit, take: takeOver,
  again: () => { S.phase = 'lobby'; S.gid = ''; S.round = 0; S.res = null; S.players.forEach(p => { p.score = 0; p.ok = false; }); publish(); paint(); }
};
addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { e.preventDefault(); const h = ['set', 'cat', 'start', 'next', 'again'].includes(b.dataset.a); if (!h || isHost) acts[b.dataset.a](b); } });
addEventListener('submit', e => { e.preventDefault(); $('#cd')?.value ? acts.join() : acts.create(); });
addEventListener('keydown', e => {
  if (S?.phase !== 'q' || locked() || e.ctrlKey || e.metaKey || $('#dlg').open) return;
  if (/^\d$/.test(e.key)) press(e.key); else if (e.key === ',' || e.key === '.') press(','); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') submit(); else return;
  e.preventDefault();
});
addEventListener('hashchange', () => { if (!code) paint(true); });

/* ---------- açılış: sayfa yenilendiyse odaya dön ---------- */
const h = ses('host'), room = ses('room');
if (h && h.code === room && name) { S = h.S; delete S.bye; dl = h.dl; if (S.phase === 'q') S.players.forEach(p => p.ok = false); S.players.forEach(p => seen[p.id] = now()); enter(room, true); }
else if (room && name) enter(room, false);
else paint();
window.TR = {score, QUESTIONS, get S() { return S; }};
}
