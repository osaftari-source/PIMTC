/* ==========================================================
   PIMTC: the moving parts of the Home page, and the court that
   closes and opens between pages.

   Scenes.mount(home)  starts the scroll scenes on a freshly drawn Home page
   Scenes.unmount()    stops them when another page opens
   Scenes.measure()    call after something on Home changed height
   Scenes.gate(turn)   closes the court, runs turn(), opens it again

   Everything here is decoration. With reduced motion, or on a very short
   screen, html.moves is left off and the page reads from top to bottom.
   ========================================================== */
window.Scenes = (() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = n => Math.min(1, Math.max(0, n));
  const part = (n, a, b) => clamp((n - a) / (b - a));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const last = new WeakMap();                              // skip writes that change nothing
  const set = (el, name, value) => {
    const v = typeof value === 'number' ? value.toFixed(4) : value, had = last.get(el) || last.set(el, {}).get(el);
    if (had[name] !== v) el.style.setProperty(name, had[name] = v);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- The court, drawn to real proportions, one half at a time
  const half = wide => {
    const x0 = 11, x1 = 89, y0 = 13, single = (x1 - x0) * .125, service = 100 - (100 - y0) * .539;
    const l = (a, b, c, d) => wide ? `M${b} ${a}L${d} ${c}` : `M${a} ${b}L${c} ${d}`;
    const box = wide ? `x="${y0}" y="${x0}" width="${100 - y0}" height="${x1 - x0}"` : `x="${x0}" y="${y0}" width="${x1 - x0}" height="${100 - y0}"`;
    const d = l(x0, 100, x0, y0) + l(x0, y0, x1, y0) + l(x1, y0, x1, 100) + l(x0 + single, y0, x0 + single, 100) + l(x1 - single, y0, x1 - single, 100)
      + l(x0 + single, service, x1 - single, service) + l(50, service, 50, 100) + l(50, y0, 50, y0 + 3);
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect ${box} fill="#2F7AC4"/><path d="${d}" fill="none" stroke="#fff" stroke-width="5" vector-effect="non-scaling-stroke"/></svg>`;
  };
  const drawCourts = () => {
    const wide = innerWidth > innerHeight;
    root.classList.toggle('wide', wide);
    for (const el of $$('.half')) {
      el.innerHTML = half(wide) + '<i></i>';
      if (el.classList.contains('b')) $('svg', el).style.transform = wide ? 'scaleX(-1)' : 'scaleY(-1)';
    }
  };

  let at = {}, rows = [], textEnd = 0, vw, vh, moves = false, home = null;

  // ---------- Scenes. In the opening scene, u counts screens scrolled
  const sky = $('.sky');
  let play, serve, about, rally, floor, champs, people, flood, lines, numbers, names, court, photos, flows;
  const LINES = [[.8, 1.66], [1.7, 2.8]];                 // when each line of the story comes and goes
  const collect = home => {
    [play, serve, about, rally, floor, champs, people, flood, court] = ['.play', '.serve', '.about', '.rally', '.floor', '.champs', '.people', '.flood', '.play .court'].map(q => $(q, home));
    lines = $$('p', about).map(p => {
      p.innerHTML = p.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
      return { p, words: $$('.w', p) };
    });
    numbers = $$('li', rally);
    names = $$('li', champs);
    photos = $$('figure', people);
    flows = $$('.flow', home);
  };
  const HITS = [3.1, 3.9, 4.7], LAST = 10.7;
  let stops = [];

  // ---------- On touch screens a swipe stops at the next scene, however hard the flick (see .stop in the CSS)
  const SCENE_STOPS = [0, 1.36, 2.45, 3.35, 4.15, 4.86, 6.3, 7.55, 9.1, 10.55], PHOTO_STOPS = [.27, .67];
  const placeStops = () => {
    const box = $('.home'), top = box.getBoundingClientRect().top + scrollY, list = SCENE_STOPS.map(u => [u * vh]);
    for (const f of flows) {
      if (f.matches('.join')) list.push(...PHOTO_STOPS.map(p => [at.people.top + at.people.len * p]), [f.at.top + f.at.len / 2]);
      else if (!f.matches('.titles')) list.push([f.at.top, f.matches('.links') ? document.body.getBoundingClientRect().bottom + scrollY - f.at.top : f.at.end - f.at.top]);   // full height, so a long list still scrolls freely
      else {                                               // one stop per scoreboard, where it comes to rest on the stack
        const head = $('h2', f).getBoundingClientRect();
        let y = head.bottom + scrollY;
        for (const b of $$('.board', f)) {
          const style = getComputedStyle(b);
          y += parseFloat(style.marginTop);
          list.push([b === $('.board', f) ? head.top + scrollY - 84 : y - parseFloat(style.top)]);   // the first one keeps the heading in view
          y += b.offsetHeight;
        }
      }
    }
    const marks = $$('.stop', box);
    if (marks.length !== list.length) {
      for (const m of marks) m.remove();
      marks.length = 0;
      for (const _ of list) marks.push(box.appendChild(Object.assign(document.createElement('i'), { className: 'stop' })));
    }
    list.forEach(([y, tall = 1], i) => { marks[i].style.top = Math.round(y - top) + 'px'; marks[i].style.height = Math.floor(tall) + 'px'; });
  };

  const DEEP = '#061429';
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const measure = () => {
    vw = root.clientWidth; vh = moves ? $('.pin', play).offsetHeight : innerHeight;   // the pin keeps its height when the address bar hides
    const box = el => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, len: r.height - vh, end: r.bottom + scrollY }; };
    at = { play: box(play), people: box(people) };
    textEnd = $('p', serve).offsetTop + $('p', serve).offsetHeight;
    rows = $$('.row', home).filter(r => r.offsetParent).map(el => ({ el, top: el.getBoundingClientRect().top + scrollY }));
    for (const f of flows) f.at = box(f);
    // sky colours: [scroll position, top, bottom]
    const list = [[0, '#0A1F3D', '#1D5596'], [vh, '#0A1F3D', '#17447A'], [2.5 * vh, '#0A1F3D', '#17447A'], [4.7 * vh, '#071730', '#123A6B'], [5.8 * vh, '#071730', '#123A6B'], [8 * vh, DEEP, DEEP], [LAST * vh, DEEP, DEEP]];
    let before = [DEEP, DEEP];
    for (const f of flows) {
      const now = f.dataset.sky.split(' ');
      if (f.matches('.join')) list.push([at.people.top + at.people.len * .45, ...before], [at.people.top + at.people.len * .5, ...now]);   // hidden behind the photos
      else if (now.join() !== before.join()) {
        list.push([f.at.top - vh * .92, ...before]);
        list.push([f.at.top - vh * .3, ...now]);
      }
      before = now;
    }
    stops = list.map(([y, a, b]) => [y, rgb(a), rgb(b)]);
    if (moves) placeStops();
  };

  const drawSky = s => {
    let i = stops.findIndex(k => k[0] > s);
    if (i < 0) i = stops.length;
    const p = stops[Math.max(0, i - 1)], q = stops[Math.min(i, stops.length - 1)], t = q[0] > p[0] ? part(s, p[0], q[0]) : 0;
    const blend = n => `rgb(${p[n].map((v, j) => Math.round(mix(v, q[n][j], t))).join()})`;
    set(sky, '--a', blend(1));
    set(sky, '--b', blend(2));
  };
  // The camera climbs from standing on the court (90 degrees) to straight above it (0).
  // The horizon follows from the same angle, so floor and court move as one thing.
  const LENS = 1300, CLIMB = [4.95, 7.05];
  const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
  const tiltAt = u => 90 * (1 - smooth(part(u, ...CLIMB)));
  const lineAt = u => u < 1 ? mix(.94, .27, ease(u)) : u < CLIMB[0] ? mix(.27, .5, ease(part(u, 2.5, 3.05))) : Math.max(-.05, .5 - LENS / vh / Math.tan(Math.max(.01, tiltAt(u)) * Math.PI / 180));

  // Focus follows the ball: the closer it is to the camera, the softer the court behind it
  const ballSize = () => Math.min(vw * .11, vh * .075, 62);
  const focusOn = b => {
    const px = b ? Math.round(clamp(1 - ballSize() * 1.1 / b.r) * 40) / 2 : 0, blur = px < 1 ? 'none' : `blur(${px}px)`;
    set(floor, 'filter', blur);
    set(court, 'filter', blur);                            // never while the court opens: a filter would flatten it
  };

  const see = (el, on) => { el.style.visibility = on ? '' : 'hidden'; };
  const drawScenes = s => {
    drawSky(s);
    const u = s / vh;
    if (u < LAST + 1.2) {
      set(serve, '--out', part(u, .08, .6)); see(serve, u < .6);
      lines.forEach(({ p, words }, k) => {
        const [from, to] = LINES[k];
        see(p, u > from && u < to);
        set(p, '--gone', part(u, to - .22, to));
        words.forEach((w, i) => set(w, '--on', ease(part(u, from + i * .07, from + .16 + i * .07))));
      });
      set(floor, '--line', lineAt(u));
      set(floor, '--fill', part(u, 2.55, 3));
      see(floor, u < 8.2);
      numbers.forEach((n, i) => n.classList.toggle('on', u >= HITS[i] && (i === numbers.length - 1 || u < HITS[i + 1])));
      set(rally, '--out', ease(part(u, 5, 5.5))); see(rally, u < 5.5);
      const open = part(u, 8.25, 9.95), tilt = tiltAt(u);
      set(court, '--drawn', ease(part(u, 5.2, 5.95)));
      set(court, '--tilt', tilt);
      set(court, '--drop', vh * .4 * tilt / 90);
      set(court, '--open', smooth(open));
      see(court, u > 5.2 && open < 1);
      champs.classList.toggle('in', open > 0);
      set(champs, '--near', smooth(part(u, 8.3, 10.2)));
      set(champs, '--out', part(u, LAST + .15, LAST + .6));
      names.forEach((n, i) => set(n, '--on', ease(part(u, 9.25 + i * .28, 9.65 + i * .28))));
    }
    const p = (s - at.people.top) / at.people.len;
    if (p > -1 && p < 2) {
      photos.forEach((f, i) => {
        const q = part(p, i * .4 - .04, i * .4 + .4);
        set(f, '--grow', Math.pow(part(q, 0, .5), 1.6) * 1.45);
        set(f, '--clear', part(q, .16, .42));
        set(f, '--pan', mix(12, 88, part(q, .3, 1)) + '%');
      });
      set(flood, '--grow', Math.pow(part(p, .82, 1), 1.6) * 1.45);
    }
    flows.forEach((f, i) => {
      const enter = f.at.top - s, leave = f.at.end - s;
      if (enter > vh * 1.2 || leave < -vh * .2) return;
      const last = i === flows.length - 1;
      set(f.firstElementChild, '--vis', Math.min(1 - part(enter, vh * .55, vh * .85), last ? 1 : part(leave, vh * .1, vh * .45)));
    });
    for (const { el, top } of rows) set(el, '--p', part(s, top - vh * .95, top - vh * .7));
  };

  // ---------- Where the ball is for a given scroll position. It never leaves the scene
  const ballAt = s => {
    const wide = vw > 899, u = s / vh;
    const big = wide ? Math.min(vh * .43, vw * .27) : Math.min(vw * .56, vh * .36);
    const start = wide ? { x: vw * .73, y: vh * .54 } : { x: vw * .5, y: Math.max(vh - big * .84, textEnd + 22 + big) };
    const r = ballSize(), floorY = lineAt(u) * vh - r;
    const xs = [.8, .5, .2];
    const ground = (x, y, squash = 0) => {
      const h = clamp((floorY - y) / (vh * .4));
      return { x: x * vw, y, r, squash, shade: [x * vw, floorY + r + 4, r * mix(1.2, 2, h), .18, .6 * (1 - h)] };
    };
    if (u < 1) { const t = ease(u); return { x: mix(start.x, vw * .12, t), y: mix(start.y, floorY, t), r: mix(big, r, Math.pow(t, .7)) }; }
    if (u < 2.5) return ground(mix(.12, .88, part(u, 1, 2.5)), floorY);
    if (u < HITS[0]) {                                      // hops as the net sinks to become the floor
      const t = part(u, 2.5, HITS[0]);
      return ground(mix(.88, xs[0], t), mix(vh * .27 - r, vh * .5 - r, t) - 4 * t * (1 - t) * vh * .16);
    }
    if (u < HITS[2]) {
      const i = u < HITS[1] ? 0 : 1, t = part(u, HITS[i], HITS[i + 1]), up = 4 * t * (1 - t);
      return ground(mix(xs[i], xs[i + 1], t), floorY - up * vh * .3, clamp(1 - up * 10));
    }
    // Last bounce goes high while the camera climbs over the court, then it comes down on the net
    const low = Math.min(vw, vh) * .045, rise = part(u, HITS[2], 6.8), mid = { x: vw / 2, y: vh / 2 };
    if (u < 6.8) {
      const t = ease(rise), out = 1 - (1 - rise) * (1 - rise);
      const b = { x: mix(xs[2] * vw, mid.x, t), y: mix(vh * .5 - r, vh * .34, out), r: mix(r, low * 5, t), squash: clamp(1 - rise * 9) };
      b.shade = [b.x, mix(vh * .5 + 4, vh * .66, t), r * 1.4, mix(.18, 1, t), .5 * (1 - Math.min(1, rise * 5)) + .25 * part(rise, .6, 1)];
      return b;
    }
    if (u < 8.9) {
      if (u >= 8.25) { const t = part(u, 8.25, 8.9); return { ...mid, r: low * (1 - t * t * .97) }; }
      const t = u < 7.55 ? part(u, 6.8, 7.55) : part(u, 7.55, 8.25), z = u < 7.55 ? 1 - t * t : 4 * t * (1 - t) * .42;
      return { x: mid.x, y: u < 7.55 ? mix(vh * .34, mid.y, t * t) : mid.y, r: low * (1 + z * 4),
        shade: [mid.x + z * vw * .06, mid.y + z * vh * .12 + low * .3, low * (1.3 + z), 1, .75 - z * .5] };
    }
    return null;                                            // gone through the court
  };

  const canvas = $('.ball'), shade = $('.shade');
  let ball = null, tried = false;
  let born = 0;
  let shown = scrollY, queued = false, before = 0;
  const frame = now => {
    queued = false;
    if (!moves || !home) return;
    const target = scrollY;
    const dt = Math.min(.05, (now - before) / 1000 || .016);
    before = now;
    shown = Math.abs(target - shown) > vh * 2.5 ? target : mix(shown, target, 1 - Math.exp(-dt * 7));   // glide after the finger
    if (Math.abs(target - shown) < .4) shown = target;
    drawScenes(shown);
    const b = ball && ballAt(shown);
    focusOn(shown < 8.2 * vh ? b : null);
    canvas.style.visibility = b ? '' : 'hidden';
    shade.style.opacity = b?.shade ? b.shade[4] : 0;
    const age = (now - born) / 1000, dropping = age < 1.5 && shown < vh;
    if (b) {
      let y = b.y;
      if (dropping) {                                      // first drop and two bounces
        const t = age / .5, h = t < 1 ? 1 - t * t : t < 2.1 ? (t - 1) * (2.1 - t) * .5 : t < 2.8 ? (t - 2.1) * (2.8 - t) * .4 : 0;
        y -= h * vh;
      }
      const q = b.squash || 0;
      canvas.style.transform = `translate(${b.x}px,${y + q * b.r * .16}px) scale(${b.r * 2.12 / 100 * (1 + q * .12)},${b.r * 2.12 / 100 * (1 - q * .16)})`;
      ball.draw(shown * .0052, -.16 - shown * .0011, .12 + shown * .0007, b.r * 2.12);
      if (b.shade) { const [x, sy, w, flat] = b.shade; shade.style.transform = `translate(${x}px,${sy}px) scale(${w / 50},${w / 50 * flat})`; }
    }
    if (shown !== target || dropping) ask();
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', ask, { passive: true });

  const refresh = () => {
    moves = !still.matches && innerHeight >= 480;
    root.classList.toggle('moves', moves);
    canvas.hidden = shade.hidden = sky.hidden = !home || !moves;
    if (!home) return;
    if (moves && !tried) {
      tried = true;
      try { ball = makeBall(canvas); } catch (e) { console.warn('The 3D ball could not start on this device.', e); }
      if (ball) ball.onready = ask;
      born = performance.now();
    }
    measure();
    if (moves) { drawScenes(scrollY); ask(); }
  };

  let width = 0;
  const resized = () => {
    if (innerWidth !== width || !moves) { width = innerWidth; drawCourts(); }   // phones resize when the address bar hides: keep the court
    refresh();
  };
  addEventListener('resize', resized);
  still.addEventListener('change', refresh);
  document.fonts?.ready.then(refresh);
  const sizes = new ResizeObserver(() => { if (home) measure(); });

  const gate = $('.gate');
  resized();

  return {
    mount(el) {
      sizes.disconnect();
      home = el;
      collect(el);
      drawCourts();
      sizes.observe(el);
      shown = scrollY;
      refresh();
    },
    unmount() { sizes.disconnect(); home = null; refresh(); },
    measure() { if (home) refresh(); },
    jump() { shown = scrollY; ask(); },
    busy: () => gate.classList.contains('run'),
    gate(turn) {
      if (still.matches) return turn();
      gate.classList.add('run');
      setTimeout(turn, 730);
      setTimeout(() => gate.classList.remove('run'), 1720);
    },
  };
})();
