{
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';

/* ---------- math ---------- */
const macros = {
  '\\pref': '\\pi_{\\mathrm{ref}}', '\\E': '\\mathbb{E}', '\\KL': '\\operatorname{KL}',
  '\\env': 'U_\\kappa', '\\prox': 'T_\\kappa', '\\aprox': '\\widehat T_\\kappa', '\\A': '\\mathcal{A}'
};
const kopts = display => ({
  displayMode: display, macros, throwOnError: false, strict: 'ignore',
  trust: c => c.command === '\\htmlClass'
});
function renderMath(root) {
  if (!window.katex) return;
  root.querySelectorAll('.m, .M').forEach(el => {
    if (el.dataset.k) return;
    katex.render(el.textContent, el, kopts(el.classList.contains('M')));
    el.dataset.k = '1';
  });
  // inline \( ... \) inside running text
  const skip = /^(SCRIPT|STYLE|PRE|TEXTAREA|svg|OUTPUT)$/;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue.includes('\\(')) return NodeFilter.FILTER_REJECT;
      for (let p = n.parentNode; p && p !== root; p = p.parentNode) {
        if (skip.test(p.nodeName) || (p.classList && p.classList.contains('katex'))) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const parts = n.nodeValue.split(/\\\(([\s\S]*?)\\\)/);
    if (parts.length < 3) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((t, i) => {
      if (i % 2 === 0) { if (t) frag.appendChild(document.createTextNode(t)); return; }
      const s = document.createElement('span');
      katex.render(t, s, kopts(false));
      frag.appendChild(s);
    });
    n.parentNode.replaceChild(frag, n);
  }
}
try { renderMath(document.body); } catch (e) { /* raw TeX stays readable */ }

/* ---------- small SVG helpers ---------- */
function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function clear(svg) { while (svg.firstChild) svg.removeChild(svg.firstChild); }
function frame(svg, ratio, pad) {
  const W = Math.max(240, svg.clientWidth || svg.parentNode.clientWidth || 320);
  const H = Math.round(Math.min(300, Math.max(190, W * ratio)));
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('height', H);
  return { W, H, x0: pad[3], x1: W - pad[1], y0: H - pad[2], y1: pad[0] };
}
const fmt = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);

/* ---------- exact 1D example (paper, Appendix B) ---------- */
const N = 1001, xs = new Float64Array(N), Qv = new Float64Array(N), Pv = new Float64Array(N);
const da = 2 / (N - 1);
const Qf = x => 0.6 * Math.exp(-((x + 0.4) ** 2) / (2 * 0.2 ** 2)) + Math.exp(-((x - 0.55) ** 2) / (2 * 0.04 ** 2));
(() => {
  let s = 0;
  for (let i = 0; i < N; i++) {
    const x = -1 + i * da; xs[i] = x; Qv[i] = Qf(x);
    Pv[i] = 0.55 * Math.exp(-((x + 0.35) ** 2) / (2 * 0.3 ** 2)) + 0.45 * Math.exp(-((x - 0.25) ** 2) / (2 * 0.3 ** 2));
    s += Pv[i];
  }
  for (let i = 0; i < N; i++) Pv[i] /= s * da;
})();

function solve(beta, kappa) {
  const U = new Float64Array(N), T = new Int32Array(N), c = 1 / (2 * kappa);
  for (let i = 0; i < N; i++) {
    let best = -Infinity, bj = i; const ai = xs[i];
    for (let j = 0; j < N; j++) {
      const d = xs[j] - ai, v = beta * Qv[j] - d * d * c;
      if (v > best) { best = v; bj = j; }
    }
    U[i] = best; T[i] = bj;
  }
  const muQ = new Float64Array(N), mup = new Float64Array(N);
  let m1 = -Infinity, m2 = -Infinity;
  for (let i = 0; i < N; i++) { m1 = Math.max(m1, beta * Qv[i]); m2 = Math.max(m2, U[i]); }
  let s1 = 0, s2 = 0;
  for (let i = 0; i < N; i++) {
    muQ[i] = Pv[i] * Math.exp(beta * Qv[i] - m1); s1 += muQ[i];
    mup[i] = Pv[i] * Math.exp(U[i] - m2); s2 += mup[i];
  }
  for (let i = 0; i < N; i++) { muQ[i] /= s1 * da; mup[i] /= s2 * da; }
  let ref = 0, eQ = 0, eQT = 0, eP = 0, ePT = 0, eExpD = 0, eD = 0;
  for (let i = 0; i < N; i++) {
    const qT = Qv[T[i]], D = U[i] - beta * Qv[i];
    ref += Pv[i] * Qv[i]; eQ += muQ[i] * Qv[i]; eQT += muQ[i] * qT;
    eP += mup[i] * Qv[i]; ePT += mup[i] * qT;
    eExpD += muQ[i] * Math.exp(D); eD += muQ[i] * D;
  }
  const r = { ref: ref * da, muQ: eQ * da, muQ_T: eQT * da, mup: eP * da, mup_T: ePT * da };
  r.gap = Math.log(eExpD * da) - eD * da;
  return { U, T, muQ, mup, r, beta, kappa };
}

const K0 = 0.002, KR = 250;                       // kappa = 0.002 * 250^(v/1000), 0.002 .. 0.5
const k2v = k => Math.round(1000 * Math.log(k / K0) / Math.log(KR));
const v2k = v => K0 * KR ** (v / 1000);
let state = { k: 0.02, b: 3 }, sol = null, hover = null;

function pathFrom(g, toY, x) {
  let d = '';
  for (let i = 0; i < N; i += 2) d += (i ? 'L' : 'M') + x(xs[i]).toFixed(1) + ' ' + toY(g(i)).toFixed(1);
  const i = N - 1; d += 'L' + x(xs[i]).toFixed(1) + ' ' + toY(g(i)).toFixed(1);
  return d;
}
function axes(svg, f, x, y, yt, xl) {
  el('path', { d: `M${f.x0} ${f.y1}V${f.y0}H${f.x1}`, class: 'ax' }, svg);
  for (const t of [-1, 0, 1]) {
    el('path', { d: `M${x(t)} ${f.y0}v4`, class: 'ax' }, svg);
    el('text', { x: x(t), y: f.y0 + 17, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = String(t);
  }
  for (const t of yt) {
    el('path', { d: `M${f.x0 - 4} ${y(t)}h4`, class: 'ax' }, svg);
    el('text', { x: f.x0 - 7, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, svg).textContent = String(t);
  }
  el('text', { x: (f.x0 + f.x1) / 2, y: f.H - 2, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = xl;
}
function arrow(svg, x, y, a0, i1, hot) {
  const X0 = x(a0), Y0 = y(Qf(a0)), X1 = x(xs[i1]), Y1 = y(Qv[i1]);
  const mx = (X0 + X1) / 2, my = (Y0 + Y1) / 2, dx = X1 - X0, dy = Y1 - Y0;
  const cx = mx + 0.18 * dy, cy = my - 0.18 * dx - 10;   // gentle arc
  el('path', { d: `M${X0} ${Y0}Q${cx} ${cy} ${X1} ${Y1}`, class: 'arr' + (hot ? ' hot' : ''), 'marker-end': `url(#${hot ? 'mh' : 'mv'})` }, svg);
  el('circle', { cx: X0, cy: Y0, r: 4.2, class: 'a0' + (hot ? ' hot' : '') }, svg);
  el('circle', { cx: X1, cy: Y1, r: 3.6, class: 'a1' + (hot ? ' hot' : '') }, svg);
}
function markers(svg) {
  const defs = el('defs', {}, svg);
  for (const [id, cls] of [['mv', 'f-vio'], ['mh', 'f-org']]) {
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0 0L10 5L0 10z', class: cls }, m);
  }
}

function drawA() {
  const svg = $('pa'); if (!svg || !sol) return; clear(svg); markers(svg);
  const f = frame(svg, 0.72, [10, 8, 30, 34]);
  const x = a => f.x0 + (a + 1) / 2 * (f.x1 - f.x0), y = v => f.y0 - (v + 0.02) / 1.14 * (f.y0 - f.y1);
  const ub = i => sol.U[i] / sol.beta;
  let d = pathFrom(ub, y, x);
  for (let i = N - 1; i >= 0; i -= 2) d += 'L' + x(xs[i]).toFixed(1) + ' ' + y(Qv[i]).toFixed(1);
  el('path', { d: d + 'Z', class: 'f-gain' }, svg);
  axes(svg, f, x, y, [0, 0.5, 1], 'action a');
  el('path', { d: pathFrom(i => Qv[i], y, x), class: 'l-q' }, svg);
  el('path', { d: pathFrom(ub, y, x), class: 'l-u' }, svg);
  for (const a0 of [-0.08, 0.34, 0.76]) {
    const i = Math.round((a0 + 1) / da), i1 = sol.T[i];
    if (Math.abs(xs[i1] - a0) >= 0.02) arrow(svg, x, y, a0, i1, false);
  }
  if (hover !== null) {
    const i = Math.max(0, Math.min(N - 1, Math.round((hover + 1) / da))), i1 = sol.T[i];
    if (Math.abs(xs[i1] - xs[i]) >= 0.004) arrow(svg, x, y, xs[i], i1, true);
    else el('circle', { cx: x(xs[i]), cy: y(Qv[i]), r: 4.2, class: 'a0 hot' }, svg);
  }
  svg._x = { f, inv: px => -1 + 2 * (px - f.x0) / (f.x1 - f.x0) };
}
function drawB() {
  const svg = $('pb'); if (!svg || !sol) return; clear(svg);
  const f = frame(svg, 0.72, [10, 8, 30, 14]);
  let top = 0;
  for (let i = 0; i < N; i++) top = Math.max(top, Pv[i], sol.muQ[i], sol.mup[i]);
  const x = a => f.x0 + (a + 1) / 2 * (f.x1 - f.x0), y = v => f.y0 - v / (top * 1.08) * (f.y0 - f.y1);
  el('path', { d: pathFrom(i => Pv[i], y, x) + `L${x(1)} ${f.y0}L${x(-1)} ${f.y0}Z`, class: 'f-ref' }, svg);
  axes(svg, f, x, y, [], 'action a');
  el('path', { d: pathFrom(i => Pv[i], y, x), class: 'l-ref' }, svg);
  el('path', { d: pathFrom(i => sol.muQ[i], y, x), class: 'l-mq' }, svg);
  el('path', { d: pathFrom(i => sol.mup[i], y, x), class: 'l-mp' }, svg);
}
function drawC() {
  const r = sol.r, rows = [
    ['critic tilt, no edit', r.muQ, 'qn'], ['critic tilt, then edit', r.muQ_T, 'qe'],
    ['envelope tilt, no edit', r.mup, 'un'], ['envelope tilt + edit (SFEdit)', r.mup_T, 'ue'],
    ['reference, no edit', r.ref, 'rf']
  ];
  $('pc').innerHTML = rows.map(([n, v, c]) =>
    `<div class="brow"><span class="nm">${n}</span><span class="tr"><span class="fl ${c}" style="width:${Math.max(0, Math.min(100, v * 100)).toFixed(1)}%"></span></span><span class="v">${fmt(v, 2)}</span></div>`).join('');
  $('gap-out').textContent = fmt(r.gap, 2);
}
function update() {
  sol = solve(state.b, state.k);
  $('kappa-out').textContent = state.k < 0.01 ? state.k.toFixed(4) : state.k < 0.1 ? state.k.toFixed(3) : state.k.toFixed(2);
  $('beta-out').textContent = state.b.toFixed(1);
  document.querySelectorAll('.presets button').forEach(btn => {
    const k = +btn.dataset.k;
    btn.classList.toggle('on', Math.abs(k - state.k) / k < 0.01 && Math.abs(state.b - 3) < 1e-9);
  });
  drawA(); drawB(); drawC();
}
let raf = 0;
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };

if ($('kappa')) {
  const ks = $('kappa'), bs = $('beta');
  ks.addEventListener('input', () => { state.k = v2k(+ks.value); schedule(); });
  bs.addEventListener('input', () => { state.b = +bs.value; schedule(); });
  document.querySelectorAll('.presets button').forEach(btn => btn.addEventListener('click', () => {
    state.k = +btn.dataset.k; state.b = 3; ks.value = k2v(state.k); bs.value = 3; schedule();
  }));
  const pa = $('pa');
  const move = e => {
    if (!pa._x) return;
    const rect = pa.getBoundingClientRect(), vb = pa.viewBox.baseVal;
    const px = (e.clientX - rect.left) * vb.width / rect.width;
    const a = pa._x.inv(px);
    hover = a >= -1 && a <= 1 ? a : null; drawA();
  };
  pa.addEventListener('pointermove', move);
  pa.addEventListener('pointerdown', move);
  pa.addEventListener('pointerleave', () => { hover = null; drawA(); });
  const ro = new ResizeObserver(() => { drawA(); drawB(); });
  ro.observe($('pa').parentNode);
  const start = d => {
    if (d && d.k > 0 && d.b > 0) state = { k: d.k, b: d.b };
    ks.value = k2v(state.k); bs.value = state.b; update();
  };
  start({});
}

/* ---------- quadrature weights (iQAM) ---------- */
function drawW() {
  const svg = $('pw'); if (!svg) return; clear(svg);
  const f = frame(svg, 0.42, [10, 12, 34, 40]);
  const R = 8, x = r => f.x0 + r / R * (f.x1 - f.x0), y = v => f.y0 - v / 1.1 * (f.y0 - f.y1);
  el('path', { d: `M${f.x0} ${f.y1}V${f.y0}H${f.x1}`, class: 'ax' }, svg);
  for (const t of [0, 2, 4, 6, 8]) {
    el('path', { d: `M${x(t)} ${f.y0}v4`, class: 'ax' }, svg);
    el('text', { x: x(t), y: f.y0 + 17, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = String(t);
  }
  for (const t of [0, 0.5, 1]) {
    el('path', { d: `M${f.x0 - 4} ${y(t)}h4`, class: 'ax' }, svg);
    el('text', { x: f.x0 - 7, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, svg).textContent = String(t);
  }
  el('text', { x: (f.x0 + f.x1) / 2, y: f.H - 2, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = 'r = h / t';
  const curve = (g, cls) => {
    let d = '';
    for (let k = 0; k <= 200; k++) { const r = Math.max(1e-6, k / 200 * R); d += (k ? 'L' : 'M') + x(r).toFixed(1) + ' ' + y(g(r)).toFixed(1); }
    el('path', { d, class: cls }, svg);
  };
  curve(() => 1, 'w-e'); curve(r => Math.log1p(r) / r, 'w-x'); curve(r => 1 / (1 + r), 'w-i');
  const lab = (r, v, t, cls, dy) => { el('text', { x: x(r), y: y(v) + dy, class: 'wl ' + cls, 'text-anchor': 'end' }, svg).textContent = t; };
  lab(R, 1, 'direct Euler: 1', 'e', -7);
  lab(R, Math.log1p(R) / R, 'exact: log(1+r)/r', 'x', -8);
  lab(R, 1 / (1 + R), 'iQAM: 1/(1+r)', 'i', -8);
}
if ($('pw')) { drawW(); const rw = new ResizeObserver(drawW); rw.observe($('pw').parentNode); }

/* ---------- results (paper, Figure 3 and Table 1) ---------- */
const SCORES = [  // final aggregate success (%), 50 tasks
  ['SFEdit', 87.6],
  ['SFEdit (QAM)', 85.2],
  ['QAM-E', 83.8],
  ['iQAM', 81.5],
  ['QAM', 80.7],
  ['TRQAM', 79.7],
  ['EXPO', 76.2],
  ['FQL', 72.7],
  ['RLPD', 68.6],
  ['DSRL', 62.1],
  ['IFQL', 47.0],
  ['BAM', 43.5],
  ['QSM', 16.9]
];
const hbars = (id, rows, max) => {
  const box = $(id); if (!box) return;
  box.innerHTML = rows.map(([n, v, c]) =>
    `<div class="hb ${c || ''}"><span class="nm">${n}</span><span class="tr"><span class="fl" style="width:${(v / max * 100).toFixed(1)}%"></span></span><span class="v">${v.toFixed(1)}</span></div>`).join('');
};
hbars('agg', SCORES.map(r => [r[0], r[1], r[0] === 'SFEdit' ? 'us' : r[0] === 'QAM' ? 'qam' : '']), 100);
const O2O_COLS = ['am-giant', 'hm-med.', 'hm-large', 'cube-2', 'cube-3', 'cube-4', 'puz-4', 'Overall'];
// [offline, online, bold?]
const O2O = [
  ['QAM (released)', [[18, 53], [67, 83], [11, 21], [64, 100, 1], [3, 70], [3, 71], [0, 3], ['23.8', '57.3']]],
  ['QAM-E (released)', [[1, 95], [59, 83], [2, 16], [65, 100, 1], [5, 79, 1], [7, 79], [39, 99], ['25.3', '78.7']]],
  ['QAM', [[5, 56], [66, 84], [2, 54], [64, 100, 1], [5, 77], [14, 60], [11, 73], ['24.0', '71.9']], 'sep'],
  ['QAM-E', [[1, 96, 1], [62, 85], [1, 29], [65, 100, 1], [6, 68], [0, 79], [35, 100, 1], ['24.4', '79.7']]],
  ['SFEdit', [[0, 96, 1], [65, 90, 1], [1, 65, 1], [41, 100, 1], [5, 74], [4, 80, 1], [33, 100, 1], ['21.3', '86.4', 1]], 'us']
];
if ($('o2o')) {
  $('o2o').innerHTML = '<thead><tr><th></th>' + O2O_COLS.map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>' +
    O2O.map(([n, cells, c]) => `<tr class="${c || ''}"><td>${n}</td>` + cells.map(([a, b, bold]) =>
      `<td>${a}<span class="to">→</span>${bold ? `<b>${b}</b>` : b}</td>`).join('') + '</tr>').join('') + '</tbody>';
}
hbars('screw', [['Frozen π0.5', 28.9, 'ref'], ['Student', 35.6, 'ref'], ['DSRL', 40.0], ['RLT', 58.9], ['QAM', 67.8, 'qam'], ['SFEdit', 84.4, 'us']], 100);
hbars('plate', [['Frozen π0.5', 17.8, 'ref'], ['DSRL', 33.3], ['RLT', 37.8], ['QAM', 44.4, 'qam'], ['SFEdit', 51.1, 'us']], 100);

/* ---------- BibTeX copy ---------- */
const cb = $('copy-bib');
if (cb) cb.addEventListener('click', async () => {
  const txt = $('bib-text').textContent;
  try { await navigator.clipboard.writeText(txt); cb.textContent = 'Copied'; }
  catch (e) {
    const r = document.createRange(); r.selectNodeContents($('bib-text'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); cb.textContent = 'Selected';
  }
  setTimeout(() => { cb.textContent = 'Copy'; }, 1600);
});
}

/* ---------- robot reel: arrows, dots ---------- */
(() => {
  const reel = document.getElementById('reel'); if (!reel) return;
  const clips = [...reel.querySelectorAll('.clip')];
  const prev = reel.parentNode.querySelector('.prev'), next = reel.parentNode.querySelector('.next');
  const dots = document.getElementById('reel-dots');
  dots.innerHTML = clips.map(() => '<i></i>').join('');
  const cur = () => {
    const mid = reel.scrollLeft + reel.clientWidth / 2;
    let best = 0, bd = Infinity;
    clips.forEach((c, i) => { const d = Math.abs(c.offsetLeft - reel.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const sync = () => {
    const i = cur();
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    prev.disabled = reel.scrollLeft < 4;
    next.disabled = reel.scrollLeft + reel.clientWidth > reel.scrollWidth - 4;
  };
  const go = d => {
    const i = Math.max(0, Math.min(clips.length - 1, cur() + d)), c = clips[i];
    reel.scrollTo({ left: c.offsetLeft - reel.offsetLeft - (reel.clientWidth - c.offsetWidth) / 2 });
  };
  prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
  reel.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } });
  reel.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  addEventListener('resize', sync); sync();
})();

/* ---------- short robot clips: play while visible (not with reduced motion) ---------- */
(() => {
  const vids = document.querySelectorAll('video[data-autoplay]');
  if (!vids.length || !('IntersectionObserver' in window)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver(es => es.forEach(e => {
    const v = e.target;
    if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause();
  }), { threshold: 0.4 });
  vids.forEach(v => io.observe(v));
})();
