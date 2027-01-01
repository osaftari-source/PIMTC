/* Live results for the One Point Slam page (slam/), as a Cloudflare Worker with one
   Durable Object. Anyone can read the results. Only someone with the organiser code
   can change them. The code is the Worker's secret ORGANISER_CODE, never in this file.

   GET ?v=32                    -> { rev, doc }. Without v=32 (pages from before 32 players
                                   were possible) a draw of more than 20 comes back empty,
                                   because those pages would show it wrongly.
   POST { code, check: true }   -> 200 or 403
   POST { code, base, doc }     -> { rev }, 403 for a wrong code, or 409 { rev, doc }
                                   when another device has saved since version `base` */
import { DurableObject } from "cloudflare:workers";

const HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const MAX_BYTES = 20000;

function same(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y[i % y.length] ?? 0);
  return diff === 0;
}

const isDraw = (d) => d && ["names", "order", "log"].every((k) => Array.isArray(d[k]))
  && d.names.length <= 32 && d.names.every((n) => typeof n === "string" && n.length <= 40) && d.log.length <= 63;

export class Results extends DurableObject {
  async read() {
    return (await this.ctx.storage.get("now")) || { rev: 0, doc: null };
  }
  async write(base, doc) {
    const now = await this.read();
    if (base !== now.rev) return { status: 409, body: now };
    const next = { rev: now.rev + 1, doc };
    await this.ctx.storage.put("now", next);
    return { status: 200, body: { rev: next.rev } };
  }
}

export default {
  async fetch(request, env) {
    const results = env.RESULTS.get(env.RESULTS.idFromName("one-point-slam-2027"));
    if (request.method === "GET") {
      const now = await results.read();
      const old = new URL(request.url).searchParams.get("v") !== "32" && now.doc?.names.length > 20;
      return reply(old ? { rev: now.rev, doc: { names: [], order: [], log: [] } } : now);
    }
    if (request.method !== "POST") return reply({ error: "GET or POST" }, 405);
    const text = await request.text();
    if (text.length > MAX_BYTES) return reply({ error: "too large" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return reply({ error: "not JSON" }, 400); }
    if (!env.ORGANISER_CODE || !same(body?.code ?? "", env.ORGANISER_CODE)) return reply({ error: "wrong code" }, 403);
    if (body.check) return reply({ ok: true });
    if (body.v !== 32 && (await results.read()).doc?.names.length > 20) return reply({ error: "reload the page" }, 426);
    if (!isDraw(body.doc) || !Number.isInteger(body.base)) return reply({ error: "not a draw" }, 400);
    const { names, order, log } = body.doc;
    const out = await results.write(body.base, { names, order, log });
    return reply(out.body, out.status);
  },
};
