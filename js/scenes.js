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
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect ${box} fill="#2F7AC4"/><path d="${d}" fill="none" stroke="#fff" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`;
  };
  const drawCourts = () => {
    const wide = innerWidth > innerHeight;
    root.classList.toggle('wide', wide);
    for (const el of $$('.half')) {
      el.innerHTML = half(wide) + '<i></i>';
      if (el.classList.contains('b')) $('svg', el).style.transform = wide ? 'scaleX(-1)' : 'scaleY(-1)';
    }
  };

  let at = {}, rows = [], vw, vh, moves = false, home = null;

  // ---------- Scenes. In the opening scene, u counts screens scrolled
  const sky = $('.sky');
  const touch = $('.touch');
  let play, serve, about, rally, floor, champs, join, after, court, lines, numbers, flows;
  const LINES = [[.8, 1.66], [1.7, 2.8]];                 // when each line of the story comes and goes
  const collect = home => {
    [play, serve, about, rally, floor, champs, join, after, court] = ['.play', '.serve', '.about', '.rally', '.floor', '.champs', '.join', '.join ~ .flow', '.play .court'].map(q => $(q, home));
    lines = $$('p', about).map(p => {
      p.innerHTML = p.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
      return { p, words: $$('.w', p) };
    });
    numbers = $$('.count', rally);
    flows = $$('.flow', home);
  };
  const HITS = [3.1, 3.9], LAST = 9.9;                    // the ball lands on the total, then on the three groups
  let stops = [];

  // ---------- On touch screens a swipe stops at the next scene, however hard the flick (see .stop in the CSS)
  const SCENE_STOPS = [0, 1.35, 2.3, 3.25, 4.2, 5.5, 6.75, 8.55, 9.75];
  const placeStops = () => {
    const box = $('.home'), top = box.getBoundingClientRect().top + scrollY, list = SCENE_STOPS.map(u => [u * vh]);
    for (const f of flows) {
      list.push([f.at.top, f.matches('.links') ? document.body.getBoundingClientRect().bottom + scrollY - f.at.top : f.at.end - f.at.top]);   // full height, so a long list still scrolls freely
    }
    ledges = list.map(([y, tall = 1]) => ({ y, end: tall > innerHeight * 1.1 ? y + tall - innerHeight : y }));   // a sliver of empty space isn't worth a scroll
    const marks = $$('.stop', box);
    if (marks.length !== list.length) {
      for (const m of marks) m.remove();
      marks.length = 0;
      for (const _ of list) marks.push(box.appendChild(Object.assign(document.createElement('i'), { className: 'stop' })));
    }
    list.forEach(([y, tall = 1], i) => { marks[i].style.top = Math.round(y - top) + 'px'; marks[i].style.height = Math.floor(tall) + 'px'; });
  };

  // ---------- With a mouse wheel or a trackpad, one turn or flick also moves one scene, at a steady pace.
  // Inside a list taller than the screen it scrolls freely, and stops at the end of the list
  let ledges = [], ride = null, again = 0, lastWheel = 0, level = 0, sum = 0, used = false, lastBy = 0, growing = 0;
  const touchy = matchMedia('(pointer: coarse)');          // the CSS stops do this on touch screens
  const farthest = () => root.scrollHeight - innerHeight;
  const moveTo = to => { scrollTo({ top: to, behavior: 'instant' }); return scrollY; };
  const step = way => {
    const y = scrollY, next = way > 0 ? ledges.find(l => l.y > y + 3)?.y : ledges.findLast(l => l.end < y - 3)?.end;
    const to = Math.min(farthest(), Math.max(0, next ?? (way > 0 ? farthest() : 0)));
    if (Math.abs(to - y) < 2) return;
    const far = Math.abs(to - y) / vh;
    start({ way, from: y, to, t: 0, time: Math.min(1.7, .75 + .5 * far) });
  };
  const start = r => {
    const idle = !ride;
    ride = { ...r, at: scrollY, now: performance.now() };
    again = 0;
    if (idle) requestAnimationFrame(travel);
  };
  const travel = now => {
    const r = ride;
    if (!r || !home || !moves || Math.abs(scrollY - r.at) > 3) { ride = null; return; }   // the scrollbar, a key or a link took over
    const dt = Math.min(.05, Math.max(0, now - r.now) / 1000);
    r.now = now;
    if (r.free) {
      r.pos = mix(r.pos, r.to, 1 - Math.exp(-dt * 12));
      if (Math.abs(r.to - r.pos) < .6) r.pos = r.to;
      r.at = moveTo(r.pos);
      if (r.pos === r.to) ride = null;
    } else {
      r.t = Math.min(1, r.t + dt / r.time);
      r.at = moveTo(mix(r.from, r.to, ease(r.t)));
      if (r.t === 1) { ride = null; if (again) step(again); }
    }
    if (ride) requestAnimationFrame(travel);
  };
  addEventListener('wheel', e => {
    if (!home || !moves || touchy.matches || e.ctrlKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const menu = $('dialog[open]');
    if (menu && menu.scrollHeight > menu.clientHeight) return;
    e.preventDefault();
    if (menu) return;
    const by = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1), way = Math.sign(by), size = Math.abs(by);
    // A trackpad keeps sending ever smaller moves after a flick. A pause, or moves that grow again, is a new flick
    const notch = size >= 50 && by === lastBy && (e.deltaMode === 1 || Math.abs(e.wheelDeltaY) % 120 === 0);
    growing = size > 12 && size > Math.abs(level) * 1.5 ? growing + 1 : 0;
    if (e.timeStamp - lastWheel > 160 || way !== Math.sign(level) || growing > 3) {
      sum = growing = 0;
      used = false;
      level = by;
    } else level = mix(level, by, growing ? .08 : .3);
    lastWheel = e.timeStamp;
    lastBy = by;
    sum += size;
    if (sum < 8) return;                                   // fingers resting on the trackpad
    if (ride && !ride.free) {
      if (used) return;
      used = true;
      if (way !== ride.way) step(way);
      else if (ride.t > .5) again = way;
      return;
    }
    const y = ride ? ride.to : scrollY, list = ledges.findLast(l => l.y <= y + 3);
    const edge = list && Math.min(farthest(), way > 0 ? list.end : list.y);
    if (list && list.end > list.y && y < list.end + 3 && (edge - y) * way > 2) {
      const to = way > 0 ? Math.min(edge, y + by) : Math.max(edge, y + by);
      used = true;
      if (ride) ride.to = to; else start({ free: true, pos: scrollY, to });
    } else if (!ride && (!used || notch)) {
      used = true;
      step(way);
    }
  }, { passive: false });

  const DEEP = '#061429';
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const measure = () => {
    vw = root.clientWidth; vh = moves ? $('.pin', play).offsetHeight : innerHeight;   // the pin keeps its height when the address bar hides
    const box = el => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, len: r.height - vh, end: r.bottom + scrollY }; };
    at = { play: box(play) };
    rows = $$('.row', home).filter(r => r.offsetParent).map(el => ({ el, top: el.getBoundingClientRect().top + scrollY }));
    for (const f of flows) f.at = box(f);
    // sky colours: [scroll position, top, bottom]
    const list = [[0, '#0A1F3D', '#1D5596'], [vh, '#0A1F3D', '#17447A'], [2.5 * vh, '#0A1F3D', '#17447A'], [3.9 * vh, '#071730', '#123A6B'], [5 * vh, '#071730', '#123A6B'], [7.2 * vh, DEEP, DEEP], [LAST * vh, DEEP, DEEP]];
    let before = [DEEP, DEEP];
    for (const f of flows) {
      const now = f.dataset.sky.split(' ');
      if (now.join() !== before.join()) {
        list.push([f.at.top - vh * .92, ...before]);
        list.push([f.at.top - vh * .3, ...now]);
      }
      before = now;
    }
    set(root, '--under', Math.round(opening().y + opening().r + Math.max(26, vh * .05)) + 'px');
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
  const LENS = 1300, CLIMB = [4.15, 6.25];
  const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
  const tiltAt = u => 90 * (1 - smooth(part(u, ...CLIMB)));
  const lineAt = u => u < 1 ? mix(1.06, .27, ease(u)) : u < CLIMB[0] ? mix(.27, .5, ease(part(u, 2.5, 3.05))) : Math.max(-.05, .5 - LENS / vh / Math.tan(Math.max(.01, tiltAt(u)) * Math.PI / 180));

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
      see(floor, u < 7.4);
      numbers.forEach((n, i) => n.classList.toggle('on', u >= HITS[i] && (i === numbers.length - 1 || u < HITS[i + 1])));
      set(rally, '--out', ease(part(u, 4.2, 4.7))); see(rally, u < 4.7);
      const open = part(u, 7.45, 9.15), tilt = tiltAt(u);
      set(court, '--drawn', ease(part(u, 4.4, 5.15)));
      set(court, '--tilt', tilt);
      set(court, '--drop', vh * .4 * tilt / 90);
      set(court, '--open', smooth(open));
      see(court, u > 4.4 && open < 1);
      champs.classList.toggle('in', open > 0);
      set(champs, '--near', smooth(part(u, 7.5, 9.4)));
      set(champs, '--out', part(u, LAST + .15, LAST + .6));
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
  const opening = () => { const r = Math.min(vw * .33, vh * .23); return { x: vw / 2, y: Math.max(vh * .37, r + 84), r }; };
  const REST = [0, -.16, .12];                             // the crest faces the visitor
  const ballAt = s => {
    const u = s / vh;
    const start = opening(), big = start.r;
    const r = ballSize(), floorY = lineAt(u) * vh - r;
    const xs = [.84, .2];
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
    if (u < HITS[1]) {
      const i = HITS.findIndex(hit => u < hit) - 1, t = part(u, HITS[i], HITS[i + 1]), up = 4 * t * (1 - t);
      return ground(mix(xs[i], xs[i + 1], t), floorY - up * vh * .3, clamp(1 - up * 10));
    }
    // Last bounce goes high while the camera climbs over the court, then it comes down on the net
    const low = Math.min(vw, vh) * .045, rise = part(u, HITS[1], 6), mid = { x: vw / 2, y: vh / 2 };
    if (u < 6) {
      const t = ease(rise), out = 1 - (1 - rise) * (1 - rise);
      const b = { x: mix(xs[1] * vw, mid.x, t), y: mix(vh * .5 - r, vh * .34, out), r: mix(r, low * 5, t), squash: clamp(1 - rise * 9) };
      b.shade = [b.x, mix(vh * .5 + 4, vh * .66, t), r * 1.4, mix(.18, 1, t), .5 * (1 - Math.min(1, rise * 5)) + .25 * part(rise, .6, 1)];
      return b;
    }
    if (u < 8.1) {
      if (u >= 7.45) { const t = part(u, 7.45, 8.1); return { ...mid, r: low * (1 - t * t * .97) }; }
      const t = u < 6.75 ? part(u, 6, 6.75) : part(u, 6.75, 7.45), z = u < 6.75 ? 1 - t * t : 4 * t * (1 - t) * .42;
      return { x: mid.x, y: u < 6.75 ? mix(vh * .34, mid.y, t * t) : mid.y, r: low * (1 + z * 4),
        shade: [mid.x + z * vw * .06, mid.y + z * vh * .12 + low * .3, low * (1.3 + z), 1, .75 - z * .5] };
    }
    // Gone through the court. It drops back in for the invitation at the end, and leaves with it
    const past = s - join.at.top;
    if (past < -vh * .5 || past > vh * .8) return null;
    const t = part(past, -vh * .5, 0), h = t < .6 ? 1 - (t / .6) ** 2 : 4 * (t - .6) * (1 - t) / .16 * .14;
    return { ...start, y: start.y - h * (start.y + big * 1.2) - Math.max(0, past), turn: [Math.min(0, past) * .004, REST[1], REST[2]] };
  };

  // ---------- Playing with the ball: drag sideways (or any way with a mouse) to spin it, tap to bounce it.
  // Up and down swipes stay with the page: see touch-action on .touch
  const hand = { q: [1, 0, 0, 0], spin: [0, 0], up: 0, rise: 0, squash: 0, held: null, idle: 0 };
  const turnBy = (q, ax, ay) => {                          // turn q by a small screen rotation
    const a = Math.hypot(ax, ay);
    if (a < 1e-6) return q;
    const s = Math.sin(a / 2) / a, [w1, x1, y1] = [Math.cos(a / 2), ax * s, ay * s], [w, x, y, z] = q;
    return [w1 * w - x1 * x - y1 * y, w1 * x + x1 * w + y1 * z, w1 * y - x1 * z + y1 * w, w1 * z + x1 * y - y1 * x];
  };
  const moveHand = (dt, b) => {                            // returns true while something still moves
    if (!b) { Object.assign(hand, { q: [1, 0, 0, 0], spin: [0, 0], up: 0, rise: 0, squash: 0, held: null }); return false; }
    const speed = Math.hypot(...hand.spin);
    if (!hand.held) {
      hand.q = turnBy(hand.q, hand.spin[0] * dt, hand.spin[1] * dt);
      hand.spin = hand.spin.map(v => v * Math.exp(-dt * 1.5));
      if (speed < .7) {                                    // then the crest comes back round to the front
        const near = hand.q[0] < 0 ? -1 : 1, k = 1 - Math.exp(-dt * 2.6), q = hand.q.map((v, i) => v + ((i ? 0 : near) - v) * k), len = Math.hypot(...q);
        hand.q = q.map(v => v / len);
      }
    }
    if (hand.up > 0 || hand.rise > 0) {
      hand.rise -= vh * 3.4 * dt;
      hand.up += hand.rise * dt;
      if (hand.up <= 0) {
        hand.up = 0;
        hand.squash = Math.min(1, -hand.rise / vh * 1.1);
        hand.rise = hand.rise < -vh * .22 ? -hand.rise * .55 : 0;
      }
    }
    hand.squash = hand.squash < .02 ? 0 : hand.squash * Math.exp(-dt * 11);
    return !!hand.held || speed > .05 || hand.up > 0 || hand.rise > 0 || hand.squash > 0 || 1 - Math.abs(hand.q[0]) > 1e-5;
  };
  let dragged = false;
  touch.addEventListener('pointerdown', e => {
    if (e.button) return;
    hand.held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0 };
    hand.spin = [0, 0];
    dragged = false;
    touch.setPointerCapture(e.pointerId);
  });
  touch.addEventListener('pointermove', e => {
    const h = hand.held;
    if (!h || h.id !== e.pointerId) return;
    const r = parseFloat(touch.style.width) / 2, ax = (e.clientY - h.y) / r, ay = (e.clientX - h.x) / r, dt = Math.max(.004, (e.timeStamp - h.t) / 1000);
    h.far += Math.hypot(e.clientX - h.x, e.clientY - h.y);
    if (h.far > 8) dragged = true;
    hand.q = turnBy(hand.q, ax, ay);
    hand.spin = [ax, ay].map((v, i) => Math.max(-16, Math.min(16, mix(hand.spin[i], v / dt, .4))));
    Object.assign(h, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    ask();
  });
  const letGo = e => {
    if (!hand.held) return;
    if (e.timeStamp - hand.held.t > 90) hand.spin = [0, 0];   // held still before letting go
    hand.held = null;
    ask();
  };
  touch.addEventListener('pointerup', letGo);
  touch.addEventListener('pointercancel', letGo);
  touch.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    hand.rise = vh * .95;
    hand.up = Math.max(hand.up, .01);
    hand.spin = [-3.2, 1.2];
    ask();
  });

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
    focusOn(shown < 7.4 * vh ? b : null);
    canvas.style.visibility = b ? '' : 'hidden';
    shade.style.opacity = b?.shade ? b.shade[4] : 0;
    const age = (now - born) / 1000, dropping = age < 1.5 && shown < vh;
    const playing = moveHand(dt, b);
    if (b) {
      let y = b.y - hand.up;
      if (dropping) {                                      // first drop and two bounces
        const t = age / .5, h = t < 1 ? 1 - t * t : t < 2.1 ? (t - 1) * (2.1 - t) * .5 : t < 2.8 ? (t - 2.1) * (2.8 - t) * .4 : 0;
        y -= h * vh;
      }
      const q = Math.max(b.squash || 0, hand.squash);
      canvas.style.transform = `translate(${b.x}px,${y + q * b.r * .16}px) scale(${b.r * 2.12 / 100 * (1 + q * .12)},${b.r * 2.12 / 100 * (1 - q * .16)})`;
      ball.draw(...(b.turn || [shown * .0052, REST[1] - shown * .0011, REST[2] + shown * .0007]), b.r * 2.12, hand.q);
      const hit = Math.max(b.r, 26);
      touch.style.transform = `translate(${b.x - hit}px,${y - hit}px)`;
      touch.style.width = touch.style.height = hit * 2 + 'px';
      if (b.shade) { const [x, sy, w, flat] = b.shade; shade.style.transform = `translate(${x}px,${sy}px) scale(${w / 50},${w / 50 * flat})`; }
    }
    touch.hidden = !b;
    if (shown !== target || dropping || playing) ask();
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', ask, { passive: true });

  // Once text can slide under the Menu button, a solid bar goes behind it. The ball's own screen doesn't need one
  const top = $('.top');
  const bar = () => {
    const y = el => el.getBoundingClientRect().top, head = top.offsetHeight;
    const clear = home && moves && y(join) < innerHeight * .12 && y(after) > head;
    top.classList.toggle('bar', !clear && (home && moves ? y(flows[0]) < head : scrollY > 20));
  };
  addEventListener('scroll', bar, { passive: true });

  const refresh = () => {
    moves = !still.matches && innerHeight >= 480;
    root.classList.toggle('moves', moves);
    canvas.hidden = shade.hidden = sky.hidden = !home || !moves;
    if (canvas.hidden || !ball) touch.hidden = true;
    if (!home) return bar();
    if (moves && !tried) {
      tried = true;
      try { ball = makeBall(canvas); } catch (e) { console.warn('The 3D ball could not start on this device.', e); }
      if (ball) ball.onready = ask;
      born = performance.now();
    }
    measure();
    if (moves) { drawScenes(scrollY); ask(); }
    bar();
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
    unmount() { sizes.disconnect(); home = ride = null; refresh(); },
    measure() { if (home) refresh(); },
    jump() { ride = null; shown = scrollY; ask(); bar(); },
    busy: () => gate.classList.contains('run'),
    gate(turn) {
      if (still.matches) return turn();
      gate.classList.add('run');
      setTimeout(turn, 730);
      setTimeout(() => gate.classList.remove('run'), 1720);
    },
  };
})();
