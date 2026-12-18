/* Fhenix · Landing v4 — motion layer, built to the Fhenix landing motion spec.
   One idea: a cyan plane turns engraving into ciphertext.
   Three languages: engraving reveal (ease-ink), cipher churn (stepped 80–120 ms ticks),
   and the plane (the only switch between modes).
   Tokens: ease-precise (.2,0,0,1) · ease-ink (.45,0,.2,1) · 160/320/640/1200 ms · stagger 60 ms.
   Every loop pauses off screen; cipher redraws are capped at 10 fps; reduced motion shows final frames. */
(() => {
  'use strict';
  const root = document.documentElement;
  root.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const HEX = '0123456789abcdef';
  const CIPH = '0123456789abcdef....';
  const rnd = s => s[(Math.random() * s.length) | 0];
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const bez = (x1, y1, x2, y2) => t => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3 - t;
      const dx = 3 * (1 - u) ** 2 * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
      if (Math.abs(x) < 1e-5) break;
      u = clamp(u - x / (dx || 1e-6));
    }
    return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3;
  };
  const EP = bez(.2, 0, 0, 1), EI = bez(.45, 0, .2, 1);
  const div = (cls, parent) => { const d = document.createElement('div'); d.className = cls; if (parent) parent.appendChild(d); return d; };
  const fontsReady = (document.fonts ? Promise.all([document.fonts.load('500 20px "Geist Mono"'), document.fonts.ready]) : Promise.resolve()).catch(() => {});

  /* ---------- loop registry: only visible things animate ---------- */
  const vis = new Map();
  const vio = new IntersectionObserver(es => es.forEach(e => vis.set(e.target, e.isIntersecting)), { rootMargin: '120px 0px' });
  const watch = el => { if (!vis.has(el)) { vis.set(el, false); vio.observe(el); } return el; };
  const seen = el => vis.get(el);
  const ticks = new Set();      // cipher tick, ~10 fps
  const frames = new Set();     // smooth frame work
  setInterval(() => ticks.forEach(f => f()), 100);
  const loop = now => { frames.forEach(f => f(now)); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  /* ---------- stage: each illustration drawn at its Figma size, then scaled ---------- */
  // crop (optional): on phones show only a window of the drawing, crop.w wide, starting at st.cx
  const stage = (fig, W, H, crop) => {
    fig.classList.add('stagefig');
    const st = div('stage', fig);
    st.style.width = W + 'px'; st.style.height = H + 'px';
    const mq = crop && matchMedia('(max-width:760px)');
    st.cx = 0; st.vw = W; st.cropped = false;
    st.place = () => { st.style.transform = `translate(${(-st.cx * st.k).toFixed(2)}px,0) scale(${st.k})`; };
    const fit = () => {
      st.cropped = !!(mq && mq.matches);
      st.vw = st.cropped ? crop.w : W;
      if (!st.cropped) st.cx = 0; else if (crop.x != null) st.cx = crop.x;
      fig.style.aspectRatio = `${st.vw}/${H}`;
      fig.classList.toggle('cropped', st.cropped);
      st.k = fig.clientWidth / st.vw; st.place();
    };
    new ResizeObserver(fit).observe(fig); if (mq) mq.addEventListener('change', fit); fit();
    return st;
  };
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const sheet = async (src, W, H) => {
    const img = await loadImg(src);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    ctx.getImageData(0, 0, 1, 1); // throws early if tainted
    return { c, ctx, W, H, S: c.width / W };
  };
  const canvas = (sh, cls) => {
    const c = document.createElement('canvas');
    c.width = sh.c.width; c.height = sh.c.height;
    c.style.width = sh.W + 'px'; c.style.height = sh.H + 'px';
    if (cls) c.className = cls;
    return c;
  };
  const poly = (ctx, pts, S) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)); ctx.closePath(); };
  const grow = (pts, d) => { const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length; return pts.map(([x, y]) => { const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; return [x + dx / l * d, y + dy / l * d]; }); };
  const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const drawLayer = (c, sh, o = {}) => {
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.save();
    if (o.clip) { x.beginPath(); o.clip.forEach(p => { p.forEach(([px, py], i) => i ? x.lineTo(px * sh.S, py * sh.S) : x.moveTo(px * sh.S, py * sh.S)); x.closePath(); }); x.clip(); }
    if (o.rect) { x.beginPath(); x.rect(...o.rect.map(v => v * sh.S)); x.clip(); }
    x.drawImage(sh.c, 0, 0);
    x.restore();
    if (o.minus) { x.save(); x.globalCompositeOperation = 'destination-out'; o.minus.forEach(p => { poly(x, p, sh.S); x.fill(); }); x.restore(); }
  };

  /* ---------- the shared ASCII / cipher renderer ----------
     The Figma exports carry the ASCII layers as pixels. This finds their 6×10 (or 10×16) grid,
     reads each cell's ground and glyph colour, and re-draws cells in place, so the drawing
     keeps its Figma structure while the characters stay live. */
  const isConf = (r, g, b) => r < 40 && g > 22 && g < 95 && b > 38 && b < 120 && b >= g;
  const isAccent = (r, g, b) => g > 70 && b > 70 && g - r > 40 && b - r > 40;
  const grid = (sh, o) => {
    const { ctx, S } = sh;
    const cw = Math.round((o.cw || 6) * S), ch = Math.round((o.ch || 10) * S);
    const [bx, by, bw, bh] = (o.box || [0, 0, sh.W, sh.H]).map(v => Math.round(v * S));
    const d = ctx.getImageData(bx, by, bw, bh).data;
    const at = (x, y) => ((y - by) * bw + (x - bx)) * 4;
    const colP = new Float64Array(cw), rowP = new Float64Array(ch);
    for (let y = by; y < by + bh; y += 2) for (let x = bx; x < bx + bw; x++) {
      const i = at(x, y);
      if (d[i + 3] > 128 && o.ink(d[i], d[i + 1], d[i + 2]) && (!o.region || o.region.some(p => inPoly(p, x / S, y / S)))) { colP[x % cw]++; rowP[y % ch]++; }
    }
    const phase = (P, win) => { let best = 0, bv = Infinity; for (let k = 0; k < P.length; k++) { let v = 0; for (let j = 0; j < win; j++) v += P[(k + j) % P.length]; if (v < bv) { bv = v; best = k; } } return best; };
    const ox = phase(colP, Math.max(1, Math.round(S))), oy = phase(rowP, Math.round(2 * S));
    const x0 = bx + ((ox - bx % cw) + cw) % cw, y0 = by + ((oy - by % ch) + ch) % ch;
    const skip = (o.skip || []).map(r => r.map(v => v * S));
    const cells = [], byKey = new Map();
    const far = (i, br, bg, bb) => Math.max(Math.abs(d[i] - br), Math.abs(d[i + 1] - bg), Math.abs(d[i + 2] - bb)) > 60 && d[i + 3] > 128;
    for (let y = y0; y + ch <= by + bh; y += ch) for (let x = x0; x + cw <= bx + bw; x += cw) {
      if (o.region && !o.region.some(p => inPoly(p, (x + cw / 2) / S, (y + ch / 2) / S))) continue;
      if (skip.some(([sx, sy, sw, shh]) => x + cw > sx && x < sx + sw && y + ch > sy && y < sy + shh)) continue;
      const hist = new Map();
      for (let yy = y; yy < y + ch; yy += 2) for (let xx = x; xx < x + cw; xx += 2) { const i = at(xx, yy); if (d[i + 3] < 128) continue; const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3); hist.set(k, (hist.get(k) || 0) + 1); }
      let bk = -1, bc = 0; hist.forEach((v, k) => { if (v > bc) { bc = v; bk = k; } });
      if (bk < 0) continue;
      let br = 0, bg = 0, bb = 0, n = 0;
      for (let yy = y; yy < y + ch; yy += 2) for (let xx = x; xx < x + cw; xx += 2) { const i = at(xx, yy); if (((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3)) === bk) { br += d[i]; bg += d[i + 1]; bb += d[i + 2]; n++; } }
      br = br / n | 0; bg = bg / n | 0; bb = bb / n | 0;
      if (o.bg && !o.bg(br, bg, bb)) continue;
      let cnt = 0, best = -1, bd = 0, line = false;
      for (let xx = x; xx < x + cw && !line; xx++) if (far(at(xx, y), br, bg, bb) || far(at(xx, y + ch - 1), br, bg, bb)) line = true;
      for (let yy = y; yy < y + ch && !line; yy++) if (far(at(x, yy), br, bg, bb) && far(at(x + cw - 1, yy), br, bg, bb)) line = true;
      if (line) continue;
      for (let yy = y; yy < y + ch; yy++) for (let xx = x; xx < x + cw; xx++) {
        const i = at(xx, yy);
        if (far(i, br, bg, bb)) { cnt++; const dd = Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb); if (dd > bd) { bd = dd; best = i; } }
      }
      const cell = { x, y, w: cw, h: ch, bg: `rgb(${br},${bg},${bb})`, lit: cnt >= 3, n: cnt / (cw * ch),
        fg: best >= 0 ? `rgb(${d[best]},${d[best + 1]},${d[best + 2]})` : (o.fg || '#0ad9dc'), ch: rnd(HEX) };
      cells.push(cell);
      byKey.set(((x - x0) / cw) + ',' + ((y - y0) / ch), cell);
    }
    const fs = (o.fs || 10) * S;
    const base = ((o.ch || 10) - (o.fs || 10)) / 2 * S + fs * 0.86;
    const font = `500 ${fs}px "Geist Mono", ui-monospace, monospace`;
    const put = (c, chr, ctx2 = ctx) => {
      ctx2.fillStyle = c.bg; ctx2.fillRect(c.x, c.y, c.w, c.h);
      if (chr !== ' ') { ctx2.font = font; ctx2.textAlign = 'center'; ctx2.textBaseline = 'alphabetic'; ctx2.fillStyle = c.fg; ctx2.fillText(chr, c.x + c.w / 2, c.y + base); }
      c.ch = chr;
    };
    const blank = c => { ctx.fillStyle = c.bg; ctx.fillRect(c.x, c.y, c.w, c.h); };
    const key = (X, Y) => byKey.get(Math.floor((X * S - x0) / cw) + ',' + Math.floor((Y * S - y0) / ch));
    return { cells, lit: cells.filter(c => c.lit), put, blank, key, cw, ch, x0, y0 };
  };
  const churn = (g, frac, set = CIPH) => { const L = g.lit; const n = Math.max(1, Math.round(L.length * frac)); for (let k = 0; k < n; k++) { const c = L[(Math.random() * L.length) | 0]; g.put(c, rnd(set)); } };

  /* ---------- type: decrypt, odometer ---------- */
  const decrypt = el => {
    if (el._dec) return; el._dec = true;
    if (reduce) return;
    const text = el.textContent, len = text.length;
    let frame = 0; const total = Math.min(14, 6 + len / 8);
    if (el.offsetWidth) el.style.minWidth = el.offsetWidth + 'px';
    const tick = () => {
      const settled = Math.floor((frame / total) * len);
      let out = '';
      for (let i = 0; i < len; i++) { const ch = text[i]; out += i < settled || ' |·/'.includes(ch) ? ch : rnd(HEX); }
      el.textContent = out;
      if (frame++ < total) setTimeout(tick, 80 + Math.random() * 40);
      else { el.textContent = text; el.style.minWidth = ''; }
    };
    tick();
  };
  const odo = (el, target = el.dataset.odo, from) => {
    if (el._odo || reduce) return; el._odo = true;
    el.textContent = ''; el.classList.add('odo'); el.setAttribute('aria-label', target);
    [...target].forEach((ch, i) => {
      const col = document.createElement('span'); col.className = 'col'; col.setAttribute('aria-hidden', 'true');
      if (!/\d/.test(ch)) { col.textContent = ch; el.appendChild(col); return; }
      const wheel = document.createElement('span'); wheel.className = 'wheel';
      const d = +ch, spins = 10 + d;
      for (let k = 0; k <= spins; k++) { const s = document.createElement('span'); s.textContent = k % 10; wheel.appendChild(s); }
      col.appendChild(wheel); el.appendChild(col);
      wheel.style.transitionDelay = (i * 0.06) + 's';
      requestAnimationFrame(() => requestAnimationFrame(() => wheel.style.transform = `translateY(-${spins / (spins + 1) * 100}%)`));
    });
  };

  /* ---------- section separators: index rolls, tick ruler draws left to right ---------- */
  $$('[data-sep]').forEach(sec => {
    const sep = document.createElement('div');
    sep.className = 'sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.innerHTML = '<i class="rule"></i><b class="reg" style="left:calc(var(--rail) - 3px)"></b><b class="reg" style="right:calc(var(--rail) - 4px)"></b>';
    sec.prepend(sep);
  });
  const layoutTicks = () => {
    const W = root.clientWidth;
    const pad = parseFloat(getComputedStyle(root).getPropertyValue('--pad')) || 64;
    const gap = W < 760 ? 16 : 32, cols = W < 760 ? 4 : 12;
    const cw = W - pad * 2, col = (cw - gap * (cols - 1)) / cols;
    const xs = [pad]; for (let k = 1; k < cols; k++) xs.push(pad + k * (col + gap) - gap / 2); xs.push(pad + cw);
    $$('.sep').forEach(sep => {
      $$('.tk', sep).forEach(t => t.remove());
      xs.forEach((x, i) => { const t = document.createElement('i'); t.className = 'tk'; t.style.left = Math.round(x) + 'px'; t.style.transitionDelay = sep.classList.contains('in') ? '0s' : (0.2 + i * 0.06) + 's'; sep.appendChild(t); });
    });
  };
  layoutTicks();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { layoutTicks(); layoutRail(); }, 120); });

  /* ---------- headlines rise line by line; italic words land 120 ms late ---------- */
  $$('[data-lines]').forEach(h => [...h.children].forEach((line, i) => {
    const inner = document.createElement('span');
    while (line.firstChild) inner.appendChild(line.firstChild);
    line.appendChild(inner);
    inner.style.transitionDelay = (i * 0.08) + 's';
    $$('em', inner).forEach(em => em.style.transitionDelay = (i * 0.08 + 0.12) + 's');
  }));
  /* ---------- every section title arrives encrypted and decrypts left to right on the cipher tick ----------
     Each character gets its own span (words stay unbreakable); while scrambling, every span is locked to its
     real glyph's width so nothing reflows, and narrow slots (i, l, punctuation) draw narrow cipher glyphs. */
  const prepTitle = h => {
    if (h._chars) return h._chars;
    h.setAttribute('aria-label', [...h.children].map(l => l.textContent).join(' ').replace(/\s+/g, ' ').trim());
    const chars = [];
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 1) return walk(c);
      if (c.nodeType !== 3) return;
      const frag = document.createDocumentFragment();
      c.textContent.split(/(\s+)/).forEach(w => {
        if (!w) return;
        if (/^\s+$/.test(w)) return frag.appendChild(document.createTextNode(w));
        const ws = document.createElement('span'); ws.className = 'tw'; ws.setAttribute('aria-hidden', 'true');
        [...w].forEach(ch => { const s = document.createElement('span'); s.className = 'tc'; s.textContent = ch; s._ch = ch; ws.appendChild(s); chars.push(s); });
        frag.appendChild(ws);
      });
      c.replaceWith(frag);
    });
    walk(h);
    return (h._chars = chars);
  };
  const decryptTitle = async h => {
    if (reduce || h._td) return; h._td = true;
    const cs = prepTitle(h);
    await fontsReady;
    const em = parseFloat(getComputedStyle(h).fontSize);
    cs.forEach(s => { s._w = s.getBoundingClientRect().width; s._set = s._w < em * 0.42 ? '.:;|' : HEX; });
    cs.forEach(s => { s.style.width = s._w + 'px'; });
    h.classList.add('deco');
    const n = cs.length, total = Math.min(12, 6 + n / 8);
    let f = 0;
    const tick = () => {
      const settled = Math.floor((f / total) * n);
      cs.forEach((s, i) => {
        if (i < settled) { if (s._sc) { s.textContent = s._ch; s._sc = false; s.classList.remove('sc'); } }
        else { s.textContent = rnd(s._set); if (!s._sc) { s._sc = true; s.classList.add('sc'); } }
      });
      if (f++ < total) setTimeout(tick, 80 + Math.random() * 40);
      else { cs.forEach(s => { s.textContent = s._ch; s._sc = false; s.classList.remove('sc'); s.style.width = ''; }); h.classList.remove('deco'); }
    };
    tick();
  };
  $$('[data-lines]').forEach(prepTitle);

  // rules draw first, rows fade up 60 ms apart
  $$('.table').forEach(t => $$('.row', t).forEach((r, i) => r.style.setProperty('--rd', (i * 0.06) + 's')));
  $$('.options').forEach(t => [...t.children].forEach((r, i) => r.style.setProperty('--rd', (i * 0.12) + 's')));
  $$('.faq').forEach(t => [...t.children].forEach((r, i) => r.style.setProperty('--rd', (i * 0.06) + 's')));
  $$('.grid4 .gi').forEach((g, i) => g.style.transitionDelay = (i * 0.06) + 's');

  /* ---------- in-view orchestration ---------- */
  const onIn = new Map();
  const fire = el => {
    el.classList.add('in');
    if (el.matches('[data-lines]')) decryptTitle(el);
    if (el.matches('[data-decrypt]')) decrypt(el);
    $$('[data-decrypt]', el).forEach(decrypt);
    if (el.classList.contains('sep')) { const ix = $('.ix', el); if (ix) odo(ix, ix.textContent); }
    if (el.matches('[data-options]')) {
      $$('[data-odo]', el).forEach((n, i) => setTimeout(() => odo(n), 200 + i * 120));
      const tw = $('.twin', el);
      if (tw && !reduce) setTimeout(() => { tw.classList.add('split-on'); setTimeout(() => tw.classList.remove('split-on'), 200); }, 1100);
    }
    (onIn.get(el) || []).forEach(f => f());
  };
  const when = (el, f) => { if (!el) return; onIn.set(el, [...(onIn.get(el) || []), f]); observe(el); };
  const pending = new Set();
  const done = el => { fire(el); io.unobserve(el); pending.delete(el); };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) done(e.target); }), { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });
  const observe = el => { if (!pending.has(el)) { pending.add(el); io.observe(el); } };
  $$('.sep, [data-lines], [data-rise], [data-table], [data-options], [data-faq]').forEach(observe);
  let sweepT = 0;
  const sweepPast = () => { sweepT = 0; const lim = innerHeight * 0.88; pending.forEach(el => { if (el.getBoundingClientRect().top < lim) done(el); }); };
  addEventListener('scroll', () => { if (!sweepT) sweepT = setTimeout(sweepPast, 120); }, { passive: true });

  /* ---------- chrome: rail = scroll progress, nav hides on scroll down ---------- */
  const rail = $('.rail'), fill = $('.rail .fill'), nav = $('.nav');
  const marks = [$('.hero'), ...$$('[data-sep]')].filter(s => !s.classList.contains('sep-only'));
  const railBs = marks.map(() => { const b = document.createElement('b'); rail.appendChild(b); return b; });
  const layoutRail = () => { const H = root.scrollHeight; marks.forEach((m, i) => railBs[i].style.top = (m.offsetTop / H * 100) + '%'); };
  let lastY = scrollY;
  const onScroll = () => {
    const y = scrollY, max = root.scrollHeight - innerHeight;
    fill.style.transform = `scaleY(${clamp(y / max)})`;
    marks.forEach((m, i) => railBs[i].classList.toggle('on', y + innerHeight * 0.5 >= m.offsetTop));
    nav.classList.toggle('scrolled', y > 8);
    if (y > 160 && y > lastY + 4 && !nav.classList.contains('open')) nav.classList.add('hide');
    else if (y < lastY - 4 || y < 160) nav.classList.remove('hide');
    lastY = y;
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('load', () => { layoutRail(); onScroll(); });
  layoutRail(); onScroll();
  new ResizeObserver(() => { layoutRail(); onScroll(); }).observe(document.body);
  requestAnimationFrame(() => root.classList.add('loaded'));
  // phones: the menu button opens the section links and "Talk to us"
  const menuBtn = $('.menu-btn');
  const setMenu = open => { nav.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); };
  menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  $$('#nav-menu a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  /* ================= S01 HERO · the token rolls through the portal =================
     The cyan sheet is the portal and stays put. The coin rolls left and right through it:
     whatever is left of the sheet is confidential (ciphertext), whatever is right is public (engraving).
     Built live from the Figma layers: the public engraving, the confidential fills and the sheet. */
  const heroSec = watch($('.hero'));
  (async () => {
    const fig = $('#hero-fig'); if (!fig) return;
    try {
      const pubImg = await loadImg('assets/hero/layer-public.svg');
      await fontsReady;
      const W = 816, H = 720, OY = -8, PADL = 220, PADR = 120, CWD = W + PADL + PADR;  // layers are 816×800, the frame sits 8px lower
      const INK = '#001623', CONF = '#003246', ACC = '#0ad9dc';
      // face ellipse fitted to the Figma outlines (both halves share it); rim = the face pushed back by T
      const C = [438.6, 378.9 + OY], T = [-17.5, -13.5];
      const A = [[0.6315 * 276.76, 0.7754 * 244.22], [-0.7754 * 276.76, 0.6315 * 244.22]];
      const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      const Ai = [[A[1][1] / det, -A[0][1] / det], [-A[1][0] / det, A[0][0] / det]];
      const toS = (u, w) => [C[0] + A[0][0] * u + A[0][1] * w, C[1] + A[1][0] * u + A[1][1] * w];
      const toE = (x, y) => { const a = x - C[0], b = y - C[1]; return [Ai[0][0] * a + Ai[0][1] * b, Ai[1][0] * a + Ai[1][1] * b]; };
      // rolling = turning inside the face plane: A · R(θ) · A⁻¹ about the centre
      const rotM = th => {
        const c = Math.cos(th), s = Math.sin(th);
        const r00 = A[0][0] * c + A[0][1] * s, r01 = -A[0][0] * s + A[0][1] * c, r10 = A[1][0] * c + A[1][1] * s, r11 = -A[1][0] * s + A[1][1] * c;
        const n00 = r00 * Ai[0][0] + r01 * Ai[1][0], n01 = r00 * Ai[0][1] + r01 * Ai[1][1], n10 = r10 * Ai[0][0] + r11 * Ai[1][0], n11 = r10 * Ai[0][1] + r11 * Ai[1][1];
        return [n00, n10, n01, n11, C[0] - n00 * C[0] - n01 * C[1], C[1] - n10 * C[0] - n11 * C[1]];
      };
      const ell = (p, rho, off = [0, 0], rev = false) => { for (let i = 0; i <= 120; i++) { const t = (rev ? -1 : 1) * i / 120 * Math.PI * 2, [x, y] = toS(rho * Math.cos(t), rho * Math.sin(t)); i ? p.lineTo(x + off[0], y + off[1]) : p.moveTo(x + off[0], y + off[1]); } p.closePath(); return p; };
      const FACE = ell(new Path2D(), 1);
      const RIM = ell(ell(new Path2D(), 1, T), 1, [0, 0], true);          // back edge minus face
      const COIN = ell(ell(new Path2D(), 1), 1, T);                        // face ∪ rim
      // the asterisk: three bars, half-width .091, reach .411 (face units), at 161°/221°/281°
      const BARS = [161, 221, 281].map(a => a * Math.PI / 180);
      const inStar = (u, w) => BARS.some(a => { const c = Math.cos(a), s = Math.sin(a); return Math.abs(u * c + w * s) <= 0.411 && Math.abs(-u * s + w * c) <= 0.091; });
      const STAR = new Path2D();
      for (let k = 0; k < 6; k++) {
        const a = BARS[k % 3] + (k >= 3 ? Math.PI : 0), c = Math.cos(a), s = Math.sin(a);
        const pts = [[0.182 * Math.cos(a - Math.PI / 6), 0.182 * Math.sin(a - Math.PI / 6)], [0.411 * c + 0.091 * s, 0.411 * s - 0.091 * c], [0.411 * c - 0.091 * s, 0.411 * s + 0.091 * c]];
        pts.forEach(([u, w], i) => { const [x, y] = toS(u, w); (k || i) ? STAR.lineTo(x, y) : STAR.moveTo(x, y); });
      }
      STAR.closePath();
      // the sheet: full parallelogram (the export only carries its visible parts)
      const PLANE = [[325, 24 + OY], [483, 247 + OY], [483, 714 + OY], [325, 491 + OY]];
      // seam where sheet meets face, stepped on the 6 × 10 cipher grid
      const seamX = (y, so) => Math.round((377.5 + 0.1309 * (y + 5 - OY - 132) + so) / 6) * 6;
      const seamPaths = so => {
        const L = new Path2D(), R = new Path2D();
        L.moveTo(-PADL, -10); R.moveTo(W + PADR, -10);
        const pts = [];
        for (let y = -10; y < H + 10; y += 10) { const x = seamX(y, so); pts.push([x, y], [x, y + 10]); }
        pts.forEach(([x, y]) => L.lineTo(x, y)); L.lineTo(-PADL, H + 10); L.closePath();
        pts.forEach(([x, y]) => R.lineTo(x, y)); R.lineTo(W + PADR, H + 10); R.closePath();
        return { L, R };
      };
      // sprites, drawn once at 2× in stage units
      const SR = 2;
      const sprite = draw => { const c = document.createElement('canvas'); c.width = W * SR; c.height = H * SR; const x = c.getContext('2d'); x.scale(SR, SR); draw(x); return c; };
      // where the exported public engraving starts, per 10px band: the turned copy fills everything left of it
      const fillL = (() => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.clip(FACE); x.drawImage(pubImg, 0, OY, 816, 800);
        const d = x.getImageData(0, 0, W, H).data, p = new Path2D();
        for (let y0 = 0; y0 < H; y0 += 10) {
          let m = W;
          for (let y = y0; y < y0 + 10 && y < H; y++) for (let xx = 150; xx < m; xx++) if (d[(y * W + xx) * 4 + 3] > 40) { m = xx; break; }
          p.rect(-10, y0, (m === W ? seamX(y0, 0) + 12 : m) + 10, 10);
        }
        return p;
      })();
      const pubFace = sprite(x => {
        x.save(); x.clip(FACE); x.fillStyle = '#fff'; x.fill(FACE);
        // the Figma face is half public: complete it with its own right half turned 180° about the centre
        x.save(); x.clip(fillL); x.setTransform(-SR, 0, 0, -SR, 2 * C[0] * SR, 2 * C[1] * SR); x.drawImage(pubImg, 0, OY, 816, 800); x.restore();
        x.drawImage(pubImg, 0, OY, 816, 800);
        // the ring text repeats every 40°: fill the missing arc with copies turned 160° and 200°, so no word is cut
        const sector = (a0, a1) => { const p = new Path2D(); for (let i = 0; i <= 60; i++) { const a = (a0 + (a1 - a0) * i / 60) * Math.PI / 180, [px, py] = toS(0.79 * Math.cos(a), 0.79 * Math.sin(a)); i ? p.lineTo(px, py) : p.moveTo(px, py); } for (let i = 60; i >= 0; i--) { const a = (a0 + (a1 - a0) * i / 60) * Math.PI / 180, [px, py] = toS(0.875 * Math.cos(a), 0.875 * Math.sin(a)); p.lineTo(px, py); } p.closePath(); return p; };
        [[160, 120, 240], [200, 240, 320]].forEach(([rot, a0, a1]) => {
          const p = sector(a0, a1); x.save(); x.clip(p); x.fillStyle = '#fff'; x.fill(p);
          x.transform(...rotM(rot * Math.PI / 180)); x.drawImage(pubImg, 0, OY, 816, 800); x.restore();
        });
        x.restore();
      });
      const pubRim = sprite(x => {
        const left = new Path2D(); left.moveTo(-10, -10);
        for (let y = -10; y < H + 10; y += 10) { const sxp = seamX(y, 0); left.lineTo(sxp, y); left.lineTo(sxp, y + 10); }
        left.lineTo(-10, H + 10); left.closePath();
        x.save(); x.clip(left); x.clip(RIM);
        x.strokeStyle = INK; x.lineWidth = 0.6;
        for (let k = -900; k < 900; k += 3.4) { x.beginPath(); x.moveTo(k, -10); x.lineTo(k + 700, 830); x.stroke(); }   // the export's "\\" hatch
        x.lineWidth = 1; x.stroke(ell(new Path2D(), 1, T));
        x.restore();
        const p = new Path2D(); p.rect(-10, -10, W + 20, H + 20); p.addPath(FACE); x.save(); x.clip(p, 'evenodd'); x.drawImage(pubImg, 0, OY, 816, 800); x.restore();
      });
      const rings = sprite(x => {
        x.strokeStyle = ACC; x.lineWidth = 1;
        [1, 0.875, 0.785, 0.505].forEach(r => x.stroke(ell(new Path2D(), r)));
        const out = new Path2D(); out.rect(-10, -10, W + 20, H + 20); out.addPath(FACE);   // the back edge shows only outside the face
        x.save(); x.clip(out, 'evenodd'); x.stroke(ell(new Path2D(), 1, T)); x.restore();
      });
      const plane = sprite(x => {
        const p = new Path2D(); PLANE.forEach(([a, b], i) => i ? p.lineTo(a, b) : p.moveTo(a, b)); p.closePath();
        x.fillStyle = 'rgba(10,217,220,.07)'; x.fill(p);
        x.save(); x.clip(p); x.strokeStyle = 'rgba(10,217,220,.22)'; x.lineWidth = 0.6;
        const dl = Math.hypot(158, 223), ux = 158 / dl, uy = 223 / dl;            // rules run with the sheet's top edge
        for (let k = -400; k < 400; k += 3.2) { const ox = 404 - uy * k, oy = 360 + ux * k; x.beginPath(); x.moveTo(ox - ux * 600, oy - uy * 600); x.lineTo(ox + ux * 600, oy + uy * 600); x.stroke(); }
        x.restore(); x.strokeStyle = ACC; x.lineWidth = 1; x.stroke(p);
      });
      // live canvas
      const st = stage(fig, W, H);
      const wrap = div('coin', st);
      const cv = document.createElement('canvas'); cv.className = 'hero-cv';
      cv.style.cssText = `position:absolute;left:${-PADL}px;top:0;width:${CWD}px;height:${H}px`;
      wrap.appendChild(cv);
      const cx = cv.getContext('2d');
      const ciph = document.createElement('canvas'), qx = ciph.getContext('2d');
      let K = 1;
      const size = () => { K = Math.min(3, (st.k || 1) * devicePixelRatio); cv.width = ciph.width = Math.round(CWD * K); cv.height = ciph.height = Math.round(H * K); dirty = 2; };
      // state
      let dx = 0, th = 0, so = -300, pa = 0, dirty = 2;
      const ROLL = 262;                                                        // px of travel per radian
      const cells = new Map(); let seamCells = [];
      let pX = -1e9, pY = -1e9;
      const BR = 'rgb(10,217,220)', DIM = 'rgba(10,217,220,.38)', RIMC = 'rgba(10,217,220,.55)';
      const font = '500 10px "Geist Mono", ui-monospace, monospace';
      // cipher tick: every cell left of the sheet and on the coin carries a character
      const tick = () => {
        qx.setTransform(K, 0, 0, K, PADL * K, 0); qx.clearRect(-PADL, 0, CWD, H);
        qx.font = font; qx.textAlign = 'center'; qx.textBaseline = 'alphabetic';
        seamCells = [];
        const c = Math.cos(-th), s = Math.sin(-th);
        for (let j = 0; j < H / 10; j++) {
          const y = j * 10 + 5, sxr = seamX(j * 10, so);
          // the column just right of the sheet, in screen space, on the public side
          { const x = sxr + 3, [u0, w0] = toE(x - dx, y), [u1, w1] = toE(x - dx - T[0], y - T[1]);
            if (Math.hypot(u0, w0) <= 1 || Math.hypot(u1, w1) <= 1) seamCells.push([sxr, j * 10, rnd(':=-.:')]); }
          for (let i = 0; i < 136; i++) {
            const xc = 100 + i * 6 + 3, x = xc + dx;                              // coin-space cell, screen x
            const [u0, w0] = toE(xc, y), r = Math.hypot(u0, w0);
            let kind = 0;
            if (r <= 1.03) kind = 1; else { const [u1, w1] = toE(xc - T[0], y - T[1]); if (Math.hypot(u1, w1) <= 1.03) kind = 2; }
            if (!kind) continue;
            const key = i + ',' + j, conf = x - 3 < sxr + 6;
            let cl = cells.get(key);
            if (!cl) { cl = { ch: rnd(HEX), sc: 0, conf: false, blank: Math.random() < 0.05, hot: Math.random() }; cells.set(key, cl); }
            if (conf && !cl.conf) cl.sc = 3;                                       // just crossed the sheet: scramble in
            cl.conf = conf;
            if (!conf) continue;
            if (cl.sc > 0) { cl.sc--; cl.ch = rnd(HEX); }
            else if (Math.random() < 0.05) cl.ch = Math.random() < 0.06 ? '.' : rnd(HEX);
            if (pX > -1e8 && (x - pX) ** 2 + (y - pY) ** 2 < 4096 && Math.random() < 0.6) cl.ch = rnd(HEX);
            if (kind === 2) { qx.fillStyle = RIMC; qx.fillText(cl.hot < 0.5 ? '|' : ':', xc, y + 3.6); continue; }
            const u = u0 * c - w0 * s, w = u0 * s + w0 * c;                       // back into the coin's own frame
            let col;
            if (cl.sc > 0 || inStar(u, w)) col = BR;
            else if (r > 0.785 && r < 0.875 && cl.hot < 0.35) col = BR;
            else if (cl.blank) continue;
            else col = DIM;
            qx.fillStyle = col; qx.fillText(cl.ch, xc, y + 3.6);
          }
        }
        dirty = 1;
      };
      const render = () => {
        const { L, R } = seamPaths(so);
        cx.setTransform(K, 0, 0, K, PADL * K, 0); cx.clearRect(-PADL, 0, CWD, H);
        // sheet, the part behind the coin
        cx.save(); cx.clip(L); cx.globalAlpha = pa; cx.drawImage(plane, so, 0, W, H); cx.restore();
        // confidential side
        cx.save(); cx.clip(L); cx.translate(dx, 0);
        cx.fillStyle = INK; cx.fill(RIM); cx.fillStyle = CONF; cx.fill(FACE);
        cx.save(); cx.clip(COIN); cx.drawImage(ciph, -PADL, 0, CWD, H); cx.restore();
        cx.drawImage(rings, 0, 0, W, H);
        cx.save(); cx.transform(...rotM(th)); cx.strokeStyle = ACC; cx.lineWidth = 1; cx.stroke(STAR); cx.restore();
        cx.restore();
        // public side
        cx.save(); cx.clip(R); cx.translate(dx, 0);
        cx.drawImage(pubRim, 0, 0, W, H);
        cx.save(); cx.transform(...rotM(th)); cx.drawImage(pubFace, 0, 0, W, H); cx.restore();
        cx.translate(-dx, 0); cx.font = font; cx.textAlign = 'center';
        for (const [x, y, ch] of seamCells) { cx.fillStyle = '#fff'; cx.fillRect(x, y, 6, 10); cx.fillStyle = 'rgba(0,22,35,.7)'; cx.fillText(ch, x + 3, y + 8.6); }
        cx.restore();
        // sheet, the part in front
        cx.save(); cx.clip(R); cx.globalAlpha = pa; cx.drawImage(plane, so, 0, W, H); cx.restore();
      };
      size(); new ResizeObserver(() => { size(); tick(); }).observe(fig);
      if (reduce) { so = 0; pa = 1; tick(); render(); fig.classList.add('ready'); return; }   // reduced motion: the Figma pose, still
      tick(); render();
      fig.classList.add('ready');
      const toStage = e => { const r = fig.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
      fig.addEventListener('pointermove', e => { [pX, pY] = toStage(e); });
      fig.addEventListener('pointerleave', () => { pX = pY = -1e9; });
      ticks.add(() => { if (seen(heroSec)) tick(); });

      /* Rolling. The coin is a heavy disc: a goal travels along ease-ink, and the coin follows it on a
         spring, so it gathers speed, carries a little past the end and rocks back before it rests.
         It never slips: the face turns exactly by distance / radius. */
      const ROLL_R = 258;                                      // the face's radius along the ground, in px
      let goal = 0, vel = 0, leg = null, holdUntil = Infinity, side = -1, mode = 'intro';
      const reach = () => { const r = fig.getBoundingClientRect(), k = st.k || 1; return { l: clamp(r.left / k + 150, 90, 190), r: clamp((innerWidth - r.right) / k + 96, 70, 100) }; };   // phones bleed the coin past the edge, so keep a minimum roll
      const legTo = (to, now) => { leg = { from: goal, to, t0: now, ms: clamp(Math.abs(to - goal) * 9.5, 900, 3000) }; };
      frames.add(now => {
        if (!seen(heroSec) || document.hidden) { if (leg) leg.t0 += 16; holdUntil += 16; return; }
        if (mode === 'auto') {
          if (leg) { const p = clamp((now - leg.t0) / leg.ms); goal = lerp(leg.from, leg.to, EI(p)); if (p >= 1) { leg = null; holdUntil = now + 2400; } }
          else if (now > holdUntil) { const r = reach(); legTo(side < 0 ? -r.l : r.r, now); side = -side; }
        }
        const a = (goal - dx) * 0.085;                         // spring toward the goal …
        vel = (vel + a) * 0.84;                                // … with enough damping for one soft rock-back
        if (Math.abs(vel) > 0.004 || Math.abs(goal - dx) > 0.01) { dx += vel; th = dx / ROLL_R; dirty = 1; }
        if (dirty) { render(); dirty = 0; }
      });
      // drag: grab the coin and roll it through the sheet yourself; let go and it carries on to the end you threw it towards
      let drag = null;
      fig.addEventListener('pointerdown', e => {
        if (mode === 'intro' || e.button > 0) return;
        const [x] = toStage(e); drag = { x0: x, g0: goal, last: x, t: performance.now(), v: 0 };
        mode = 'drag'; leg = null; fig.setPointerCapture(e.pointerId); fig.classList.add('grabbing');
      });
      fig.addEventListener('pointermove', e => {
        if (!drag) return;
        const [x] = toStage(e), now = performance.now(), r = reach();
        drag.v = (x - drag.last) / Math.max(1, now - drag.t); drag.last = x; drag.t = now;
        let g = drag.g0 + (x - drag.x0);
        if (g < -r.l) g = -r.l - (-r.l - g) * 0.25; if (g > r.r) g = r.r + (g - r.r) * 0.25;   // rubber band past the ends
        goal = g;
      });
      const release = () => {
        if (!drag) return;
        const r = reach(), v = drag.v; drag = null; fig.classList.remove('grabbing'); mode = 'auto';
        const toLeft = Math.abs(v) > 0.15 ? v < 0 : goal < (r.r - r.l) / 2;
        legTo(toLeft ? -r.l : r.r, performance.now()); side = toLeft ? 1 : -1;
      };
      fig.addEventListener('pointerup', release); fig.addEventListener('pointercancel', release);
      const tween = (ms, ease, f) => new Promise(res => { const t0 = performance.now(); const step = now => { const p = clamp((now - t0) / ms); f(ease(p)); dirty = 1; p < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
      // 1 · the engraving reveals in a clockwise sweep (1.4 s, ease-ink), still fully public
      wrap.classList.add('sweeping'); await sleep(1400); wrap.classList.remove('sweeping');
      // 2 · the sheet sweeps in; whatever it passes turns to ciphertext behind it
      await tween(900, EP, p => { so = lerp(-300, 0, p); pa = clamp(p * 3); });
      // 3 · hold, then the coin rolls through the portal and back, holding each state
      mode = 'auto'; holdUntil = performance.now() + 1200;
    } catch (e) { fig.classList.add('failed'); /* keep the static Figma export */ }
  })();

  /* ================= S03 · exploded token stack (pinned, scrubbed) ================= */
  (async () => {
    const pin = $('#s03-pin'), fig = $('#s03-fig'); if (!fig) return;
    const sec = watch(pin.closest('.sec'));
    try {
      const sh = await sheet('assets/s03/model@2x.png', 1312, 640); await fontsReady;
      const { ctx, S } = sh;
      const TOP = [[400, 22.4], [649.42, 166.4], [649.42, 180.8], [400, 324.8], [150.58, 180.8], [150.58, 166.4]];
      const MID = TOP.map(([x, y]) => [x, y + 122.4]);
      const BOT = [[400, 267.2], [649.42, 411.2], [649.42, 440], [400, 584], [150.58, 440], [150.58, 411.2]];
      // lift the baked tags, zoom box, source square and its leaders out of the export: they are rebuilt live below
      const CONF = '#003246';
      const scrub = draw => { ctx.save(); ctx.setTransform(S, 0, 0, S, 0, 0); ctx.fillStyle = ctx.strokeStyle = '#fff'; draw(); ctx.beginPath(); TOP.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip(); ctx.fillStyle = ctx.strokeStyle = CONF; draw(); ctx.restore(); };
      const TAGS = [
        { t: 'A | SOURCE', x: 300, y: 78, w: 80, slab: 1, src: 1 },
        { t: 'B | 4× | CONFIDENTIAL', x: 16, y: 200, w: 155 },
        { t: 'ONE ADDRESS | ONE SUPPLY', x: 784, y: 112, w: 176 },
        { t: 'SHIELDED BALANCE · fhERC-20 MODE', x: 784, y: 206, w: 230 },
        { t: 'UNSHIELDED BALANCE · ERC-20 MODE', x: 784, y: 328, w: 230 },
        { t: 'TOKEN CONTRACT · one ERC-20 address', x: 784, y: 458, w: 251 },
        { t: 'totalSupply()', x: 35, y: 472, w: 101, ts: 1 }
      ];
      TAGS.forEach(t => scrub(() => ctx.fillRect(t.x, t.y, t.w, 24)));
      scrub(() => ctx.fillRect(12, 36, 168, 168));
      scrub(() => ctx.fillRect(295, 107, 48, 48));
      scrub(() => { ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(176, 40); ctx.lineTo(300, 112); ctx.moveTo(176, 200); ctx.lineTo(300, 152); ctx.stroke(); });
      // lift the baked layer marks and leader lines too: each layer's mark, leader and label are rebuilt
      // live and arrive together. heal() repaints a band from a copy of the drawing shifted by v, where v
      // runs along the slab edges (so hatching and the base grid continue through the patch unbroken).
      const topPath = () => { ctx.beginPath(); TOP.forEach(([x, y], i) => i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)); ctx.closePath(); };
      const heal = (x, y, w, h, vx, vy, offTop) => {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (offTop) { topPath(); ctx.rect(0, 0, sh.c.width, sh.c.height); ctx.clip('evenodd'); }
        ctx.drawImage(sh.c, (x + vx) * S, (y + vy) * S, w * S, h * S, x * S, y * S, w * S, h * S); ctx.restore();
      };
      heal(570, 212.5, 55, 9, 22.5, -13); heal(625, 212.5, 145, 9, 0, -12);      // shielded
      heal(570, 334.5, 55, 9, 22.5, -13); heal(625, 334.5, 145, 9, 0, -12);      // unshielded
      heal(570, 464.5, 40, 9, 22.5, -13); heal(610, 464.5, 160, 9, 0, 12);       // token contract
      heal(148, 480.5, 198.5, 5.5, -31, -18);                                    // totalSupply, one base-grid cell over
      heal(346.5, 480.5, 24, 5.5, 14, 8);                                        // …and where it runs into the cube, along the cube's lower edge
      heal(582, 121, 188, 5, 0, -8, true);                                       // one address, off the slab
      heal(564, 121, 18, 5, -14, -8);                                            // …and across the slab's edge, along it
      ctx.save(); ctx.setTransform(S, 0, 0, S, 0, 0); ctx.beginPath(); TOP.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip(); ctx.fillStyle = CONF; ctx.fillRect(403.5, 121, 160.5, 5); ctx.restore();
      const g = grid(sh, { ink: isAccent, bg: isConf, region: [TOP] });
      const st = stage(fig, 1312, 640);
      const L = { rest: canvas(sh, 'rest'), bot: canvas(sh), mid: canvas(sh), top: canvas(sh) };
      const T = grow(TOP, 1.5), M = grow(MID, 1.5), B = grow(BOT, 1.5);
      drawLayer(L.rest, sh, { minus: [T, M, B] });
      drawLayer(L.bot, sh, { clip: [B] });
      drawLayer(L.mid, sh, { clip: [M] });
      drawLayer(L.top, sh, { clip: [T] });
      Object.values(L).forEach(c => st.appendChild(c));
      // live overlay: zoom box, source square, leaders, labels
      const over = div('over', st);
      over.style.cssText = 'position:absolute;inset:0';
      const zc = document.createElement('canvas'); zc.width = 320; zc.height = 320;
      zc.style.cssText = 'position:absolute;left:16px;top:40px;width:160px;height:160px';
      over.appendChild(zc);
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', 1312); svg.setAttribute('height', 640); svg.setAttribute('viewBox', '0 0 1312 640');
      svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
      svg.innerHTML = '<rect x="16" y="40" width="160" height="160" fill="none" stroke="#0AD9DC"/><path class="ld" stroke="#0AD9DC" fill="none"/><rect class="halo" width="42" height="42" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/><rect class="sq" width="40" height="40" fill="none" stroke="#0AD9DC"/><rect class="m1" width="6" height="6" fill="#0AD9DC"/><rect x="13" y="37" width="6" height="6" fill="#0AD9DC"/>' +
        '<polygon class="pulse" points="400,422 456.12,454.4 456.12,479.6 400,512 343.88,479.6 343.88,454.4"/>';
      over.appendChild(svg);
      // one annotation group per layer: the leader draws out to the label, then the label decrypts
      const GRP = [
        { tags: [5, 6], lines: [['M572 469.5H768', '#001623'], ['M369 483.5H152', '#001623']] },   // base: token contract + totalSupply
        { tags: [4], lines: [['M572 339.5H768', '#001623']] },                                        // unshielded
        { tags: [2, 3], lines: [['M572 217.5H768', '#001623'], ['M403 123.5H768', '#0AD9DC']] }       // shielded + one address
      ].map(G => {
        const el = div('grp', st); el.style.cssText = 'position:absolute;inset:0';
        const s = document.createElementNS(NS, 'svg');
        s.setAttribute('width', 1312); s.setAttribute('height', 640); s.setAttribute('viewBox', '0 0 1312 640');
        s.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
        s.innerHTML = G.lines.map(([d, c]) => `<path class="lead" d="${d}" stroke="${c}" fill="none" pathLength="1"/>`).join('');
        el.appendChild(s);
        return Object.assign(G, { el, on: false });
      });
      const tagEls = TAGS.map((t, i) => { const s = document.createElement('span'); s.className = 'tagx' + (t.slab ? ' on-slab' : '') + (t.x > 700 ? ' side' : ''); s.textContent = t.t; s.style.left = t.x + 'px'; s.style.top = t.y + 'px'; const G = GRP.find(G => G.tags.includes(i)); (G ? G.el : over).appendChild(s); return s; });
      const show = (G, on) => {
        if (G.on === on) return; G.on = on;
        G.el.classList.toggle('on', on);
        clearTimeout(G.tm);
        if (on) G.tm = setTimeout(() => G.tags.forEach((i, k) => setTimeout(() => { const el = tagEls[i]; el.textContent = TAGS[i].t; el._dec = false; decrypt(el); }, k * 60)), 260);
        if (on && G === GRP[0]) setTimeout(() => { pulse.classList.remove('go'); void pulse.getBBox(); pulse.classList.add('go'); tagEls[6].classList.remove('flash'); void tagEls[6].offsetWidth; tagEls[6].classList.add('flash'); }, 520);
      };
      fig.classList.add('ready');
      const zx = zc.getContext('2d');
      const ld = $('.ld', svg), halo = $('.halo', svg), sq = $('.sq', svg), m1 = $('.m1', svg), pulse = $('.pulse', svg);
      // the zoom box reads whatever is under the source square
      const C = { x: 400, y: 166.4, rx: 120, ry: 50 };
      const th0 = Math.atan2((132 - C.y) / C.ry, (320 - C.x) / C.rx);
      let sqX = 300, sqY = 112;
      const drawZoom = () => {
        zx.globalAlpha = 1; zx.fillStyle = '#0AD9DC'; zx.fillRect(0, 0, 320, 320);
        zx.font = '500 33.3px "Geist Mono", monospace'; zx.fillStyle = '#001623'; zx.textBaseline = 'alphabetic'; zx.textAlign = 'center';
        const cx = sqX + 20, cy = sqY + 20;
        for (let r = 0; r < 10; r++) for (let c = 0; c < 16; c++) {
          const cell = g.key(cx + (c - 8) * 6 + 3, cy + (r - 5) * 10 + 5);
          const lit = cell && cell.lit;
          zx.globalAlpha = lit ? 1 : 0.45;
          zx.fillText(lit ? cell.ch : '.', c * 20 + 10, r * 32 + 27);
        }
      };
      const placeSq = () => {
        sq.setAttribute('x', sqX); sq.setAttribute('y', sqY);
        halo.setAttribute('x', sqX - 1); halo.setAttribute('y', sqY - 1);
        m1.setAttribute('x', sqX - 3); m1.setAttribute('y', sqY - 3);
        ld.setAttribute('d', `M176 40L${sqX} ${sqY}M176 200L${sqX} ${sqY + 40}`);
        tagEls[0].style.left = sqX + 'px'; tagEls[0].style.top = (sqY - 34) + 'px';
      };
      placeSq(); drawZoom();
      // pinned scroll: one slab pulls apart into three layers
      const sticky = pin.firstElementChild;
      const layout = () => {
        if (reduce) return;
        const h = sticky.offsetHeight;
        const stick = Math.max(72, (innerHeight - h) / 2);
        pin.style.setProperty('--stick', stick + 'px');
        pin.style.height = (h + innerHeight * 1.5) + 'px';
        pin._stick = stick;
      };
      layout(); addEventListener('resize', layout); new ResizeObserver(layout).observe(sticky);
      let isDone = false, t0 = 0;
      const finish = () => {
        isDone = true; fig.classList.add('done');
        [0, 1].forEach((i, k) => setTimeout(() => { tagEls[i].textContent = TAGS[i].t; tagEls[i]._dec = false; decrypt(tagEls[i]); }, 200 + k * 60));
        t0 = performance.now();
      };
      if (reduce) { GRP.forEach(G => show(G, true)); finish(); return; }
      // pinned scroll, layer by layer: the base is annotated as the pin starts; the unshielded and shielded
      // layers lift together and the unshielded one lands (annotated); then the shielded one lifts on and lands
      frames.add(now => {
        if (!seen(sec)) return;
        const r = pin.getBoundingClientRect();
        const total = pin.offsetHeight - sticky.offsetHeight;
        const p = clamp(((pin._stick || 80) - r.top) / (total || 1));
        const g1 = EP(clamp((p - 0.06) / 0.27)), g2 = EP(clamp((p - 0.36) / 0.27));
        L.top.style.transform = `translateY(${((2 - g1 - g2) * 122.4).toFixed(2)}px)`;
        L.mid.style.transform = `translateY(${((1 - g1) * 122.4).toFixed(2)}px)`;
        show(GRP[0], p > 0.02);
        show(GRP[1], g1 > 0.985);
        show(GRP[2], g2 > 0.985);
        const gp = g2;
        if (gp > 0.985 && !isDone) finish();
        if (gp < 0.9 && isDone) { isDone = false; fig.classList.remove('done'); }
        if (isDone) {
          const th = th0 + (now - t0) / 18000 * Math.PI * 2;
          sqX = C.x + C.rx * Math.cos(th) - 20; sqY = C.y + C.ry * Math.sin(th) - 20;
          placeSq();
        }
      });
      ticks.add(() => {
        if (!seen(sec)) return;
        churn(g, 0.04);
        drawLayer(L.top, sh, { clip: [T] });
        drawZoom();
      });
    } catch (e) { }
  })();

  /* ================= S03 · two balances ================= */
  (() => {
    const box = $('#balances'); if (!box) return;
    watch(box);
    const dots = $('[data-dots]', box);
    const n = +dots.dataset.dots;
    dots.innerHTML = Array.from({ length: n }, () => '<i>•</i>').join('');
    const ds = $$('i', dots);
    when(box, () => {
      odo($('[data-odo]', box));
      ds.forEach((d, i) => setTimeout(() => d.classList.add('on'), 300 + i * 80));
      if (reduce) return;
      // idle: every 2–4 s one dot becomes a hex digit for 300 ms
      const flick = () => { setTimeout(() => { if (seen(box)) { const d = ds[(Math.random() * n) | 0]; d.textContent = rnd(HEX); d.classList.add('hx'); setTimeout(() => { d.textContent = '•'; d.classList.remove('hx'); }, 300); } flick(); }, 2000 + Math.random() * 2000); };
      flick();
    });
    // the mesh drifts slowly; the ink / cyan seam follows the pointer with a lag
    const mesh = $('#mesh'), imgs = $$('img', mesh);
    let target = 50, seam = 50, pointer = false;
    mesh.addEventListener('pointermove', e => { const r = mesh.getBoundingClientRect(); target = clamp((e.clientX - r.left) / r.width * 100, 8, 92); pointer = true; });
    mesh.addEventListener('pointerleave', () => { pointer = false; });
    if (reduce) return;
    frames.add(now => {
      if (!seen(box)) return;
      if (!pointer) target = 50 + 6 * Math.sin(now / 3200);
      seam += (target - seam) * 0.08;
      mesh.style.setProperty('--seam', seam.toFixed(2) + '%');
      const dx = (12 * Math.sin(now / 9000)).toFixed(2);
      imgs.forEach(i => i.style.transform = `translateX(${dx}px)`);
    });
  })();

  /* ================= S06 · the column that gets chosen ================= */
  (() => {
    const t = $('[data-wash]'); if (!t) return;
    const wash = $('.wash', t), head = $('.row-head', t);
    const cd = $('[data-countdown]', t);
    const place = () => {
      const on = innerWidth >= 760 && !reduce;
      t.classList.toggle('washing', on);
      if (!on) return;
      const hb = $('.c-b', head);
      wash.style.left = hb.offsetLeft + 'px'; wash.style.width = hb.offsetWidth + 'px';
      wash.style.top = head.offsetHeight + 'px'; wash.style.height = (t.offsetHeight - head.offsetHeight) + 'px';
    };
    place(); addEventListener('resize', place); new ResizeObserver(place).observe(t);
    t.style.setProperty('--wash-delay', '.42s');
    if (reduce) return;
    // numeral rolls from 2 to 1 as the wipe lands
    cd.innerHTML = '<span class="cd" aria-hidden="true"><span><span>2</span><span>1</span></span></span>';
    when(t, () => setTimeout(() => $('.cd > span', cd).style.transform = 'translateY(-50%)', 980));
  })();

  /* ================= S05 · one 15 s story: shield, transfer, unshield ================= */
  (() => {
    const box = $('#s05'); if (!box) return;
    watch(box); observe(box);
    const steps = $$('.step', box);
    const plays = [() => {}, () => {}, () => {}], rests = [() => {}, () => {}, () => {}];
    const NS = 'http://www.w3.org/2000/svg';

    // v3 tokens, rebuilt from their Figma layers. Every scene's rest frame is the Figma frame; motion moves the
    // tokens themselves, and a token changes state exactly where it crosses a plane (it is split along the
    // plane's line of intersection, so half a coin can be public and half encrypted mid-crossing).
    const V = 'assets/s05/v3/';
    const HEXL = ['b0fa74b66a217d34512dfc28bc3e', '637881b9f5b70a07b4a87fbe51e6', '7f8d2bc042cb8f3c2aa29c0e1a7b', '694ae717ce390f9f41b9a8c8cc56', '1b99601569503fe0c9c084bdb472',
      '000f39e1a4b7c2d0f6a380e7f4a9', 'c2eb0fa74b66a512dfc28bc3e637', '881b9f5b70a07b4a87fbe51e67f8', 'd2bc042cb8f3c2aa29c0e1a7b694', 'ae717ce390f9f41b9a8c8cc561b9'];
    const L = (st, src, x, y, w, h, cls) => { const i = document.createElement('img'); i.src = src; i.alt = ''; i.decoding = 'async'; i.className = 'ly' + (cls ? ' ' + cls : ''); i.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; st.appendChild(i); return i; };
    const box416 = (parent, cls) => { const d = div('ly' + (cls ? ' ' + cls : ''), parent); d.style.cssText = 'left:0;top:0;width:416px;height:296px'; return d; };
    // a clipped carrier: the outer box holds a fixed clip (one side of a plane), the inner box moves
    const carrier = (parent, clip) => { const w = box416(parent); if (clip) w.style.clipPath = clip; w.m = box416(w); return w; };
    const P = a => 'polygon(' + a.map(([x, y]) => `${x.toFixed(2)}px ${y.toFixed(2)}px`).join(',') + ')';
    // a confidential token: rim, face, masked hex (live text) and accent outline, in a box at (x, y)
    const conf = (st, n, o) => {
      const g = div('ly tok', st); g.style.cssText = `left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px`;
      L(g, V + n + '-rim.svg', o.rim[0], o.rim[1], o.rim[2], o.rim[3]);
      L(g, V + n + '-face.svg', o.face[0], o.face[1], o.face[2], o.face[3]);
      const t = div('ly hex', g);
      t.style.cssText = `left:${o.tx - o.w / 2}px;top:${o.ty}px;width:${o.w}px;font-size:${o.fs}px;line-height:${o.lh}px;` +
        `-webkit-mask-image:url(${V}${n}-mask.svg);mask-image:url(${V}${n}-mask.svg);-webkit-mask-position:${o.mp[0]}px ${o.mp[1]}px;mask-position:${o.mp[0]}px ${o.mp[1]}px;` +
        `-webkit-mask-size:${o.ms[0]}px ${o.ms[1]}px;mask-size:${o.ms[0]}px ${o.ms[1]}px`;
      const rows = HEXL.slice(0, o.rows).map(s => { const p = document.createElement('p'); p.textContent = s.slice(0, o.cols); t.appendChild(p); return p; });
      L(g, V + n + '-outline.svg', 0, 0, o.out[0], o.out[1], 'outl');
      g.churn = k => rows.forEach(p => { const a = [...p.textContent]; a.forEach((c, i) => { if (Math.random() < k) a[i] = rnd(HEX); }); p.textContent = a.join(''); });
      g.burst = 0;
      return g;
    };
    const C1 = { w: 164, h: 104, rim: [0.34, 48.96, 163.19, 55.09], face: [0.34, -0.66, 163.19, 94.3], tx: 81.5, ty: 2, fs: 6.2, lh: 7.75, mp: [6.867, 2.955], ms: [150.135, 83.07], rows: 10, cols: 28, out: [163.54, 104.21] };
    const C2 = { w: 168, h: 107, rim: [0.35, 50.4, 167.996, 56.71], face: [0.35, -0.65, 167.989, 97.015], tx: 84, ty: 2, fs: 6.4, lh: 8, mp: [7.07, 3.101], ms: [154.551, 85.513], rows: 10, cols: 28, out: [168.35, 107.275] };
    const C3 = { w: 113, h: 72, rim: [0.24, 33.84, 112.798, 38.077], face: [0.23, 0, 112.8, 64.155], tx: 56.5, ty: 1, fs: 5.2, lh: 6.5, mp: [5.875, 2.821], ms: [101.52, 56.043], rows: 8, cols: 26, out: [113.035, 72.0275] };
    const svgEl = (parent, w = 416, h = 296, vb = `0 0 ${w} ${h}`) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('viewBox', vb); s.classList.add('ly'); s.style.cssText = `left:0;top:0;width:${w}px;height:${h}px;overflow:visible`; parent.appendChild(s); return s; };
    const set = (el, css) => Object.assign(el.style, css);
    const T = [];
    const later = (f, ms) => T.push(setTimeout(f, ms));
    const seg = (t, a, b) => clamp((t - a) / (b - a));                 // 0..1 progress of t through [a, b]
    const settle = u => Math.sin(Math.PI * u) * (1 - u);               // a small landing bounce, 0 at both ends
    const runner = () => { let id = 0; const r = { stop: () => { cancelAnimationFrame(id); id = 0; }, go: f => { r.stop(); const t0 = performance.now(); const k = now => { if (f((now - t0) / 1000) !== false) id = requestAnimationFrame(k); else id = 0; }; id = requestAnimationFrame(k); } }; return r; };

    // 01 · shield. The bottom slot clears, then the public token sinks through the cyan plane: everything below the
    // plane's line of intersection is drawn as the encrypted token, so the rim turns to ciphertext first and the
    // face flips at the moment it passes the plane (the plane flashes). It lands with a little weight; a fresh
    // public token drops in on top.
    {
      const fig = $('#s05-1'), st = stage(fig, 416, 296);
      const CX = 208.3, PY = 148, RX = 81.6, RY = 47.15, FC0 = 70.6, DROP = 140;
      const arc = (rev) => { const a = []; for (let i = 0; i <= 32; i++) { const x = CX - RX + 2 * RX * i / 32; a.push([x, PY + RY * Math.sqrt(Math.max(0, 1 - ((x - CX) / RX) ** 2))]); } return rev ? a.reverse() : a; };
      const ABOVE = P([[-20, -20], [436, -20], [436, PY], ...arc(true), [-20, PY]]);
      const BELOW = P([[-20, PY], ...arc(false), [436, PY], [436, 316], [-20, 316]]);
      L(st, V + '1-shadow.svg', 0, 0, 416, 296);
      const encW = carrier(st);
      const c = conf(encW.m, 1, Object.assign({ x: 126, y: 164 }, C1));
      const plane = L(st, V + '1-plane.svg', 0, 0, 416, 296);
      const pubW = carrier(st);
      const mov = L(pubW.m, V + '1-public.svg', 126, 24, 164, 106);
      const top = L(st, V + '1-public.svg', 126, 24, 164, 106);
      fig.classList.add('ready');
      // the drop, as a cubic Hermite through (u, d, slope) knots: it eases off the top, slows right down while it
      // passes the plane (rim first, then the face flips), then falls into the slot and stops
      const KN = [[0, 0, 0], [0.36, 56, 70], [0.66, 82, 70], [1, DROP, 0]];
      const sink = u => { let i = 0; while (i < KN.length - 2 && u > KN[i + 1][0]) i++; const [u0, d0, m0] = KN[i], [u1, d1, m1] = KN[i + 1], h = u1 - u0, s = (u - u0) / h, s2 = s * s, s3 = s2 * s;
        return (2 * s3 - 3 * s2 + 1) * d0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * d1 + (s3 - s2) * h * m1; };
      const place = d => {
        mov.style.transform = `translateY(${d.toFixed(2)}px)`;
        encW.m.style.transform = `translateY(${(d - DROP).toFixed(2)}px)`;
        const fc = FC0 + d;
        if (fc + 12 < PY) { pubW.style.visibility = ''; pubW.style.clipPath = ''; encW.style.visibility = 'hidden'; }
        else if (fc < PY) { pubW.style.visibility = encW.style.visibility = ''; pubW.style.clipPath = ABOVE; encW.style.clipPath = BELOW; }
        else { pubW.style.visibility = 'hidden'; encW.style.visibility = ''; encW.style.clipPath = ''; }
      };
      const R = runner();
      const restF = () => { R.stop(); place(DROP); set(encW, { opacity: '', transform: '' }); set(top, { opacity: '', transform: '' }); set(plane, { filter: '' }); };
      restF();
      rests[0] = restF;
      plays[0] = () => {
        let flashed = false;
        R.go(t => {
          if (t < 0.32) { const u = EP(seg(t, 0, 0.32)); set(encW, { opacity: (1 - u).toFixed(3), transform: `translateY(${(4 * u).toFixed(2)}px)` }); return; }
          if (encW.style.opacity !== '1') { set(encW, { opacity: '1', transform: '' }); place(0); set(top, { opacity: '0' }); }
          if (t < 2.3) {
            const d = sink(seg(t, 0.32, 2.3)); place(d);
            if (!flashed && FC0 + d >= PY) { flashed = true; c.burst = 8; set(plane, { filter: 'brightness(1.06) saturate(1.8)' }); later(() => set(plane, { filter: '' }), 180); }
            return;
          }
          if (t < 2.62) { place(DROP + 3 * settle(seg(t, 2.3, 2.62))); return; }
          place(DROP);
          if (t < 3.3) return;
          if (t < 3.94) { const u = EP(seg(t, 3.3, 3.94)); set(top, { opacity: u.toFixed(3), transform: `translateY(${(-12 * (1 - u)).toFixed(2)}px)` }); return; }
          set(top, { opacity: '', transform: '' });
          return false;
        });
      };
      ticks.add(() => { if (!seen(box)) return; c.churn(c.burst ? 0.3 : 0.04); if (c.burst) c.burst--; });
    }

    // 02 · transfer. The amount itself travels: a small encrypted token lifts off the sender, runs the dashed route
    // (a cyan trace draws behind it), sinks into the contract (ring + hard churn while it computes), then a token
    // surfaces on the far side and settles into the receiver.
    {
      const fig = $('#s05-2'), st = stage(fig, 416, 296);
      L(st, V + '2-path.svg', 0, 0, 416, 296);
      const s = svgEl(st);
      s.innerHTML =
        '<path class="trace" d="M56 194V134H118" pathLength="1" stroke="#0AD9DC" stroke-width="1.4" fill="none" stroke-dasharray="1" stroke-dashoffset="1"/>' +
        '<path class="trace" d="M298 134H360V194" pathLength="1" stroke="#0AD9DC" stroke-width="1.4" fill="none" stroke-dasharray="1" stroke-dashoffset="1"/>' +
        '<ellipse class="rip" cx="56" cy="198" rx="32" ry="18" fill="none" stroke="#0AD9DC" stroke-width="1.2" opacity="0"/>' +
        '<ellipse class="rip" cx="360" cy="198" rx="32" ry="18" fill="none" stroke="#0AD9DC" stroke-width="1.2" opacity="0"/>';
      const big = conf(st, 2, Object.assign({ x: 124, y: 80 }, C2));
      const s2 = svgEl(st);
      s2.innerHTML = '<ellipse class="ring" cx="208.34" cy="127.86" rx="84" ry="48.5" fill="none" stroke="#0AD9DC" stroke-width="1.2" opacity="0"/>';
      const mini = box416(st, 'mini'); mini.style.width = '113px'; mini.style.height = '72px'; mini.style.transformOrigin = '0 0'; mini.style.opacity = '0';
      const m = conf(mini, 3, Object.assign({ x: 0, y: 0 }, C3));
      const [trA, trB] = $$('.trace', s), [ripA, ripB] = $$('.rip', s), ring = $('.ring', s2);
      fig.classList.add('ready');
      const FX = 56.63, FY = 32.08;                                     // face centre inside the mini token's box
      const put = (x, y, k, o) => { mini.style.transform = `translate(${(x - FX * k).toFixed(2)}px,${(y - FY * k).toFixed(2)}px) scale(${k.toFixed(4)})`; mini.style.opacity = o.toFixed(3); };
      const route = (pts, u) => { const L2 = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])); let d = u * L2.reduce((a, b) => a + b, 0); for (let i = 0; i < L2.length; i++) { if (d <= L2[i]) { const k = d / L2[i]; return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)]; } d -= L2[i]; } return pts[pts.length - 1]; };
      const ripple = (el, u, grow) => { el.setAttribute('opacity', (u > 0 && u < 1 ? 1 - u : 0).toFixed(3)); el.setAttribute('transform', `translate(${el.getAttribute('cx')} ${el.getAttribute('cy')}) scale(${(1 + grow * u).toFixed(3)}) translate(${-el.getAttribute('cx')} ${-el.getAttribute('cy')})`); };
      const K = 0.36, A = [[56, 190], [56, 134], [116, 134]], B = [[300, 134], [360, 134], [360, 190]];
      const R = runner();
      const restF = () => { R.stop(); mini.style.opacity = '0'; [trA, trB].forEach(p => { p.setAttribute('stroke-dashoffset', 1); p.style.opacity = ''; }); [ripA, ripB, ring].forEach(e => e.setAttribute('opacity', 0)); };
      restF();
      rests[1] = restF;
      plays[1] = () => {
        let hit = false;
        R.go(t => {
          // lift off the sender
          if (t < 0.36) { const u = EP(seg(t, 0, 0.36)); put(56, lerp(198, 190, u), lerp(0.2, K, u), u); ripple(ripA, seg(t, 0, 0.6), 0.35); }
          // run the route; the trace draws behind
          else if (t < 1.3) { const u = EI(seg(t, 0.36, 1.3)), [x, y] = route(A, u); put(x, y, K, 1); trA.setAttribute('stroke-dashoffset', (1 - u).toFixed(4)); ripple(ripA, seg(t, 0, 0.6), 0.35); }
          // sink into the contract
          else if (t < 1.56) { const u = EP(seg(t, 1.3, 1.56)); put(lerp(116, 150, u), 134, lerp(K, 0.16, u), 1 - u); if (!hit) { hit = true; big.burst = 7; } ripple(ring, seg(t, 1.36, 2.1), 0.18); }
          // computing on the ciphertext
          else if (t < 2.05) { mini.style.opacity = '0'; ripple(ring, seg(t, 1.36, 2.1), 0.18); }
          // surface on the far side and run to the receiver
          else if (t < 2.3) { const u = EP(seg(t, 2.05, 2.3)); put(lerp(266, 300, u), 134, lerp(0.16, K, u), u); ring.setAttribute('opacity', 0); }
          else if (t < 3.24) { const u = EI(seg(t, 2.3, 3.24)), [x, y] = route(B, u); put(x, y, K, 1); trB.setAttribute('stroke-dashoffset', (1 - u).toFixed(4)); }
          // settle into the receiver
          else if (t < 3.6) { const u = EP(seg(t, 3.24, 3.6)); put(360, lerp(190, 198, u), lerp(K, 0.2, u), 1 - u); ripple(ripB, seg(t, 3.3, 3.95), 0.35); }
          else if (t < 4.4) { mini.style.opacity = '0'; ripple(ripB, seg(t, 3.3, 3.95), 0.35); const u = seg(t, 3.8, 4.4); [trA, trB].forEach(p => p.style.opacity = (1 - u).toFixed(3)); }
          else { restF(); return false; }
        });
      };
      ticks.add(() => { if (!seen(box)) return; big.churn(big.burst ? 0.35 : 0.04); if (big.burst) big.burst--; m.churn(0.12); });
    }

    // 03 · unshield, then claim. The far slot clears; the encrypted token slides into the verification plane and is
    // split by it (the part through the plane is already public, tinted where the plane lies over it). It holds there
    // while the plane pulses (pending proof), then slides on and is claimed as a public token. A fresh encrypted
    // token fades in at the start.
    {
      const fig = $('#s05-3'), st = stage(fig, 416, 296);
      const holder = box416(st);
      const plateImg = L(holder, V + '3-plane.svg', 0, 0, 416, 296);
      const pulse = svgEl(st);
      pulse.innerHTML = '<path d="M192 35L224 53V233L192 215V35Z" fill="#0AD9DC" opacity="0"/>';
      const pulseP = $('path', pulse);
      const CY = 140.1, xAt = y => 208 + (y - CY) * 32 / 18;
      const LEFT = P([[-20, -20], [xAt(-20), -20], [xAt(316), 316], [-20, 316]]);
      const RIGHT = P([[xAt(-20), -20], [436, -20], [436, 316], [xAt(316), 316]]);
      // shadows travel with the tokens: lift them out of the plane drawing once it is inline
      let shL = null, shR = null;
      const encW = carrier(st, LEFT), pubW = carrier(st, RIGHT);
      const c = conf(encW.m, 3, Object.assign({ x: 10, y: 108 }, C3));
      const mv = L(pubW.m, V + '1-public.svg', 10, 108, 113, 73);
      // the plane lies over whatever has passed through it: a copy of the plane, masked to the moving public token
      const tint = svgEl(pubW.m, 113, 73, '10 108 113 73');
      tint.style.left = '10px'; tint.style.top = '108px';
      tint.style.webkitMaskImage = tint.style.maskImage = `url(${V}1-public.svg)`;
      tint.style.webkitMaskSize = tint.style.maskSize = '113px 73px';
      tint.innerHTML = '<path d="M192 35L224 53V233L192 215V35Z" fill="#0AD9DC" fill-opacity="0.11" stroke="#0AD9DC" stroke-width="1.25"/>';
      const rp = L(st, V + '1-public.svg', 294, 108, 113, 73);
      const lab = ['UNSHIELD', 'CLAIM'].map((t, i) => { const p = document.createElement('p'); p.className = 'ly s05-lab'; p.textContent = t; p.style.left = (i ? 249 : 99) + 'px'; p.style.width = (i ? 60 : 76) + 'px'; st.appendChild(p); return p; });
      fig.classList.add('ready');
      fetch(V + '3-plane.svg').then(r => r.text()).then(txt => {
        const svg = new DOMParser().parseFromString(txt, 'image/svg+xml').documentElement;
        if (svg.nodeName !== 'svg') return;
        svg.setAttribute('class', 'ly'); svg.style.cssText = 'left:0;top:0;width:416px;height:296px;overflow:visible';
        const gl = document.createElementNS(NS, 'g'), gr = document.createElementNS(NS, 'g');
        $$('path[stroke-opacity="0.13"]', svg).forEach(p => { const x = +(/M([\d.]+)/.exec(p.getAttribute('d')) || [0, 0])[1]; (x < 200 ? gl : gr).appendChild(p); });
        const root = svg.firstElementChild || svg; root.insertBefore(gr, root.firstChild); root.insertBefore(gl, root.firstChild);
        holder.replaceChild(svg, plateImg); shL = gl; shR = gr;
      }).catch(() => { });
      const place = d => {
        encW.m.style.transform = pubW.m.style.transform = `translateX(${d.toFixed(2)}px)`;
        tint.setAttribute('viewBox', `${(10 + d).toFixed(2)} 108 113 73`);
        if (shL) shL.setAttribute('transform', `translate(${d.toFixed(2)} 0)`);
      };
      const R = runner();
      const fade = (els, o, x) => els.forEach(e => { if (!e) return; if (e.style) { e.style.opacity = o; e.style.transform = x || ''; } });
      const restF = () => { R.stop(); place(0); fade([encW, rp], ''); if (shL) { shL.style.opacity = ''; shR.style.opacity = ''; } pulseP.setAttribute('opacity', 0); lab.forEach(l => l.classList.remove('hot')); };
      restF();
      rests[2] = restF;
      plays[2] = () => {
        R.go(t => {
          if (t < 0.32) { const u = EP(seg(t, 0, 0.32)); rp.style.opacity = (1 - u).toFixed(3); rp.style.transform = `translateY(${(3 * u).toFixed(2)}px)`; if (shR) shR.style.opacity = (1 - u).toFixed(3); return; }
          if (t < 1.36) { lab[0].classList.add('hot'); place(141.5 * EI(seg(t, 0.36, 1.36))); return; }
          if (t < 2.64) { const u = seg(t, 1.36, 2.64); pulseP.setAttribute('opacity', (0.1 * Math.sin(Math.PI * 3 * u) ** 2).toFixed(3)); c.burst = 2; place(141.5 + 1.2 * Math.sin(Math.PI * 4 * u) * (1 - u)); return; }
          if (t < 3.6) { pulseP.setAttribute('opacity', 0); lab[0].classList.remove('hot'); lab[1].classList.add('hot'); place(141.5 + 142.5 * EI(seg(t, 2.64, 3.6))); return; }
          if (t < 3.86) { place(284 + 2.5 * settle(seg(t, 3.6, 3.86))); return; }
          if (rp.style.opacity !== '1') {
            // the moving token now sits exactly where the resting one does: swap, then bring a new encrypted token in
            rp.style.opacity = '1'; rp.style.transform = ''; if (shR) shR.style.opacity = '';
            place(0); encW.style.opacity = '0'; if (shL) shL.style.opacity = '0';
          }
          if (t < 4.6) { const u = EP(seg(t, 3.96, 4.6)); encW.style.opacity = u.toFixed(3); encW.style.transform = `translateX(${(-8 * (1 - u)).toFixed(2)}px)`; if (shL) shL.style.opacity = u.toFixed(3); if (t > 4.2) lab[1].classList.remove('hot'); return; }
          restF();
          return false;
        });
      };
      ticks.add(() => { if (!seen(box)) return; c.churn(c.burst ? 0.3 : 0.04); if (c.burst) c.burst--; });
    }

    // the story: 5 s per step, in order, then loop; pauses off screen and restarts at 01
    let idx = -1, timer = 0;
    const activate = i => {
      idx = i; box._active = i;
      steps.forEach((s, k) => { s.classList.toggle('on', k === i); });
      const bar = $('.bar', steps[i]); bar.style.transition = 'none'; bar.style.transform = 'scaleX(0)'; void bar.offsetWidth; bar.style.transition = ''; bar.style.transform = '';
      rests.forEach((r, k) => k !== i && r());
      plays[i]();
      timer = setTimeout(() => activate((i + 1) % 3), 5000);
    };
    const stop = () => { clearTimeout(timer); timer = 0; idx = -1; box._active = -1; box.classList.remove('playing'); steps.forEach(s => s.classList.remove('on')); rests.forEach(r => r()); };
    if (reduce) return;
    frames.add(() => {
      const r = box.getBoundingClientRect();
      const on = r.top < innerHeight * 0.75 && r.bottom > innerHeight * 0.2;
      if (on && idx < 0) { box.classList.add('playing'); setTimeout(() => { if (box.classList.contains('playing') && idx < 0) activate(0); }, 600); idx = -2; }
      else if (!on && idx !== -1) stop();
    });
  })();

  /* ================= S07 · ASCII landscape: peaks rise as the section scrolls in ================= */
  (async () => {
    const fig = $('#s07-fig'); if (!fig) return;
    const sec = watch(fig.closest('.sec'));
    try {
      const sh = await sheet('assets/s07/pointcloud@2x.png', 1312, 288);
      const S = sh.S;
      const lightInk = (r, g, b) => Math.min(r, g, b) < 215;
      const PK = [152, 487, 822, 1162], HW = 112;
      const g0 = grid(sh, { ink: lightInk, bg: (r, g, b) => r > 240 && g > 240 && b > 240 });
      const YB = (g0.y0 / S) + Math.round((120 - g0.y0 / S) / 10) * 10; // row boundary nearest the field top
      const st = stage(fig, 1312, 288);
      const base = canvas(sh), bx = base.getContext('2d');
      bx.drawImage(sh.c, 0, 0);
      bx.fillStyle = '#fff'; PK.forEach(cx => bx.fillRect((cx - HW) * S, 0, HW * 2 * S, YB * S));
      st.appendChild(base);
      const orig = bx.getImageData(0, 0, base.width, base.height);
      const haze = g0.lit.filter(c => !PK.some(cx => c.x / S > cx - HW && c.x / S < cx + HW && c.y / S < YB));
      const peaks = PK.map((cx, k) => {
        const w = div('pk', st);
        w.style.cssText = `left:${cx - HW}px;top:0;width:${HW * 2}px;height:${YB}px`;
        const c = document.createElement('canvas'); c.width = HW * 2 * S; c.height = YB * S; c.style.cssText = `width:${HW * 2}px;height:${YB}px;display:block`;
        c.getContext('2d').drawImage(sh.c, (cx - HW) * S, 0, HW * 2 * S, YB * S, 0, 0, HW * 2 * S, YB * S);
        w.appendChild(c);
        const z = div('pz', st); z.style.cssText = `left:${cx - HW}px;top:0;width:${HW * 2}px;height:288px`; z.dataset.k = k;
        return w;
      });
      const PINS = [[150, 46], [484, 14], [820, 54], [1160, 30]].map(([x, y]) => { const p = div('pin', st); p.style.left = (x - 1) + 'px'; p.style.top = (y - 1) + 'px'; return p; });
      fig.classList.add('ready');
      // hover links peak and card both ways; the peak grows 25% and turns more cyan
      const cards = $$('#s07-cards .gi');
      const hi = k => { peaks.forEach((p, i) => p.classList.toggle('hi', i === k)); cards.forEach((c, i) => c.classList.toggle('on', i === k)); };
      $$('.pz', st).forEach(z => { z.addEventListener('pointerenter', () => hi(+z.dataset.k)); z.addEventListener('pointerleave', () => hi(-1)); });
      cards.forEach((c, i) => { c.addEventListener('pointerenter', () => hi(i)); c.addEventListener('pointerleave', () => hi(-1)); });
      if (reduce) return;
      // the field is alive at rest: a faint heat-haze flicker, 5% of cells
      let dim = [];
      ticks.add(() => {
        if (!seen(sec)) return;
        dim.forEach(c => bx.putImageData(orig, 0, 0, c.x, c.y, c.w, c.h));
        dim = [];
        const n = Math.round(haze.length * 0.05);
        bx.fillStyle = 'rgba(255,255,255,.62)';
        for (let i = 0; i < n; i++) { const c = haze[(Math.random() * haze.length) | 0]; bx.fillRect(c.x, c.y, c.w, c.h); dim.push(c); }
      });
      // scroll raises the four peaks, 120 ms apart; pins drop and blink
      const rows = Math.round(YB / 10), blinked = [0, 0, 0, 0];
      frames.add(() => {
        if (!seen(sec)) return;
        const r = fig.getBoundingClientRect();
        const q = clamp((innerHeight * 0.95 - r.top) / (innerHeight * 0.55));
        peaks.forEach((p, k) => {
          const qk = EP(clamp((q - k * 0.06) / 0.72));
          const vis = Math.round(qk * rows);
          p.style.clipPath = `inset(${(rows - vis) * 10}px 0 0 0)`;
          if (vis === rows && !blinked[k]) { blinked[k] = 1; PINS[k].classList.add('blink'); }
          if (vis < rows - 2) { blinked[k] = 0; PINS[k].classList.remove('blink'); }
        });
      });
    } catch (e) { }
  })();

  /* ================= S08 · new product: the page floods cyan; guilloché ripples; cipher churns =================
     Flood top-down (800 ms) → the shielded half decrypts in from the divider → idle: a ripple runs out
     through the guilloché rings every 4 s, ciphertext churns at 4 %, and the 4× zoom reads row by row. */
  (async () => {
    const fig = $('#s08-fig'); if (!fig) return;
    const sec = watch(fig.closest('.sec'));
    // background floods cyan top-down, 800 ms, when the section is 20% in view
    const fl = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { sec.classList.add('flood'); fl.disconnect(); } }), { threshold: 0.2 });
    fl.observe(sec);
    observe(fig);
    try {
      const sh = await sheet('assets/s08/coin@2x.png', 704, 720); await fontsReady;
      const S = sh.S, DIV = 352;
      const ZOOM = [473, 488, 174, 175];
      // the coin's own silhouette: redrawn cells never spill past the edge
      const orig = document.createElement('canvas'); orig.width = sh.c.width; orig.height = sh.c.height; orig.getContext('2d').drawImage(sh.c, 0, 0);
      const g = grid(sh, { ink: isAccent, bg: isConf, box: [DIV, 0, 704 - DIV, 720], skip: [ZOOM, [512, 292, 56, 56]], cw: 5, ch: 8, fs: 8.33 });   // this export sets its cipher on a 5 × 8 grid
      const gz = grid(sh, { ink: isAccent, bg: isConf, box: ZOOM, cw: 10, ch: 16, fs: 16.67 });
      const st = stage(fig, 704, 720);
      const pub = canvas(sh), shd = canvas(sh);
      const sx = shd.getContext('2d');
      const drawShd = () => { drawLayer(shd, sh, { rect: [DIV, 0, 704 - DIV, 720] }); sx.save(); sx.globalCompositeOperation = 'destination-in'; sx.drawImage(orig, 0, 0); sx.restore(); };
      // public half: the engraving, plus an inked copy the ripple reveals
      const px = pub.getContext('2d');
      const inked = document.createElement('canvas'); inked.width = sh.c.width; inked.height = sh.c.height;
      { // only the engraved lines, never the white face, turn ink where the ripple passes
        const ix = inked.getContext('2d'), w = DIV * S, h = inked.height;
        const src = orig.getContext('2d').getImageData(0, 0, w, h), out = ix.createImageData(w, h), d = src.data, o = out.data;
        for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (d[i + 3] > 0 && l < 235) { o[i] = 0; o[i + 1] = 22; o[i + 2] = 35; o[i + 3] = Math.min(255, (255 - l) * 2.2) * d[i + 3] / 255; } }
        ix.putImageData(out, 0, 0);
      }
      const FC = [352, 372], FR = [250, 143];          // public face ellipse
      const ellP = (r, ccw) => px.ellipse(FC[0] * S, FC[1] * S, FR[0] * r * S, FR[1] * r * S, 0, 0, Math.PI * 2, ccw);
      const drawPub = w => {
        px.clearRect(0, 0, pub.width, pub.height);
        px.save(); px.beginPath(); px.rect(0, 0, DIV * S, pub.height); px.clip();
        px.drawImage(orig, 0, 0);
        if (w != null && w > 0 && w < 1) {
          const r = lerp(0.2, 1.02, EP(w));
          px.beginPath(); ellP(r); ellP(Math.max(0.01, r - 0.09), true); px.clip();
          px.globalAlpha = 1 - w * 0.7; px.drawImage(inked, 0, 0);
        }
        px.restore();
      };
      st.append(pub, shd);
      drawPub(null); drawShd();
      fig.classList.add('ready');
      if (reduce) return;
      // entrance: the shielded half decrypts in from the divider outwards, once the flood has landed
      g.lit.forEach(g.blank); gz.lit.forEach(gz.blank); drawShd();
      await new Promise(res => fig.classList.contains('in') ? res() : when(fig, res));
      await sleep(560);
      const t0 = performance.now();
      let todo = [...g.lit.map(c => (c.at = t0 + (c.x / S - DIV) * 2.6 + Math.random() * 120, c.g = g, c)),
                  ...gz.lit.map(c => (c.at = t0 + 700 + (c.y / S - ZOOM[1]) * 3, c.g = gz, c))];
      todo.forEach(c => c.left = 2);
      await new Promise(res => {
        const f = now => {
          todo = todo.filter(c => { if (now < c.at) return true; if (c.left-- > 0) { c.g.put(c, rnd(HEX)); c.at = now + 90; return true; } c.g.put(c, rnd(CIPH)); return false; });
          drawShd();
          todo.length ? requestAnimationFrame(f) : res();
        };
        requestAnimationFrame(f);
      });
      // idle
      const rows = [...new Set(gz.lit.map(c => c.y))].sort((a, b) => a - b);
      let zr = 0, rp = performance.now(), last = 0;
      frames.add(now => {
        if (!seen(sec) || now - last < 33) return; last = now;
        const w = ((now - rp) % 4000) / 2400;                                 // 2.4 s ripple, 1.6 s rest
        drawPub(w < 1 ? w : null);
      });
      ticks.add(() => {
        if (!seen(sec)) return;
        churn(g, 0.04);
        // the zoom reads one row per tick, top to bottom
        const y = rows[zr++ % rows.length];
        gz.lit.forEach(c => { if (c.y === y) gz.put(c, rnd(HEX + '.')); });
        drawShd();
      });
    } catch (e) { }
  })();

  /* ================= S09 · FAQ accordion: height eases, + turns to −, number decrypts ================= */
  if (matchMedia('(max-width:760px)').matches) $$('.faq-row.open').forEach(r => { r.classList.remove('open'); $('button', r).setAttribute('aria-expanded', 'false'); });
  $$('.faq-row').forEach(row => {
    const b = $('button', row), n = $('.faq-n', row);
    b.addEventListener('click', () => {
      const open = !row.classList.contains('open');
      row.classList.toggle('open', open);
      b.setAttribute('aria-expanded', open);
      if (open) { n._dec = false; decrypt(n); }
    });
  });

  /* ================= S10 · the coin separates (bookend to the hero) =================
     Arrives as one coin. The public coin lifts off the confidential one, and the ciphertext boots from the centre out. Idle: the top coin floats,
     a packet travels between the coins every few seconds and changes state halfway (square ⇄ hex). Hovering the main button parts the coins further. */
  (async () => {
    const fig = $('#s10-fig'); if (!fig) return;
    const sec = watch(fig.closest('.sec'));
    try {
      const sh = await sheet('assets/s10/token@2x.png', 797, 620); await fontsReady;
      const g = grid(sh, { ink: isAccent, bg: isConf });
      // the public coin's underside, fitted from the export: ellipse centre (382,196), radii 195 × 112
      const curve = [];
      for (let x = 578; x >= 186; x -= 6) curve.push([x, 196 + 112 * Math.sqrt(clamp(1 - ((x - 382) / 195) ** 2)) + 1.5]);
      const TOPC = [[0, 0], [797, 0], [797, 196], ...curve, [0, 196]];
      const SHADOW = [[577, 196], [797, 196], [797, 620], [577, 620]];
      const st = stage(fig, 797, 620);
      const shadow = canvas(sh, 's10-shadow'), bottom = canvas(sh), fx = canvas(sh), top = canvas(sh);
      drawLayer(shadow, sh, { clip: [SHADOW], minus: [TOPC] });
      // phones: the mobile frame has no ground shadow, so the lower coin is cut to its own outline
      const phone = matchMedia('(max-width:760px)').matches;
      const ell = (cx, cy, rx, ry) => Array.from({ length: 72 }, (_, i) => [cx + rx * Math.cos(i / 72 * Math.PI * 2), cy + ry * Math.sin(i / 72 * Math.PI * 2)]);
      const COIN = [ell(383, 404, 199, 105), ell(383, 452, 199, 105), [[184, 404], [582, 404], [582, 452], [184, 452]]];
      const drawBottom = () => drawLayer(bottom, sh, phone ? { clip: COIN, minus: [TOPC] } : { minus: [TOPC, SHADOW] });
      drawLayer(top, sh, { clip: [TOPC] });
      shadow.style.transformOrigin = '577px 420px';
      st.append(shadow, bottom, fx, top);
      const STACK = 214;                                   // how far down the public coin starts: resting on the other
      if (reduce) { drawBottom(); fig.classList.add('ready'); return; }
      // ciphertext waits; the bottom face is plain until the coins part
      const FC = [383, 404], FR = [196, 102];               // confidential face: centre and radii
      g.lit.forEach(c => { c.d = Math.hypot((c.x / sh.S - FC[0]) / FR[0], (c.y / sh.S - FC[1]) / FR[1]); g.blank(c); });
      drawBottom();
      top.style.transform = `translateY(${STACK}px)`;
      shadow.style.transform = 'scale(1,1)';
      fig.classList.add('ready');
      const fc = fx.getContext('2d'), FS = sh.S;
      const INK = '#001623', ACC = '#0ad9dc';
      // state
      let lift = STACK, vel = 0, target = STACK, extra = 0, extraT = 0;
      let axisP = 0, booted = false, started = false;
      const packets = [];
      const cta = $('#s10-cta');
      const part = on => { extraT = on ? 18 : 0; if (on && booted) send(); };
      cta.addEventListener('pointerenter', () => part(1)); cta.addEventListener('pointerleave', () => part(0));
      cta.addEventListener('focus', () => part(1)); cta.addEventListener('blur', () => part(0));
      let dir = 1;
      const send = () => { packets.push({ t0: performance.now(), dir, crossed: false }); dir = -dir; };
      const tween = (ms, ease, f) => new Promise(res => { const t0 = performance.now(); const step = now => { const p = clamp((now - t0) / ms); f(ease(p)); p < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
      const run = async () => {
        started = true;
        await sleep(200);
        target = 0;                                                       // 1 · the public coin lifts (spring, slight settle)
        await sleep(320);
        await sleep(420);
        const t0 = performance.now();                                     // 3 · ciphertext boots from the centre out
        let todo = g.lit.map(c => (c.at = t0 + clamp(c.d) * 900 + Math.random() * 120, c.left = 2, c));
        await new Promise(res => {
          const f = now => {
            todo = todo.filter(c => { if (now < c.at) return true; if (c.left-- > 0) { g.put(c, rnd(HEX)); c.at = now + 90; return true; } g.put(c, Math.random() < 0.08 ? '.' : rnd(HEX)); return false; });
            drawBottom();
            todo.length ? requestAnimationFrame(f) : res();
          };
          requestAnimationFrame(f);
        });
        await tween(320, EP, p => axisP = p);                             // 4 · the axis links the two coins
        booted = true;
        send();
      };
      const frame = now => {
        if (!seen(sec)) return;
        const r = sec.getBoundingClientRect();
        if (!started && r.top < innerHeight * 0.55) run();
        // scroll adds a little more air as the section moves up
        const sp = phone ? 0 : clamp((innerHeight * 0.2 - r.top) / innerHeight) * 22;   // phones: the box is small, no extra scroll lift
        extra += (extraT - extra) * 0.08;
        const fl = booted ? Math.sin(now / 4000 * Math.PI * 2) * 3 : 0;   // idle: 3 px on a 4 s sine
        const goal = target - (booted || target === 0 ? sp + extra + fl : 0);
        vel += (goal - lift) * 0.045; vel *= 0.8; lift += vel;            // spring
        top.style.transform = `translateY(${lift.toFixed(2)}px)`;
        const open = clamp(1 - lift / STACK, 0, 1.3);
        shadow.style.transform = `scale(${(1 + 0.08 * open).toFixed(4)},${(1 + 0.03 * open).toFixed(4)})`;
        shadow.style.opacity = (1 - 0.22 * open).toFixed(3);
        shadow.style.filter = `blur(${(open * 0.8).toFixed(2)}px)`;
        // the axis and packets
        fc.setTransform(FS, 0, 0, FS, 0, 0); fc.clearRect(0, 0, 797, 620);
        const uy = 196 + lift + 112, yc = (196 + lift + 404) / 2 + 6;   // underside bottom, midpoint of the gap
        if (axisP > 0) {                                                  // dashed axis from the confidential face up to the public coin
          const y0 = FC[1], y1 = lerp(y0, uy - 6, axisP);
          fc.strokeStyle = ACC; fc.lineWidth = 1; fc.setLineDash([3, 3]); fc.lineDashOffset = -now / 60;
          fc.beginPath(); fc.moveTo(382.5, y0); fc.lineTo(382.5, y1); fc.stroke(); fc.setLineDash([]);
        }
        for (let i = packets.length - 1; i >= 0; i--) {
          const pk = packets[i], q = clamp((now - pk.t0) / 1400);
          const e = EI(q), a = pk.dir > 0 ? FC[1] : uy - 8, b = pk.dir > 0 ? uy - 8 : FC[1], y = lerp(a, b, e);
                    const below = y > yc;                                           // lower half: confidential (hex); upper half: public (square)
          if (below) { fc.fillStyle = INK; fc.fillRect(376, y - 7, 13, 14); fc.font = '500 10px "Geist Mono", monospace'; fc.textAlign = 'center'; fc.fillStyle = ACC; fc.fillText(rnd(HEX), 382.5, y + 3.5); fc.strokeStyle = ACC; fc.strokeRect(376.5, y - 6.5, 12, 13); }
          else { fc.fillStyle = '#fff'; fc.fillRect(377, y - 6, 11, 12); fc.strokeStyle = INK; fc.lineWidth = 1; fc.strokeRect(377.5, y - 5.5, 10, 11); }
          if (q >= 1) { packets.splice(i, 1); if (pk.dir < 0) { g.lit.filter(c => c.d < 0.35).forEach(c => g.put(c, rnd(HEX))); drawBottom(); } }
        }
      };
      frames.add(frame);
      setInterval(() => { if (booted && seen(sec) && !document.hidden) send(); }, 4800);
      ticks.add(() => { if (!seen(sec) || !booted) return; churn(g, 0.04, HEX + HEX + '.'); drawBottom(); });
    } catch (e) { }
  })();

  /* ================= Banner · the ASCII field drifts; characters under the pointer turn cyan ================= */
  (() => {
    const b = $('#banner'); if (!b || reduce) return;
    watch(b);
    const track = $('.track', b), cv = $('.trail', b), cx = cv.getContext('2d');
    if (innerWidth > 1440) track.appendChild(track.firstElementChild.cloneNode());
    const size = () => { cv.width = b.clientWidth * devicePixelRatio; cv.height = b.clientHeight * devicePixelRatio; };
    size(); addEventListener('resize', size);
    let p = null, t0 = performance.now(), lastF = 0;
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); p = [(e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio]; });
    b.addEventListener('pointerleave', () => p = null);
    frames.add(now => {
      if (!seen(b)) return;
      track.style.transform = `translateX(${-(((now - t0) / 1000 * 6) % 1440).toFixed(2)}px)`;   // 6 px per second, seamless wrap
      const dt = now - (lastF || now); lastF = now;
      cx.globalCompositeOperation = 'destination-out';
      cx.fillStyle = `rgba(0,0,0,${clamp(dt / 600 * 2.6, 0.02, 0.3)})`;              // fades over ~600 ms
      cx.fillRect(0, 0, cv.width, cv.height);
      cx.globalCompositeOperation = 'source-over';
      if (p) { const R = 70 * devicePixelRatio, gr = cx.createRadialGradient(p[0], p[1], 0, p[0], p[1], R); gr.addColorStop(0, 'rgba(10,217,220,.9)'); gr.addColorStop(1, 'rgba(10,217,220,0)'); cx.fillStyle = gr; cx.fillRect(p[0] - R, p[1] - R, R * 2, R * 2); }
    });
  })();

  /* ================= S08 · encrypted product name =================
     Each .enc word churns on the 10 fps cipher tick (1–2 glyphs a tick) while three blur squares
     hop between glyph cells every ~600 ms. Reduced motion: one still frame. */
  (() => {
    const G = '0123456789abcdef.', N = 4;
    const rnd = () => G[Math.random() * G.length | 0];
    $$('.enc').forEach(el => {
      const t = el.querySelector('.enc-t');
      const ch = Array.from({ length: N }, rnd); t.textContent = ch.join('');
      const sq = [0, 1, 2].map(() => { const i = document.createElement('i'); el.appendChild(i); return i; });
      const hop = () => {
        const w = t.offsetWidth / N;                                   // one glyph cell, px
        const cells = [0, 1, 2, 3].sort(() => Math.random() - .5);     // no two squares on one cell
        sq.forEach((i, j) => i.style.transform = `translate(${(cells[j] * w + Math.random() * w * .35).toFixed(1)}px,${((Math.random() - .5) * w * .5).toFixed(1)}px)`);
      };
      fontsReady.then(hop);
      if (reduce) return;
      watch(el); let k = 0;
      ticks.add(() => {
        if (!seen(el)) return;
        const m = Math.random() < .4 ? 2 : 1;
        for (let j = 0; j < m; j++) ch[Math.random() * N | 0] = rnd();
        t.textContent = ch.join('');
        if (++k % 6 === 0) hop();
      });
    });
  })();
})();
