/* One Point Slam, Second Chance Edition: the double elimination draw.
   Pure functions, no page code, so tests can run them in Node.

   doc = { names: ["Osman", ...], order: [3, 0, ...], log: [{ k: "M1.2", w: 3 }, ...] }
   order holds player numbers in their drawn places. log holds the points in the order
   they were played: k is the match, w the winner. Everything else is worked out here. */
const Slam = (() => {
  const MIN = 4, MAX = 32;
  /* rules.oneChance: single elimination. Nobody gets a second chance, and the winner of
     the Main Draw final is the champion. The saved results keep the same form. */
  const rules = { oneChance: false };

  /* Places in the first round, spread so that byes never meet each other. */
  function places(count) {
    let seed = [0, 1];
    while (seed.length < count) seed = seed.flatMap((i) => [i, seed.length * 2 - 1 - i]);
    return seed;
  }

  function shuffle(n, random = Math.random) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const flip = (a) => [...a].reverse();
  const swap = (a) => [...a.slice(a.length / 2), ...a.slice(0, a.length / 2)];
  const inner = (a) => swap(flip(a));
  const WAYS = [flip, swap, inner, (a) => a];

  /* Where the players who drop from the Main Draw enter Redemption, for each such round,
     by bracket size (WAYS above). Chosen by simulation so that two players who have
     already met are least likely to meet again before the Redemption final. */
  const PLAN = { 4: [], 8: [0], 16: [0, 3], 32: [0, 2, 1] };
  const placeDrops = (drops, size, step) => WAYS[PLAN[size][step] ?? 3](drops);

  /* A slot is null (nobody: a bye) or { id, src, lost }.
     id: the player, undefined while the match before it is still to be played.
     src and lost: that match, and whether its loser comes here. */
  function build(doc) {
    const wins = new Map(doc.log.map((e) => [e.k, e.w]));
    const losses = doc.names.map(() => 0);
    const all = [], main = [], lower = [], final = [];
    const count = { M: 0, R: 0, F: 0 };

    function play(draw, round, place, a, b, name) {
      if (!a || !b) return { win: a || b, lose: null };
      const pair = [a.id, b.id];
      const ready = pair.every((p) => p !== undefined);
      const key = `${draw}${round}.${place}`;
      const w = ready && pair.includes(wins.get(key)) ? wins.get(key) : undefined;
      const l = w === undefined ? undefined : pair[0] === w ? pair[1] : pair[0];
      if (l !== undefined) losses[l]++;
      const m = { key, draw, round, name, no: draw + ++count[draw], slots: [a, b], pair, ready, w, l };
      m.win = { id: w, src: m, lost: false };
      m.lose = { id: l, src: m, lost: true };
      all.push(m);
      return m;
    }
    function round(group, draw, slotsA, slotsB, name) {
      const n = group.made = (group.made || 0) + 1;
      const matches = slotsA.map((a, i) => play(draw, n, i, a, slotsB[i], name));
      const real = matches.filter((m) => m.key);
      if (real.length) group.push(real);
      return matches;
    }
    const evens = (a) => a.filter((_, i) => i % 2 === 0), odds = (a) => a.filter((_, i) => i % 2);

    let top = places(doc.order.length).map((p) =>
      p < doc.order.length ? { id: doc.order[p], src: null, lost: false } : null);
    const size = top.length;
    let low = [], step = 0;
    while (top.length > 1) {
      const name = { 2: "final", 4: "semi", 8: "quarter" }[top.length] || "round";
      const played = round(main, "M", evens(top), odds(top), name);
      top = played.map((m) => m.win);
      if (rules.oneChance) continue;
      const drops = played.map((m) => m.lose);
      if (!low.length) low = drops;
      else low = round(lower, "R", low, placeDrops(drops, size, step++), top.length === 1 ? "final" : "round").map((m) => m.win);
      if (low.length > 1) low = round(lower, "R", evens(low), odds(low), "round").map((m) => m.win);
    }

    /* Grand Final: one point is enough for the Main Draw winner. The Redemption
       winner has to win that point and the next one. */
    const last = main.at(-1)?.[0];
    const first = rules.oneChance ? last || { pair: [] } : play("F", 1, 0, top[0], low[0], "first");
    if (!rules.oneChance) final.push([first]);
    let champion = first.w;
    if (!rules.oneChance && first.w !== undefined && first.w === first.pair[1]) {
      const second = play("F", 2, 0, top[0], low[0], "second");
      final.push([second]);
      champion = second.w;
    }
    /* Playing order. Within a Main Draw round, first the matches whose loser already has
       an opponent waiting in Redemption, so that the second court is not left waiting. */
    const unlocks = (m) => m.draw === "M" && all.some((x) => x.slots.some((s, i) =>
      s.lost && s.src === m && x.slots[1 - i].id !== undefined));
    const open = champion !== undefined ? [] : all.filter((m) => m.ready && m.w === undefined)
      .map((m, i) => ({ m, i, late: m.draw === "M" ? m.round * 2 - unlocks(m) : 0 }))
      .sort((a, b) => a.late - b.late || a.i - b.i).map((x) => x.m);
    return {
      all, main, lower, final, losses, champion, open,
      runnerUp: champion === undefined ? undefined : first.pair.find((p) => p !== champion),
      third: lower.at(-1)?.[0].l,
      played: all.filter((m) => m.w !== undefined).length,
      semis: rules.oneChance ? (main.at(-2) || []).map((m) => m.l).filter((p) => p !== undefined) : [],
      least: rules.oneChance ? doc.names.length - 1 : doc.names.length * 2 - 2,
    };
  }

  /* Results that no longer belong to a match (after an undo or a change) are dropped. */
  function clean(doc) {
    let log = doc.log;
    for (;;) {
      const good = new Map(build({ ...doc, log }).all.filter((m) => m.w !== undefined).map((m) => [m.key, m.w]));
      const next = log.filter((e) => good.get(e.k) === e.w);
      if (next.length === log.length) return { ...doc, log };
      log = next;
    }
  }

  /* winner undefined takes the result away. Later matches that depended on it go too:
     a result only stands if the same two players are still in that match. */
  function record(doc, key, winner) {
    const g = build(doc);
    const m = g.all.find((x) => x.key === key);
    if (!m || !m.ready || (winner !== undefined && !m.pair.includes(winner))) return doc;
    if (m.w === winner) return doc;
    const gone = new Set([key]);
    if (m.w !== undefined) {
      for (const x of g.all) if (x.slots.some((s) => s.src && gone.has(s.src.key))) gone.add(x.key);
      if (key === "F1.0") gone.add("F2.0");
    }
    const log = doc.log.filter((e) => !gone.has(e.k));
    if (winner !== undefined) log.push({ k: key, w: winner });
    return clean({ ...doc, log });
  }

  /* Someone arrives after the draw: they take a bye, if no point played so far changes. */
  function addLate(doc, name) {
    const n = doc.order.length;
    if (!n || n >= MAX || places(n).length < n + 1) return null;
    const next = { names: [...doc.names, name], order: [...doc.order, doc.names.length], log: doc.log };
    const before = build(doc), after = build(next);
    const found = new Map(after.all.map((m) => [m.key, m]));
    const same = before.all.every((m) => {
      if (m.w === undefined) return true;
      const x = found.get(m.key);
      return x && x.w === m.w && x.l === m.l;
    });
    return same && before.champion === undefined ? next : null;
  }

  /* The matches on court now: one per draw, as the two draws are played side by side.
     A match stays on its court until it has a winner, whatever happens on the other one,
     so this follows the points in the order they were played. */
  let lastDoc, lastCourts;
  function courts(doc) {
    if (doc === lastDoc) return lastCourts;
    const on = {};
    let g;
    for (let i = 0; i <= doc.log.length; i++) {
      g = build({ ...doc, log: doc.log.slice(0, i) });
      for (const d of ["M", "R", "F"]) {
        if (!g.open.some((m) => m.key === on[d])) on[d] = g.open.find((m) => m.draw === d)?.key;
      }
    }
    lastDoc = doc;
    lastCourts = ["M", "R", "F"].map((d) => on[d]).filter(Boolean);
    return lastCourts;
  }

  /* Turns needed before the Grand Final when both courts play at the same time. */
  function turns(n) {
    let doc = { names: Array(n).fill(""), order: shuffle(n), log: [] };
    for (let t = 0; ; t++) {
      const { open } = build(doc);
      const now = ["M", "R", "F"].map((d) => open.find((m) => m.draw === d)).filter(Boolean);
      if (!now.length || now[0].draw === "F") return t;
      doc = { ...doc, log: [...doc.log, ...now.map((m) => ({ k: m.key, w: m.pair[0] }))] };
    }
  }

  return { MIN, MAX, PLAN, rules, courts, turns, build, shuffle, record, clean, addLate };
})();
if (typeof module !== "undefined") module.exports = Slam;
