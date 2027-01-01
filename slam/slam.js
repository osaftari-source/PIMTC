/* One Point Slam page. engine.js knows the rules; this file draws the page, saves on
   the device, and sends the results to guests' phones when the live service is set. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const one = Slam.rules.oneChance = typeof SLAM_ONE_CHANCE !== "undefined" && SLAM_ONE_CHANCE;
  const KEY = "pimtc_slam_2027";
  const EMPTY = { names: [], order: [], log: [] };
  const POINT_MINUTES = 2;               // one point, with walking on and off
  const FINAL_AT = 21 * 60, PLANNED = 20 * 60 + 15; // Grand Final and first match on the running order

  /* --------- What is kept on this device --------- */
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  let doc = tidy(saved.doc) || EMPTY;
  let base = saved.base || 0;            // the last live version this device has seen
  let dirty = Boolean(saved.dirty);      // changes the live service does not have yet
  let staff = Boolean(saved.staff);
  let code = saved.code || "";
  let lang = saved.lang === "en" ? "en" : "id";
  let canSave = true;
  let big = location.hash === "#layar";
  let turn = 0;                          // which draw the big screen shows
  let deal = false;                      // play the draw animation once
  const L = (id, en) => (lang === "en" ? en : id);

  function keep() {
    try { localStorage.setItem(KEY, JSON.stringify({ doc, base, dirty, staff, code, lang })); canSave = true; } catch { canSave = false; }
  }

  /* Accept only a well-formed draw, whether from this device or from the live service. */
  function tidy(d) {
    if (!d || !Array.isArray(d.names) || !Array.isArray(d.order) || !Array.isArray(d.log)) return null;
    const names = d.names.slice(0, Slam.MAX).map((n) => String(n).slice(0, 40));
    const order = d.order.filter((i) => Number.isInteger(i) && i >= 0 && i < names.length);
    if (order.length && (order.length !== names.length || new Set(order).size !== names.length || names.length < Slam.MIN)) return null;
    const log = d.log.filter((e) => e && typeof e.k === "string" && Number.isInteger(e.w)).map((e) => ({ k: e.k, w: e.w }));
    return order.length ? Slam.clean({ names, order, log }) : { names, order, log: [] };
  }

  function change(next) {
    if (next === doc) return;
    doc = next; dirty = true; edits++;
    keep(); draw(); sync();
  }

  /* --------- Live results --------- */
  const url = typeof SLAM_LIVE_URL === "string" ? SLAM_LIVE_URL : "";
  let edits = 0, busy = false, again = false, timer = 0, seen = 0, trouble = "", asking = false;

  async function call(body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 9000);
    try {
      const res = await fetch(body ? url : `${url}?v=32&n=${Date.now()}`, body
        ? { method: "POST", body: JSON.stringify(body), signal: stop.signal }
        : { cache: "no-store", signal: stop.signal });
      const data = await res.json();
      if (!res.ok && ![403, 409].includes(res.status)) throw new Error(`live ${res.status}`);
      return { status: res.status, ...data };
    } finally { clearTimeout(t); }
  }

  function adopt(r) {
    const next = r.doc ? tidy(r.doc) : EMPTY;
    if (!next) return;
    const dealt = !doc.order.length && next.order.length && !next.log.length;
    doc = next; base = r.rev; dirty = false; deal = Boolean(dealt);
    $("toast").hidden = true;            // its Undo belongs to results that were just replaced
    keep(); draw();
  }

  async function sync() {
    if (!url) return;
    if (busy) { again = true; return; }
    busy = true; clearTimeout(timer);
    try {
      if (staff && dirty && code && !asking) {
        const at = edits, r = await call({ v: 32, code, base, doc });
        if (r.status === 403) trouble = "code";
        else if (r.status === 409) { trouble = "two"; clash(r); }
        else { trouble = ""; seen = Date.now(); base = r.rev; dirty = edits !== at; again ||= dirty; keep(); }
      } else if (!asking) {
        const r = await call();
        trouble = ""; seen = Date.now();
        if (r.rev !== base && !(staff && dirty)) adopt(r);
      }
    } catch { trouble = "offline"; }
    busy = false;
    status();
    if (again) { again = false; sync(); return; }
    const g = doc.order.length ? Slam.build(doc) : null;
    const wait = g && g.champion === undefined ? 5000 : 15000;
    timer = setTimeout(() => (document.hidden ? (timer = 0) : sync()), wait);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { sync(); stayAwake(); } });
  addEventListener("online", () => sync());

  /* Two organiser devices changed the results at the same moment. */
  function clash(r) {
    asking = true;
    ask(L("Ada perubahan dari perangkat lain", "Another device changed the results"),
      L("Panitia lain sudah menyimpan hasil yang berbeda. Mana yang dipakai?", "Another organiser has saved different results. Which ones should be used?"), [
        [L("Pakai hasil dari perangkat lain", "Use the other device's"), () => { asking = false; trouble = ""; adopt(r); }],
        [L("Pakai hasil di perangkat ini", "Use the ones on this device"), () => { asking = false; base = r.rev; keep(); sync(); }]
      ], null, () => { asking = false; });
  }

  function status() {
    const el = $("status");
    const clock = seen ? new Date(seen).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "";
    let text = "", look = "";
    if (!canSave && staff) { text = L("Hasil tidak bisa disimpan di browser ini. Jangan tutup halaman ini.", "This browser can't save the results. Keep this page open."); look = "bad"; }
    else if (!url) text = staff ? L("Tersimpan di perangkat ini", "Saved on this device") : "";
    else if (trouble === "code") { text = L("Kode panitia salah, jadi tamu belum melihat hasil ini. Tekan Panitia untuk mengisi ulang.", "The organiser code is wrong, so guests can't see these results yet. Press Organiser to enter it again."); look = "bad"; }
    else if (trouble === "offline") text = staff
      ? L("Tidak ada internet. Hasil aman di perangkat ini dan akan dikirim nanti.", "No internet. Results are safe on this device and will be sent later.")
      : (clock ? L(`Tidak ada internet. Hasil terakhir pukul ${clock}.`, `No internet. Last results at ${clock}.`) : L("Tidak ada internet. Mencoba lagi.", "No internet. Trying again."));
    else if (staff && !code) { text = L("Tamu belum melihat hasil ini. Tekan Panitia untuk mengisi kode.", "Guests can't see these results yet. Press Organiser to enter the code."); look = "bad"; }
    else if (seen && staff && dirty) { text = L("Mengirim ke tamu", "Sending to guests"); look = "live"; }
    else if (seen && doc.order.length) { text = L("Hasil langsung", "Live results"); look = "live"; }
    else if (seen && staff) { text = L("Tamu melihat daftar pemain ini", "Guests see this player list"); look = "live"; }
    el.textContent = text; el.className = `status ${look}`; el.hidden = !text;
  }

  /* --------- Small pieces --------- */
  const name = (p) => esc(doc.names[p]);
  const onCourt = (g) => Slam.courts(doc).map((key) => g.all.find((m) => m.key === key));
  const COURT = { M: "Lapangan 1", R: "Lapangan 2", F: "Lapangan 1" };
  const DRAW = { M: "Main Draw", R: "Redemption Draw", F: "Grand Final" };
  function roundName(m, i) {
    if (m.draw === "F") return m.name === "first" ? L("Poin pertama", "First point") : L("Poin penentu", "Deciding point");
    if (m.name === "final") return "Final";
    if (m.name === "semi") return "Semifinal";
    if (m.name === "quarter") return L("Perempat final", "Quarterfinals");
    return L(`Babak ${i + 1}`, `Round ${i + 1}`);
  }
  const roundOf = (g, m) => roundName(m, (m.draw === "M" ? g.main : g.lower).findIndex((r) => r.includes(m)));
  const lives = (lost) => one ? "" : `<span class="lives" role="img" aria-label="${L(`${2 - lost} kesempatan`, `${2 - lost} lives`)}">${[0, 1].map((i) => `<i${i < 2 - lost ? "" : ' class="gone"'}></i>`).join("")}</span>`;

  let toastTimer = 0;
  function toast(text, undo) {
    const el = $("toast");
    el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">${L("Batalkan", "Undo")}</button>` : ""}`;
    el.hidden = false;
    if (undo) el.querySelector("button").onclick = () => { el.hidden = true; undo(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 8000 : 4500);
  }

  /* field: { type, value, label }. Each choice is [label, run]; run gets the field's text
     and may return a message to keep the dialog open. */
  function ask(title, text, choices, field, closed) {
    const d = $("ask");
    if (d.open) d.close();
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p>
      ${field ? (field.area ? `<textarea id="askField" rows="12" readonly aria-label="${esc(field.label)}"></textarea>` : `<input id="askField" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(field.label)}">`) : ""}
      <p class="note bad" id="askNote" hidden></p>
      <div class="row">${choices.map(([label], i) => `<button type="${i ? "button" : "submit"}" class="${i ? "line" : "main"}" data-i="${i}">${esc(label)}</button>`).join("")}
      <button type="button" class="text" data-i="x">${L("Tutup", "Close")}</button></div></form>`;
    if (field) $("askField").value = field.value || "";
    let done = false;
    const pick = async (i) => {
      if (i === "x") { d.close(); return; }
      const note = await choices[i][1](field ? $("askField").value.trim() : undefined);
      if (note) { $("askNote").textContent = note; $("askNote").hidden = false; return; }
      done = true; d.close();
    };
    d.querySelector("form").onsubmit = (e) => { e.preventDefault(); if (choices.length) pick(0); };
    d.querySelectorAll("button[type=button]").forEach((b) => { b.onclick = () => pick(b.dataset.i); });
    d.onclose = () => { if (!done) closed?.(); };
    d.showModal();
  }

  /* --------- Scoring --------- */
  function score(key, winner) {
    const before = doc, g = Slam.build(doc), m = g.all.find((x) => x.key === key);
    if (!m?.ready) return;
    if (m.w === undefined) {
      const loser = m.pair.find((p) => p !== winner);
      const next = Slam.record(doc, key, winner), after = Slam.build(next);
      change(next);
      const w = doc.names[winner], l = doc.names[loser];
      const text = after.champion !== undefined ? L(`${w} juara!`, `${w} is the champion!`)
        : m.draw === "F" ? L(`${w} menang. Satu poin lagi menentukan juara.`, `${w} wins. One more point decides the title.`)
        : one || after.losses[loser] === 2 ? L(`${w} menang. ${l} gugur.`, `${w} wins. ${l} is out.`)
        : after.final[0][0].pair.includes(loser) ? L(`${w} menang. ${l} ke Grand Final.`, `${w} wins. ${l} goes to the Grand Final.`)
        : L(`${w} menang. ${l} ke Redemption Draw.`, `${w} wins. ${l} goes to the Redemption Draw.`);
      toast(text, () => change(before));
      return;
    }
    const other = m.pair.find((p) => p !== m.w);
    const lost = (next) => doc.log.filter((e) => e.k !== key && !next.log.some((x) => x.k === e.k)).length;
    const swapped = Slam.record(doc, key, other), removed = Slam.record(doc, key, undefined);
    const n = Math.max(lost(swapped), lost(removed));
    ask(L(`Ubah hasil ${m.no}?`, `Change the result of ${m.no}?`),
      `${L(`Sekarang ${doc.names[m.w]} menang atas ${doc.names[other]}.`, `Now ${doc.names[m.w]} beat ${doc.names[other]}.`)} ${n ? L(`${n} hasil sesudahnya yang bergantung pada poin ini ikut terhapus.`, `${n} later result${n > 1 ? "s" : ""} that depended on it will be cleared.`) : ""}`, [
        [L(`${doc.names[other]} yang menang`, `${doc.names[other]} won`), () => { change(swapped); toast(L("Hasil diubah.", "Result changed."), () => change(before)); }],
        [L("Hapus hasil ini", "Clear this result"), () => { change(removed); toast(L("Hasil dihapus.", "Result cleared."), () => change(before)); }]
      ]);
  }

  /* --------- Drawing the page --------- */
  function draw() {
    const g = doc.order.length ? Slam.build(doc) : null;
    document.documentElement.lang = lang;
    document.body.classList.toggle("playing", Boolean(g));
    document.body.classList.toggle("big", big);
    document.body.classList.toggle("done", g?.champion !== undefined);
    const art = g ? "gold.webp" : "one.webp";
    if ($("art").getAttribute("src") !== art) $("art").src = art;
    texts(g);
    $("setup").hidden = !staff || Boolean(g);
    if (!$("setup").hidden) roster();
    $("wait").hidden = Boolean(g) || (staff && !big);
    if (!$("wait").hidden) waiting();
    for (const id of ["board", "feed", "draws", "people"]) $(id).hidden = !g;
    $("tools").hidden = !g || !staff;
    if (g) { board(g); feed(g); trees(g); people(g); if (staff) tools(g); }
    status();
  }

  function texts(g) {
    $("exit").textContent = L("Tutup layar besar", "Close big screen");
    $("back").textContent = "PIM Tennis Club";
    $("lang").textContent = lang === "id" ? "English" : "Indonesia";
    $("staff").textContent = staff ? L("Selesai", "Done") : L("Panitia", "Organiser");
    $("staff").hidden = false;
    $("tag").textContent = one ? L("Satu poin. Satu kesempatan.", "One point. One chance.") : L("Kalah sekali? Masih bisa juara.", "Lost once? You can still win it.");
    $("when").innerHTML = L("Jumat, 1 Januari 2027, 20.00 WIB<br>PIM Tennis Arena", "Friday, 1 January 2027, 20:00 WIB<br>PIM Tennis Arena");
    $("info").innerHTML = `<div><h2>${L("Aturan main", "How it works")}</h2>${(one ? [
      L("Setiap pertandingan hanya satu poin.", "Every match is a single point."),
      L("Karena keterbatasan waktu, Redemption Draw tidak dimainkan. Semua pemain mendapat satu kesempatan: sekali kalah, gugur.", "There was no time for the Redemption Draw, so everyone had one chance: lose once and you are out."),
      L("Pemenang final Main Draw adalah juara One Point Slam.", "The winner of the Main Draw final is the One Point Slam champion.")
    ] : [
      L("Setiap pertandingan hanya satu poin. Semua pemain mulai di Main Draw, di Lapangan 1.", "Every match is a single point. Everyone starts in the Main Draw, on Lapangan 1."),
      L("Kalah sekali, pemain pindah ke Redemption Draw, di Lapangan 2. Kalah dua kali, pemain gugur.", "Lose once and you move to the Redemption Draw, on Lapangan 2. Lose twice and you are out."),
      L("Pemenang kedua draw bertemu di Grand Final, di Lapangan 1. Pemenang Main Draw cukup menang satu poin. Pemenang Redemption Draw harus menang dua poin berturut-turut.", "The winners of the two draws meet in the Grand Final, on Lapangan 1. The Main Draw winner needs one point. The Redemption Draw winner needs two in a row.")
    ]).map((t) => `<p>${t}</p>`).join("")}</div>
    <div><h2>${L("Rundown acara", "Running order")}</h2><ol>${[
      ["19.00", "Registrasi & persiapan BBQ", "Registration and BBQ set-up"],
      ["19.30", "Kumpul, pemanasan & mulai bakar-bakar", "Gather, warm up and light the grill"],
      ["20.00", "One Point Slam dimulai: undian & aturan main", "One Point Slam starts: the draw and the rules"],
      ...(one ? [["20.15", "Main Draw", "Main Draw"], ["21.00", "Final", "Final"]] : [["20.15", "Main Draw (Lapangan 1) dan Redemption Draw (Lapangan 2)", "Main Draw (Lapangan 1) and Redemption Draw (Lapangan 2)"],
      ["21.00", "Grand Final (Lapangan 1)", "Grand Final (Lapangan 1)"]])
    ].map(([t, i, e]) => `<li><b>${t}</b><span>${esc(L(i, e))}</span></li>`).join("")}</ol><p>${L("BBQ mulai 20.00: makan bareng sambil nonton pertandingan.", "BBQ from 20:00: eat together while you watch the matches.")}</p></div>`;
    if (g) return;
    $("setupTitle").textContent = L("Daftar pemain", "Players");
    $("setupHelp").textContent = L("Tulis satu nama per baris, atau tempel daftar dari WhatsApp. Nomor di depan nama dihapus otomatis.", "Write one name per line, or paste a list from WhatsApp. Numbers in front of names are removed.");
    $("namesLabel").textContent = L("Nama pemain", "Player names");
    $("addBtn").textContent = L("Tambah pemain", "Add players");
    $("sampleBtn").textContent = L("Coba dengan 16 nama contoh", "Try with 16 sample names");
    $("sampleBtn").hidden = doc.names.length > 0;
  }

  /* What guests and the big screen see until there is a draw. */
  function waiting() {
    const n = doc.names.length;
    $("wait").innerHTML = `<div class="soon"><div><h2>${L("Hasil langsung mulai setelah undian", "Live results start after the draw")}</h2>
      <p>${L("Undian mulai pukul 20.00 WIB. Setelah itu, bagan dan hasil setiap poin muncul otomatis di halaman ini.", "The draw starts at 20:00 WIB. After that, the bracket and every result appear on this page by themselves.")}</p></div></div>
      ${n ? `<div class="wrap people"><h2>${L(`${n} pemain sudah terdaftar`, `${n} ${n === 1 ? "player" : "players"} registered`)}</h2>
      <p>${L("Daftar ini bertambah selama registrasi.", "This list grows during registration.")}</p>
      <ul>${doc.names.map((v) => `<li><span>${esc(v)}</span></li>`).join("")}</ul></div>` : ""}`;
  }

  function roster() {
    const n = doc.names.length;
    $("roster").innerHTML = `<h2>${n} ${L("pemain", n === 1 ? "player" : "players")}</h2>${n ? `<button type="button" class="text" data-do="clear">${L("Hapus semua", "Remove all")}</button>` : ""}` + (n
      ? `<ol>${doc.names.map((v, i) => `<li><span>${i + 1}</span><input value="${esc(v)}" maxlength="40" data-rename="${i}" aria-label="${L("Nama pemain", "Player")} ${i + 1}"><button type="button" data-drop="${i}" aria-label="${L("Hapus", "Remove")} ${esc(v)}">×</button></li>`).join("")}</ol>`
      : `<p class="none">${L("Belum ada pemain.", "No players yet.")}</p>`);
    $("drawBtn").textContent = L("Undi sekarang", "Make the draw");
    $("drawBtn").disabled = n < Slam.MIN;
    if (n < Slam.MIN) { $("drawNote").textContent = L(`Perlu ${Slam.MIN} sampai ${Slam.MAX} pemain.`, `You need ${Slam.MIN} to ${Slam.MAX} players.`); return; }
    const latest = Math.floor((FINAL_AT - Slam.turns(n) * POINT_MINUTES) / 5) * 5;
    const at = (dot) => `${Math.floor(latest / 60)}${dot}${String(latest % 60).padStart(2, "0")}`;
    $("drawNote").innerHTML = `<b>${L(`Pertandingan pertama paling lambat pukul ${at(".")}`, `Start the first match by ${at(":")}`)}</b> ${L("supaya Grand Final bisa mulai pukul 21.00.", "so the Grand Final can start at 21:00.")}${latest < PLANNED ? ` ${L("Ini lebih awal dari rundown (20.15).", "That is earlier than the running order (20:15).")}` : ""}
      ${L(`Perkiraan untuk ${n} pemain di dua lapangan, ${POINT_MINUTES} menit per poin.`, `Estimate for ${n} players on two courts, ${POINT_MINUTES} minutes per point.`)}`;
  }

  function board(g) {
    const el = $("board");
    el.className = `board${g.champion !== undefined ? " won" : ""}`;
    if (g.champion !== undefined) {
      el.innerHTML = `<img src="gold.webp" alt="" width="570" height="645"><div><p>${L("Juara One Point Slam", "One Point Slam champion")}</p><h2>${name(g.champion)}</h2>
        <dl><div><dt>${L("Juara 2", "Runner-up")}</dt><dd>${name(g.runnerUp)}</dd></div><div><dt>${one ? L("Semifinalis", "Semifinalists") : L("Juara 3", "Third")}</dt><dd>${one ? g.semis.map(name).join(", ") : name(g.third)}</dd></div></dl></div>`;
      return;
    }
    const now = onCourt(g), final = now[0].draw === "F";
    const long = Math.max(...now.flatMap((m) => m.pair.map((p) => doc.names[p].length))) > 11 ? " long" : "";
    const no = g.played + 1, all = one ? g.least : g.final.length > 1 ? g.least + 1 : L(`${g.least} atau ${g.least + 1}`, `${g.least} or ${g.least + 1}`);
    const point = L(`Poin ke-${no} dari ${all}`, `Point ${no} of ${all}`);
    const duel = (m) => {
      const need = (i) => !final ? "" : m.name === "second" || i === 0 ? L("Butuh 1 poin", "Needs 1 point") : L("Butuh 2 poin berturut-turut", "Needs 2 points in a row");
      const side = (p, i) => {
        const tag = staff ? "button" : "div";
        return `<${tag}${tag === "button" ? ` type="button" data-key="${m.key}" data-win="${p}"` : ""} class="side${long}">${lives(g.losses[p])}<b>${name(p)}</b>${need(i) ? `<small>${need(i)}</small>` : ""}</${tag}>`;
      };
      return `<div class="duel">${side(m.pair[0], 0)}<span class="vs">vs</span>${side(m.pair[1], 1)}</div>`;
    };
    const next = g.open.filter((m) => !now.includes(m));
    const coming = (d) => next.find((m) => m.draw === d);
    const lane = (d) => {
      const m = now.find((x) => x.draw === d), then = coming(d);
      const over = (d === "M" ? g.main : g.lower).at(-1)[0].w !== undefined;
      return `<div class="lane"><p class="head"><span>${COURT[d]}</span><span>${DRAW[d]}${m ? `, ${roundOf(g, m)}` : ""}</span></p>${m ? duel(m)
        : `<div class="idle">${over ? L(`${DRAW[d]} selesai. Pemenang: ${name((d === "M" ? g.main : g.lower).at(-1)[0].w)}`, `${DRAW[d]} is finished. Winner: ${name((d === "M" ? g.main : g.lower).at(-1)[0].w)}`)
          : L(`Menunggu hasil di ${COURT[d === "M" ? "R" : "M"]}`, `Waiting for ${COURT[d === "M" ? "R" : "M"]}`)}</div>`}
        ${then ? `<p class="then">${L("Berikutnya", "Next")}: <b>${name(then.pair[0])}</b> vs <b>${name(then.pair[1])}</b></p>` : ""}</div>`;
    };
    el.classList.toggle("two", !final);
    if (final) el.innerHTML = `<p class="head"><span>${COURT.F}, Grand Final, ${roundOf(g, now[0])}</span><span>${point}</span></p>${duel(now[0])}
      <p class="foot">${staff ? L("Tekan nama pemenang.", "Press the winner's name.") : now[0].name === "second" ? L("Siapa menang poin ini, juara.", "Whoever wins this point is the champion.") : ""}</p>`;
    else el.innerHTML = `<div class="lanes">${lane("M")}${one ? "" : lane("R")}</div><p class="foot">${point}. ${staff ? L("Tekan nama pemenang di setiap lapangan.", "Press the winner's name on each court.") : one ? L("Sekali kalah, gugur.", "Lose once and you are out.") : L("Kalah di Lapangan 1, pindah ke Lapangan 2. Kalah di Lapangan 2, gugur.", "Lose on Lapangan 1 and you move to Lapangan 2. Lose on Lapangan 2 and you are out.")}</p>`;
  }

  function tools(g) {
    $("tools").innerHTML = `<div class="row">
      <button type="button" class="line" data-do="undo"${doc.log.length ? "" : " hidden"}>${L("Batalkan poin terakhir", "Undo last point")}</button>
      <button type="button" class="line" data-do="copy">${L("Salin untuk WhatsApp", "Copy for WhatsApp")}</button>
      <button type="button" class="line" data-do="big">${L("Layar besar", "Big screen")}</button>
      <button type="button" class="line" data-do="late"${g.champion !== undefined || doc.names.length >= Slam.MAX ? " hidden" : ""}>${L("Pemain terlambat", "Late player")}</button>
      <button type="button" class="text" data-do="redraw">${L("Undi ulang", "Redraw")}</button></div>
      <p>${L("Pertandingan lain mau main dulu? Tekan pemenangnya di bagan. Pemain tidak hadir? Tekan nama lawannya.", "Playing another match first? Press its winner in the bracket. Player not here? Press their opponent's name.")}</p>`;
  }

  function feed(g) {
    const now = onCourt(g), next = g.open.filter((m) => !now.includes(m)).slice(0, 5), by = new Map(g.all.map((m) => [m.key, m]));
    const last = doc.log.slice(-4).reverse().map((e) => by.get(e.k)).filter(Boolean);
    $("feed").innerHTML = `${g.champion === undefined ? `<div><h2>${L("Berikutnya", "Up next")}</h2>${next.length
      ? `<ol>${next.map((m) => `<li><span>${m.no}</span><div><b>${name(m.pair[0])}</b> vs <b>${name(m.pair[1])}</b><small>${COURT[m.draw]}, ${DRAW[m.draw]}, ${roundOf(g, m)}</small></div></li>`).join("")}</ol>`
      : `<p class="none">${L("Menunggu poin ini selesai.", "Waiting for this point.")}</p>`}</div>` : ""}
      <div><h2>${L("Hasil terakhir", "Latest results")}</h2>${last.length
      ? `<ol>${last.map((m) => `<li><span>${m.no}</span><div><b>${name(m.w)}</b> ${L("menang atas", "beat")} ${name(m.l)}<small>${DRAW[m.draw]}, ${roundOf(g, m)}</small></div></li>`).join("")}</ol>`
      : `<p class="none">${L("Belum ada poin dimainkan.", "No points played yet.")}</p>`}</div>`;
  }

  /* One draw as a tree: a match sits halfway between the matches that feed it.
     half (0 or 1) draws only the upper or lower part, without the last round. skip leaves
     out the first rounds. Both are for the big screen. */
  function tree(g, all, { half, skip = 0 } = {}) {
    const groups = all.slice(skip, half === undefined ? undefined : -1);
    const size = big ? { w: 230, cap: 0, h: 72, slot: 36, gap: 12, col: 34, top: 30 } : { w: 228, cap: 22, h: 114, slot: 44, gap: 16, col: 38, top: 34 };
    const place = new Map();
    let row = 0;
    const column = new Map(groups.flatMap((r, i) => r.map((m) => [m, i])));
    (function put(m) {
      const kids = m.slots.map((s) => s.src).filter((s, i) => s && !m.slots[i].lost && column.has(s) && s !== m);
      kids.forEach(put);
      const y = kids.length ? kids.reduce((sum, k) => sum + place.get(k).y, 0) / kids.length : row++ * (size.h + size.gap);
      place.set(m, { x: column.get(m) * (size.w + size.col), y, kids });
    })(groups.at(-1)[half || 0]);
    const width = groups.length * (size.w + size.col) - size.col, height = size.top + row * (size.h + size.gap);
    const mid = size.cap + (size.h - size.cap) / 2;
    const goes = new Map();
    for (const m of g.all) for (const s of m.slots) if (s.lost) goes.set(s.src, m);
    let i = 0;
    const cards = [...place].sort((a, b) => a[1].x - b[1].x || a[1].y - b[1].y).map(([m, p]) => {
      const to = goes.get(m);
      const note = m.draw === "M" ? (to ? L(`Kalah ke ${to.no}`, `Loser to ${to.no}`) : one ? L("Kalah gugur", "Loser is out") : "") : m.draw === "R" ? L("Kalah gugur", "Loser is out") : "";
      return `<div class="game${onCourt(g).includes(m) ? " next" : ""}" id="m-${m.no}" style="--i:${i++};left:${p.x}px;top:${size.top + p.y}px;width:${size.w}px">
        ${size.cap ? `<div class="cap"><b>${m.no}</b><span>${note}</span></div>` : ""}<div class="pair">${m.slots.map((s, k) => slot(g, m, s, size.slot, m.pair[k])).join("")}</div></div>`;
    });
    const lines = [...place].flatMap(([, p]) => p.kids.map((k) => {
      const a = place.get(k), x1 = a.x + size.w, x2 = p.x, y1 = size.top + a.y + mid, y2 = size.top + p.y + mid, c = x2 - size.col / 2;
      return `<path d="M${x1} ${y1}H${c}V${y2}H${x2}"/>`;
    }));
    const heads = groups.map((r, c) => `<h3 style="left:${c * (size.w + size.col)}px">${roundName(r[0], c + skip)}</h3>`);
    return `<div class="tree" style="width:${width}px;height:${height}px" data-w="${width}" data-h="${height}"><svg width="${width}" height="${height}" aria-hidden="true">${lines.join("")}</svg>${heads.join("")}${cards.join("")}</div>`;
  }

  function slot(g, m, s, height, p) {
    const style = ` style="height:${height}px"`;
    if (p === undefined) return `<div class="slot wait"${style}><span>${s.lost ? L("Kalah", "Loser of") : L("Pemenang", "Winner of")} ${s.src.no}</span></div>`;
    const look = m.w === undefined ? "" : m.w === p ? " win" : " out";
    const bye = !s.src && m.draw === "M" && m.round > 1 ? `<em>bye</em>` : "";
    const inner = `<span title="${name(p)}">${name(p)}</span>${bye}`;
    return staff && m.ready
      ? `<button type="button" class="slot${look}"${style} data-key="${m.key}" data-win="${p}"${m.w === p ? ` aria-label="${name(p)}, ${L("menang", "won")}"` : ""}>${inner}</button>`
      : `<div class="slot${look}"${style}>${inner}</div>`;
  }

  function trees(g) {
    const box = $("draws"), was = [...box.querySelectorAll(".scroll")].map((s) => s.scrollLeft);
    const views = big ? bigViews(g) : [], view = views[turn % views.length] || { draw: "F" }, now = view.draw;
    const main = tree(g, g.main, now === "M" ? view : {}), redemption = one ? "" : tree(g, g.lower, now === "R" ? view : {});
    box.className = deal ? "deal" : "";
    box.innerHTML = `<div class="draw m${now === "M" ? " now" : ""}" id="main"><h2 class="wrap">Main Draw${one ? "" : ", Lapangan 1"}${view.half === undefined || now !== "M" ? "" : view.half ? L(", bagian bawah", ", lower half") : L(", bagian atas", ", upper half")}</h2><p class="wrap">${one ? L("Satu poin per pertandingan. Sekali kalah, gugur.", "One point per match. Lose once and you are out.") : L("Belum pernah kalah. Sekali kalah, pindah ke Redemption Draw.", "Nobody here has lost yet. One loss sends a player to the Redemption Draw.")}</p><div class="scroll" tabindex="0" role="group" aria-label="Main Draw">${main}</div></div>
      <div class="draw r${now === "R" ? " now" : ""}" id="redemption"><h2 class="wrap">Redemption Draw, Lapangan 2</h2><p class="wrap">${L("Kesempatan kedua. Sekali kalah lagi, gugur.", "The second chance. One more loss and a player is out.")}</p><div class="scroll" tabindex="0" role="group" aria-label="Redemption Draw">${redemption}</div></div>
      <div class="last${now === "F" ? " now" : ""}" id="final"><h2 class="wrap">Grand Final, Lapangan 1</h2><p class="wrap">${L("Pemenang Main Draw butuh satu poin. Pemenang Redemption Draw butuh dua poin berturut-turut.", "The Main Draw winner needs one point. The Redemption Draw winner needs two in a row.")}</p><div class="scroll" tabindex="0" role="group" aria-label="Grand Final">${finals(g)}</div></div>`;
    if (one) { $("redemption").remove(); $("final").remove(); }
    deal = false;
    if (big) fit();
    else box.querySelectorAll(".scroll").forEach((s, i) => { s.scrollLeft = was[i] || 0; });
  }

  function finals(g) {
    const w = 240, gap = 24, width = g.final.length * (w + gap) - gap;
    return `<div class="tree" style="width:${width}px;height:148px" data-w="${width}" data-h="148">${g.final.map(([m], i) => `<h3 style="left:${i * (w + gap)}px">${roundName(m)}</h3>
      <div class="game${onCourt(g).includes(m) ? " next" : ""}" id="m-${m.no}" style="--i:${i};left:${i * (w + gap)}px;top:34px;width:${w}px"><div class="pair">${m.slots.map((s, k) => slot(g, m, s, 44, m.pair[k])).join("")}</div></div>`).join("")}</div>`;
  }

  /* What the big screen shows in turn: each draw in play, without the rounds that are
     finished. A Main Draw that is still too tall to read is shown in two halves. */
  function bigViews(g) {
    return onCourt(g).flatMap(({ draw: d }) => {
      if (d === "F") return [{ draw: d }];
      const groups = d === "M" ? g.main : g.lower;
      const skip = Math.min(groups.findIndex((r) => r.some((m) => m.w === undefined)), groups.length - 2);
      return d === "M" && groups[skip].length > 8
        ? [{ draw: d, skip, half: 0 }, { draw: d, skip, half: 1 }] : [{ draw: d, skip: Math.max(0, skip) }];
    });
  }

  /* Both draws are in play, so the big screen changes between them. */
  setInterval(() => { if (big && doc.order.length) { turn++; trees(Slam.build(doc)); } }, 12000);

  /* Big screen: scale the draw in play to the space that is left. */
  function fit() {
    const s = document.querySelector("#draws .now .scroll"), t = s?.querySelector(".tree");
    if (!t) return;
    const css = getComputedStyle(s), w = s.clientWidth - parseFloat(css.paddingLeft) * 2, h = s.clientHeight;
    const k = Math.min(w / t.dataset.w, h / t.dataset.h, 1.7);
    t.style.transform = `translateX(${Math.max(0, (w - t.dataset.w * k) / 2)}px) scale(${k})`;
  }
  addEventListener("resize", () => { if (big && doc.order.length) fit(); });

  function people(g) {
    const out = one ? 1 : 2;             // losses that end a player's night
    const rank = (p) => (p === g.champion ? -3 : p === g.runnerUp && one ? -2 : g.semis.includes(p) ? -1 : g.losses[p]);
    const order = doc.names.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || doc.names[a].localeCompare(doc.names[b]));
    const where = (p) => p === g.champion ? L("Juara", "Champion") : p === g.runnerUp ? L("Juara 2", "Runner-up") : g.semis.includes(p) ? "Semifinal" : g.losses[p] === out ? L("Gugur", "Out") : one ? "Main Draw" : g.final[0][0].pair.includes(p) ? "Grand Final" : g.losses[p] ? "Redemption" : "Main Draw";
    const left = g.champion !== undefined ? 0 : g.losses.filter((l) => l < out).length;
    $("people").innerHTML = `<h2>${left ? L(`${left} dari ${doc.names.length} pemain masih bisa juara`, `${left} of ${doc.names.length} players can still win`) : L("Semua pemain", "All players")}</h2>
      <ul>${order.map((p) => `<li${g.losses[p] === out && p !== g.runnerUp && !g.semis.includes(p) ? ' class="out"' : ""}><span>${name(p)}</span><small>${where(p)} ${lives(g.losses[p])}</small></li>`).join("")}</ul>`;
  }

  /* --------- Actions --------- */
  function readNames(text) {
    return text.split(/[\n;]+/).map((line) => line
      .replace(/[\p{Extended_Pictographic}\u200d\ufe0f\u2060\u200b-\u200f\u202a-\u202e]/gu, "")
      .replace(/^\s*(?:\(?\d{1,2}\s*[.):]|\d{1,2}\s+(?=\p{L})|[-*•·])\s*/u, "").replace(/\s+/g, " ").trim().slice(0, 40)).filter((n) => /[\p{L}\p{N}]/u.test(n));
  }
  const taken = (n, skip = -1) => doc.names.some((x, i) => i !== skip && x.toLowerCase() === n.toLowerCase());

  function add(list) {
    const twice = [], over = [], names = [...doc.names];
    for (const n of list) {
      if (names.some((x) => x.toLowerCase() === n.toLowerCase())) twice.push(n);
      else if (names.length >= Slam.MAX) over.push(n);
      else names.push(n);
    }
    if (names.length > doc.names.length) change({ ...EMPTY, names });
    const note = [];
    if (twice.length) note.push(L(`Sudah ada di daftar: ${twice.join(", ")}. Tambahkan nama belakang kalau orangnya berbeda.`, `Already on the list: ${twice.join(", ")}. Add a surname if it's a different person.`));
    if (over.length) note.push(L(`Maksimal ${Slam.MAX} pemain. Belum masuk: ${over.join(", ")}.`, `The limit is ${Slam.MAX} players. Not added: ${over.join(", ")}.`));
    $("addNote").textContent = note.join(" "); $("addNote").classList.toggle("bad", note.length > 0);
    return over;
  }

  function makeDraw() {
    const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    deal = true;
    change({ names: doc.names, order: Slam.shuffle(doc.names.length, random), log: [] });
    $("main").scrollIntoView({ block: "start" });
  }

  function report() {
    const g = Slam.build(doc), n = (p) => doc.names[p], out = ["*ONE POINT SLAM, Second Chance Edition*"];
    if (g.champion !== undefined) out.push("", `🏆 ${L("Juara", "Champion")}: *${n(g.champion)}*`, `${L("Juara 2", "Runner-up")}: ${n(g.runnerUp)}`, one ? `${L("Semifinalis", "Semifinalists")}: ${g.semis.map(n).join(", ")}` : `${L("Juara 3", "Third")}: ${n(g.third)}`);
    else {
      out.push("", `*${doc.log.length ? L("Sekarang main", "Now playing") : L("Pertandingan pertama", "First matches")}*`);
      (doc.log.length ? onCourt(g) : g.open).forEach((m) => out.push(`${doc.log.length && COURT[m.draw] ? `${COURT[m.draw]}, ` : ""}${m.no}: ${n(m.pair[0])} vs ${n(m.pair[1])}`));
      if (!doc.log.length) {
        const byes = doc.order.filter((p) => !g.main[0].some((m) => m.pair.includes(p)));
        if (byes.length) out.push("", `*Bye*: ${byes.map(n).join(", ")}`);
      }
    }
    if (doc.log.length) {
      const by = new Map(g.all.map((m) => [m.key, m]));
      out.push("", `*${L("Hasil", "Results")}*`);
      doc.log.forEach((e) => { const m = by.get(e.k); if (m) out.push(`${m.no}: ${n(m.w)} ${L("menang atas", "beat")} ${n(m.l)}`); });
    }
    if (url) out.push("", "https://osaftari-source.github.io/PIMTC/slam/");
    return out.join("\n");
  }

  const DO = {
    clear() {
      ask(L("Hapus semua pemain?", "Remove all players?"), L("Daftar pemain akan kosong lagi.", "The list will be empty again."), [[L("Hapus semua", "Remove all"), () => { $("addNote").textContent = ""; change(EMPTY); }]]);
    },
    undo() {
      const e = doc.log.at(-1), before = doc;
      if (!e) return;
      change(Slam.record(doc, e.k, undefined));
      toast(L("Poin terakhir dibatalkan.", "Last point undone."), () => change(before));
    },
    async copy() {
      const text = report();
      try { await navigator.clipboard.writeText(text); toast(L("Disalin. Tempel di grup WhatsApp.", "Copied. Paste it in the WhatsApp group.")); }
      catch {
        ask(L("Salin teks ini", "Copy this text"), L("Tekan lama pada teks, pilih semua, lalu salin.", "Press and hold the text, select all, then copy."), [], { area: true, value: text, label: L("Teks", "Text") });
        $("askField").select();
      }
    },
    big() { setBig(true); },
    late() {
      ask(L("Pemain terlambat", "Late player"), L("Pemain baru mengambil tempat bye yang masih kosong. Hasil yang sudah ada tidak berubah.", "The new player takes a bye that is still free. Results so far don't change."), [
        [L("Masukkan", "Add"), (v) => {
          const [n] = readNames(v || "");
          if (!n) return L("Tulis nama pemain.", "Write the player's name.");
          if (taken(n)) return L("Nama itu sudah ada.", "That name is already on the list.");
          const next = Slam.addLate(doc, n), before = doc;
          if (!next) return L("Tidak ada tempat bye yang masih kosong. Pemain baru hanya bisa masuk dengan undian ulang.", "No bye is free any more. A new player can only join with a redraw.");
          change(next); toast(L(`${n} masuk Main Draw.`, `${n} is in the Main Draw.`), () => change(before));
        }]], { label: L("Nama pemain", "Player name") });
    },
    redraw() {
      ask(L("Undi ulang?", "Redraw?"), doc.log.length ? L(`${doc.log.length} hasil akan terhapus.`, `${doc.log.length} results will be cleared.`) : L("Semua pasangan akan diganti.", "All pairings will change."), [
        [L("Undi ulang", "Redraw"), () => { makeDraw(); }],
        [L("Kembali ke daftar pemain", "Back to the player list"), () => { change({ ...EMPTY, names: doc.names }); }]
      ]);
    }
  };

  function setBig(on) {
    big = on;
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.();
    try { history.replaceState(null, "", on ? "#layar" : location.pathname + location.search); } catch {}
    draw(); stayAwake();
    if (!on) scrollTo(0, 0);
  }
  addEventListener("hashchange", () => { const on = location.hash === "#layar"; if (on !== big) setBig(on); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && big) setBig(false); });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && big) setBig(false); });

  /* Keep the organiser's phone and the big screen from going dark. */
  let lock = null;
  async function stayAwake() {
    if (!(staff || big) || document.hidden || (lock && !lock.released)) return;
    try { lock = await navigator.wakeLock.request("screen"); } catch {}
  }

  function enter() {
    if (staff && trouble !== "code" && (code || !url)) {
      ask(L("Selesai sebagai panitia?", "Leave organiser mode?"), L("Hasil tetap tersimpan. Tekan Panitia untuk masuk lagi.", "Results stay saved. Press Organiser to come back."), [
        [L("Selesai", "Done"), () => { staff = false; keep(); draw(); }]]);
      return;
    }
    const start = () => { staff = true; trouble = ""; keep(); draw(); stayAwake(); };
    if (!url) { start(); return; }
    ask(L("Masuk sebagai panitia", "Organiser"), L("Kode panitia diperlukan untuk mengisi pemain dan hasil.", "You need the organiser code to enter players and results."), [
      [L("Masuk", "Enter"), async (v) => {
        const c = (v || "").replace(/\s+/g, "").toLowerCase();
        if (!c) return L("Isi kode panitia.", "Enter the organiser code.");
        try {
          const r = await call({ code: c, check: true });
          if (r.status === 403) return L("Kode salah.", "That code is wrong.");
        } catch { toast(L("Tidak ada internet. Kode akan dicek nanti.", "No internet. The code will be checked later.")); }
        code = c; start(); sync();
      }]], { label: L("Kode panitia", "Organiser code") });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.key) score(b.dataset.key, Number(b.dataset.win));
    else if (b.dataset.do) DO[b.dataset.do]();
    else if (b.dataset.drop) { const i = Number(b.dataset.drop), before = doc; change({ ...EMPTY, names: doc.names.filter((_, k) => k !== i) }); toast(L(`${before.names[i]} dihapus.`, `${before.names[i]} removed.`), () => change(before)); }
  });
  $("roster").addEventListener("change", (e) => {
    const i = Number(e.target.dataset.rename), v = e.target.value.replace(/\s+/g, " ").trim();
    if (!v || taken(v, i)) { e.target.value = doc.names[i]; toast(v ? L("Nama itu sudah ada.", "That name is already on the list.") : L("Nama tidak boleh kosong.", "A name can't be empty.")); return; }
    change({ ...doc, names: doc.names.map((n, k) => (k === i ? v : n)) });
  });
  $("addForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const list = readNames($("names").value);
    if (!list.length) { $("addNote").textContent = L("Tulis minimal satu nama.", "Write at least one name."); return; }
    $("names").value = add(list).join("\n");
    $("names").focus();
  });
  $("sampleBtn").onclick = () => add(["Andi", "Budi", "Citra", "Dedi", "Eka", "Fajar", "Gita", "Hasan", "Indra", "Joko", "Kartika", "Lina", "Maya", "Nanda", "Putri", "Rizal"]);
  $("drawBtn").onclick = makeDraw;
  $("lang").onclick = () => { lang = lang === "id" ? "en" : "id"; keep(); draw(); };
  $("staff").onclick = enter;
  const exit = document.createElement("button");
  exit.className = "exit"; exit.type = "button"; exit.id = "exit"; exit.onclick = () => setBig(false);
  document.body.append(exit);

  draw(); sync(); stayAwake();
})();
