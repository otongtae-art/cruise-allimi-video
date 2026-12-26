// 스레드 글 자동(2026-12-26, 대표 "수익화 요소·시스템 개발 끝까지 전부 진행해"). 처음에는 꺼 둔다.
// 켜는 것: cloud/threads.on 파일 + 비밀값 2개(THREADS_TOKEN · THREADS_KEY, 대표가 set-threads.mjs 로 직접 넣음)
// 하루 두 번까지만 쓴다.
//   점심 alert   : 홈페이지 alerts.json(새로 들어온·요금 내린 일정)에서 알릴 만한 것 하나. 마땅한 것이 없으면 그날은 쉰다
//   저녁 episode : 그날 인스타에 올라간 편의 이야기 + 편 페이지 주소
// 두 번 쓰지 않기: ledger/threads.json(쓰기 전에 글까지 먼저 저장) + 내 최근 글에 같은 글이 있는지 확인. 같은 일정은 다시 쓰지 않는다.
// 토큰: 60일짜리라 7일마다 스스로 늘리고, 받은 값은 THREADS_KEY 로 잠가(AES-256-GCM) state/threads-token.enc 에 둔다. 어디에도 찍지 않는다.
// 하지 않는 것: 남의 글에 댓글·답글, 팔로우, 좋아요, 읽는 사람 정보 보기.
// 사용: node cloud/threads.mjs alert | episode   스위치가 꺼져 있으면 아무 일도 안 함
//       node cloud/threads.mjs check             연결만 확인(글 안 씀)
//       node cloud/threads.mjs show              오늘 쓸 글을 화면에만 보여 줌(토큰 필요 없음)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkCaption } from "./instagram.mjs";
import { threadsUrl } from "../kit/interest.mjs";
import { SITE, issues, pushQueue, readJson, realPost, seoulDay, sleep } from "./social.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ACCOUNT = "cruise_allimi", TEXT_MAX = 500, MAX_TRIES = 2; // 시계가 글마다 하루 두 번 부른다(clock.mjs). 이보다 크면 날마다 막혀도 알림이 가지 않는다
const API = () => process.env.THREADS_API || "https://graph.threads.net";
const ALERTS = () => process.env.ALERTS_URL || "https://raw.githubusercontent.com/otongtae-art/cruiselog-landing/main/alerts.json";
const DAY = 86400000;
const len = (t) => [...t].length;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// ─── 저녁 글: 그날 편 ───
export const linkOf = (p, campaign) => `https://${SITE}${p}${p.includes("?") ? "&" : "?"}src=threads-post&campaign=${campaign}`;
export function episodePost(data = {}) {
  const p = data.posts || {};
  if (!data.slug) return null;
  // 정보 파일에 손으로 쓴 글(posts.threads_text)이 있으면 그것. 주소 줄은 빼고 링크 칸으로 붙인다
  let text = String(p.threads_text || "").replace(/^.*\.vercel\.app\S*.*$/gm, "").trim();
  if (!text) {
    // 인스타 글에서 '팔로우하고 댓글에 크루즈'만 뺀다(스레드에서는 DM 이 가지 않는다). 질문은 남긴다
    const parts = String(p.instagram_caption || "").trim().split(/\n{2,}/), last = parts.pop() || "";
    const ask = last.replace(/\s*팔로우하고[^\n]*$/, "").trim();
    if (last && (ask === last || /[?!.]$/.test(ask))) parts.push(ask);
    const hook = String(p.youtube_title || "").replace(/\s*#\S+/g, "").trim();
    text = [hook && `띵! ${hook}`, ...parts].filter(Boolean).join("\n\n");
  }
  return { key: data.slug, text, link: threadsUrl(data.slug), topic: "크루즈여행", problems: checkText(text, data) };
}
export function checkText(text, data) {
  const out = checkCaption(text, data);
  if (len(text) < 30) out.push("글이 비었거나 너무 짧음");
  if (len(text) > TEXT_MAX) out.push(`글 ${len(text)}자(최대 ${TEXT_MAX})`);
  if (/undefined|null|NaN|팔로우하고|댓글에/.test(text)) out.push("글에 들어가면 안 되는 말");
  return out;
}

// ─── 점심 글: 새로 들어온·내린 일정 하나 ───
const cut = (i) => (i.kind === "drop" ? i.cut / i.was : 0);
export function score(i) {
  return (i.korea ? 100 : i.near ? 50 : 0) + cut(i) * 100 + (i.won / i.nights < 100000 ? 20 : 0) + (i.stops.length > 1 ? 10 : 0) + (i.kind === "new" ? 10 : 0) - (i.won / i.nights > 300000 ? 20 : 0);
}
const FRESH = 3; // 요금을 확인한 지 이 날수를 넘으면 '지금 얼마'라고 쓰지 않는다
export const pickAlert = (...a) => rankAlerts(...a)[0] || null;
export function rankAlerts(items, ledger, today) {
  // 지난날 것은 끝까지 못 적은 줄(올리는 중·실패)도 쓴 것으로 본다: 올라갔는데 답만 못 받았을 수 있고, 거절당한 일정이 날마다 앞을 막지 않게
  const mine = ledger.filter((l) => l.kind === "alert" && l.key && (l.state === "done" || l.day !== today)), last = (n) => mine.slice(-n);
  return items
    .filter((i) => i.id && i.ship && i.port && i.won > 0 && i.nights > 0 && i.nights <= 20 && days(today, i.date) >= 14 && days(today, i.date) <= 400 && days(i.at, today) <= FRESH)
    .filter((i) => i.kind === "new" || (i.kind === "drop" && cut(i) >= 0.05))
    .filter((i) => !mine.some((l) => l.key === i.id) && !last(7).some((l) => l.ship === i.ship) && !last(2).some((l) => l.port === i.port))
    .map((i) => ({ i, s: score(i) }))
    .filter(({ i, s }) => s >= 60 || cut(i) >= 0.15)
    .sort((a, b) => b.s - a.s || a.i.date.localeCompare(b.i.date) || a.i.id.localeCompare(b.i.id)).map(({ i }) => i);
}
const num = (won) => (won >= 1e6 ? Math.round(won / 1e4) : Math.round(won / 1e3) / 10); // 만원 단위, 홈페이지와 같은 자리수
const say = (n) => (Number.isInteger(n) ? `${n.toLocaleString("ko-KR")}만원` : `${Math.trunc(n) ? `${Math.trunc(n)}만 ` : ""}${Math.round((n % 1) * 10)}천원`);
const koDay = (d) => { const [y, m, x] = d.split("-").map(Number); return `${y}년 ${m}월 ${x}일(${"일월화수목금토"[new Date(Date.UTC(y, m - 1, x)).getUTCDay()]})`; };
const mdDay = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const batchim = (w) => { const c = String(w).replace(/\([^)]*\)$/, "").trim().at(-1).charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 && c % 28 > 0; };
const josa = (w, a, b) => w + (batchim(w) ? a : b);
export function alertPost(i) {
  const pick = Number.parseInt(crypto.createHash("sha256").update(i.id).digest("hex").slice(0, 8), 16), one = (list) => list[pick % list.length];
  // 요금 글자는 홈페이지에 적힌 값 그대로(뺄셈도 보이는 숫자끼리)
  const now = Number(i.price.replace(/[^\d.]/g, "")), price = (i.price.startsWith("약") ? "약 " : "") + say(now);
  const cond = [i.two ? "둘이 가장 싼 방을 쓸 때" : "가장 싼 방", i.cond].filter(Boolean).join(", ");
  const oneWay = i.end && i.end !== i.port, stops = i.stops.slice(0, 5), more = i.stops.length > 5;
  const leave = `${koDay(i.date)} ${i.port}에서 떠나${oneWay ? ` ${i.end}에서 끝나` : ""}는 ${i.nights}박이에요.`;
  const night = Math.ceil(now / i.nights), cheap = now / i.nights < 10;
  const head = i.kind === "drop" ? `띵! ${i.ship} 요금이 ${say(Math.round((num(i.was) - now) * 10) / 10)} 내렸어요.`
    : cheap ? `띵! 1박에 ${night}만원꼴 크루즈가 들어왔어요.` : `띵! ${i.port}에서 떠나는 ${i.nights}박이 새로 들어왔어요.`;
  const lines = i.kind === "drop" ? [leave, `${mdDay(i.since)}에 1인 ${say(num(i.was))}이던 게 지금 ${price}이에요(${cond}).`]
    : [cheap ? `${i.ship}, ${leave}` : `${josa(i.ship, "이", "가")} ${koDay(i.date)}에 떠나${oneWay ? `서 ${i.end}에서 끝나` : ""}요.`, `1인 ${price}부터예요(${cond}).`];
  if (stops.length) lines.push(`들르는 곳은 ${stops.join(", ")}${more ? " 등이에요" : batchim(stops.at(-1)) ? "이에요" : "예요"}.`);
  const asks = ["누구랑 가고 싶어요?", `${i.nights}박이면 짧아요, 딱 좋아요?`];
  const text = [head, lines.join("\n"), one(stops.length > 1 ? [`${josa(stops[0], "이랑", "랑")} ${stops[1]} 중에 어디가 더 끌려요?`, ...asks] : asks)].join("\n\n");
  // '내렸어요'의 근거 = 홈페이지가 날마다 적어 둔 요금 기록
  const src = "홈페이지 요금 기록", drop = { kind: "가격 기록", record_since: i.since, price_history: [{ date: i.since, amount: i.was, src }, { date: i.at, amount: i.won, src }] };
  return { key: i.id, ship: i.ship, port: i.port, text, link: linkOf(`/find/trip?id=${encodeURIComponent(i.id)}`, `alert-${i.kind}-${i.date}`), topic: "크루즈여행", problems: checkText(text, i.kind === "drop" ? { video: { hook_evidence: [drop] } } : {}) };
}

// ─── 토큰 ───
const keyOf = (k) => (/^[0-9a-f]{64}$/i.test(k) ? Buffer.from(k, "hex") : crypto.createHash("sha256").update(String(k)).digest());
export function seal(obj, key) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyOf(key), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("hex");
}
export function open(hex, key) {
  const b = Buffer.from(String(hex).trim(), "hex"), d = crypto.createDecipheriv("aes-256-gcm", keyOf(key), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}
export class ThError extends Error { constructor(msg, extra = {}) { super(msg); Object.assign(this, extra); } }
export async function call({ token, method = "GET", path: p, params = {}, what, fetchFn = fetch }) {
  const q = new URLSearchParams({ ...params, access_token: token });
  let res, j = {};
  try { res = method === "GET" ? await fetchFn(`${API()}${p}?${q}`) : await fetchFn(`${API()}${p}`, { method, body: q }); } catch { throw new ThError(`${what} 실패: 스레드에 닿지 않음`); }
  try { j = await res.json(); } catch {}
  if (res.ok && !j.error) return j;
  const text = String(j.error?.message || "").split(token).join("***").replace(/access_token=[^&\s]+/g, "access_token=***").slice(0, 160);
  throw new ThError(`${what} 실패 ${res.status}${j.error?.code ? ` (${j.error.code})` : ""}${text ? `: ${text}` : ""}`, { reconnect: j.error?.code === 190 });
}
// 저장해 둔 토큰(없거나 대표가 새로 넣었으면 비밀값) → 7일 넘었으면 늘리고 저장
export async function freshToken({ file, secret, key, save, warn, now, fetchFn }) {
  const seed = crypto.createHash("sha256").update(secret).digest("hex").slice(0, 16);
  let st = null;
  try { st = open(fs.readFileSync(file, "utf8"), key); } catch {}
  const isNew = !st || st.seed !== seed;
  if (isNew) st = { token: secret, seed, at: now.toISOString(), exp: new Date(+now + 59 * DAY).toISOString() }; // 한 번도 못 늘리면 이때쯤 끝난다
  let changed = isNew;
  if (isNew || now - Date.parse(st.at) > 7 * DAY) {
    try {
      const j = await call({ token: st.token, path: "/refresh_access_token", params: { grant_type: "th_refresh_token" }, what: "토큰 늘리기", fetchFn });
      if (j.access_token) { st = { ...st, token: j.access_token, at: now.toISOString(), exp: new Date(+now + Number(j.expires_in || 0) * 1000).toISOString() }; changed = true; }
    } catch (e) {
      // 받은 지 하루가 안 된 토큰은 아직 늘릴 수 없다 → 그대로 쓰고 다음에 다시
      if (!isNew && st.exp && Date.parse(st.exp) - now < 14 * DAY) warn(`스레드 연결이 ${mdDay(st.exp)}쯤 끝나요. 클로드에게 '스레드 다시 연결'이라고 말해 주세요(set-threads.mjs 를 한 번 더 실행하면 이어져요).\n(${e.message})`);
      if (isNew) st.at = new Date(+now - 8 * DAY).toISOString(); // 다음 실행 때 다시 늘려 본다
    }
  }
  if (changed) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, seal(st, key) + "\n"); await save("스레드 연결 이어 가기"); }
  return st.token;
}

// ─── 글 올리기 ───
const flat = (t) => String(t || "").replace(/\s+/g, " ").trim(), same = (got, mine) => flat(got).startsWith(flat(mine)); // 뒤에 주제 이름이 붙어 와도 알아본다
export async function findPosted({ token, uid, text, fetchFn }) {
  const j = await call({ token, path: `/v1.0/${uid}/threads`, params: { fields: "id,text,timestamp,permalink", limit: "25" }, what: "내 최근 글 보기", fetchFn });
  return (j.data || []).find((t) => same(t.text, text)) || null;
}
export async function publish({ token, uid, post, fetchFn, wait = sleep }) {
  const c = await call({ token, method: "POST", path: `/v1.0/${uid}/threads`, params: { media_type: "TEXT", text: post.text, link_attachment: post.link, topic_tag: post.topic }, what: "글 만들기", fetchFn });
  for (let n = 0; ; n++) {
    const s = await call({ token, path: `/v1.0/${c.id}`, params: { fields: "status,error_message" }, what: "글 상태 보기", fetchFn });
    if (s.status === "FINISHED" || s.status === "PUBLISHED") break;
    if (s.status === "ERROR" || s.status === "EXPIRED" || n >= 20) throw new ThError(`글이 준비되지 않음(${s.status || "?"}${s.error_message ? ` ${String(s.error_message).slice(0, 80)}` : ""})`);
    await wait(3000);
  }
  return (await call({ token, method: "POST", path: `/v1.0/${uid}/threads_publish`, params: { creation_id: c.id }, what: "글 올리기", fetchFn })).id;
}

// ─── 실행 ───
export async function run({ mode, env = process.env, fetchFn = fetch, wait = sleep, root = ROOT, queue, saveQueue = () => {}, alert = () => {}, good = () => {}, now = new Date() }) {
  const log = (...a) => console.log("[threads]", ...a), today = seoulDay(now);
  const onFile = path.join(root, "cloud", "threads.on"), conf = fs.existsSync(onFile) ? readJson(onFile, {}) : null;
  if (!conf && !["check", "show"].includes(mode)) { log("꺼져 있음(cloud/threads.on 없음)"); return { off: true }; }
  const file = path.join(queue, "ledger", "threads.json"), ledger = readJson(file, []);
  const save = async (why) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(ledger, null, 1) + "\n"); await saveQueue(why); };
  const dataOf = (f) => readJson(path.join(root, f), null) ?? readJson(path.join(queue, f), null);
  const compose = async (kind) => {
    if (kind === "alert") {
      const res = await fetchFn(ALERTS());
      if (!res.ok) throw new ThError(`알림감(alerts.json)을 못 받음 ${res.status}`);
      let first = null; // 글 검사에 걸리는 일정은 건너뛰고 다음 것. 모두 걸리면 그 까닭을 알린다
      for (const i of rankAlerts((await res.json()).items || [], ledger, today)) { const p = alertPost(i); if (!p.problems.length) return p; first ||= p; }
      return first;
    }
    const l = readJson(path.join(queue, "ledger", "posts.json"), []).filter((x) => realPost(x) && x.date === today).at(-1), d = l && dataOf(l.data_file);
    if (!d || ledger.some((x) => x.kind === "episode" && x.key === d.slug && x.day !== today)) return null;
    return episodePost(d);
  };
  if (mode === "show") {
    for (const kind of ["alert", "episode"]) { const p = await compose(kind); console.log(`\n── ${kind} ──\n${p ? `${p.text}\n[${p.link}]${p.problems.length ? `\n막힘: ${p.problems.join("; ")}` : ""}` : "오늘은 없음"}`); }
    return { shown: true };
  }
  if (!env.THREADS_TOKEN || !env.THREADS_KEY) { alert("스레드 연결 값이 비어 있어요(THREADS_TOKEN · THREADS_KEY)."); return { failed: 1 }; }
  let row = mode === "check" ? null : ledger.find((l) => l.day === today && l.kind === mode);
  if (row && (row.state === "done" || row.tries >= MAX_TRIES)) { log(row.state === "done" ? "오늘 것은 이미 올렸음" : `오늘은 ${MAX_TRIES}번 실패해 쉼`); return { posted: 0 }; }
  const tried = row?.tries || 0; // 글을 만들기 전에 막힌 것도 한 번으로 센다
  try {
    let post = row?.post;
    if (mode !== "check" && !post) {
      post = await compose(mode);
      if (!post) {
        log("오늘은 쓸 것이 없음");
        const last = ledger.filter((l) => l.kind === mode && l.state === "done").at(-1)?.day;
        if (last && days(last, today) > 7) alert(`스레드 ${mode === "alert" ? "점심" : "저녁"} 글이 7일 넘게 쉬고 있어요.\n쓸 만한 자료를 찾지 못했어요. 클로드에게 '스레드 확인해 줘'라고 말해 주세요.`);
        return { posted: 0 };
      }
      if (post.problems.length) throw new ThError(`글 검사에 걸림(${post.key}): ${post.problems.join("; ")}`);
    }
    const token = await freshToken({ file: path.join(queue, "state", "threads-token.enc"), secret: env.THREADS_TOKEN, key: env.THREADS_KEY, save: saveQueue, warn: alert, now, fetchFn });
    const me = await call({ token, path: "/v1.0/me", params: { fields: "id,username" }, what: "계정 확인", fetchFn });
    if (me.username !== ACCOUNT) throw new ThError(`다른 계정에 연결돼 있어 멈춤(@${ACCOUNT} 이어야 함)`, { reconnect: true });
    if (mode === "check") { log(`연결됨: @${ACCOUNT}`); return { ok: true }; }
    const { problems, ...p } = post;
    if (!row) ledger.push((row = { day: today, kind: mode }));
    Object.assign(row, { key: p.key, ...(p.ship ? { ship: p.ship, port: p.port } : {}), post: p });
    // 지난번에 올리다 멈췄거나 장부가 없어졌어도, 이미 올라가 있으면 또 쓰지 않는다
    const have = await findPosted({ token, uid: me.id, text: post.text, fetchFn });
    if (have) { Object.assign(row, { state: "done", tries: tried, thread_id: have.id, permalink: have.permalink, note: "이미 올라가 있음" }); await save(`스레드 확인 ${post.key}`); good(FIXED); return { posted: 0 }; }
    Object.assign(row, { state: "posting", tries: tried + 1 });
    await save(`스레드 쓰는 중 ${post.key}`);
    const id = await publish({ token, uid: me.id, post, fetchFn, wait });
    Object.assign(row, { state: "done", thread_id: id, posted_at: new Date().toISOString() });
    delete row.note;
    try { row.permalink = (await call({ token, path: `/v1.0/${id}`, params: { fields: "permalink" }, what: "글 주소", fetchFn })).permalink; } catch {}
    await save(`스레드 올림 ${post.key}`);
    log(`올림: ${mode} ${post.key} → ${row.permalink || id}`);
    good(FIXED);
    return { posted: 1 };
  } catch (e) {
    const note = String(e.message).slice(0, 220);
    console.error(`[threads] ${note}`);
    let saved = true;
    if (mode !== "check") {
      if (!row) ledger.push((row = { day: today, kind: mode }));
      // 글은 올라갔는데 그 뒤에 막힌 것이면 '올림'을 그대로 둔다
      Object.assign(row, { state: row.thread_id ? "done" : "failed", tries: e.reconnect ? tried : tried + 1, note });
      try { await save("스레드 실패 기록"); } catch (x) { saved = false; console.error(`[threads] ${x.message}`); }
      if (row.thread_id && saved) return { posted: 1 };
    }
    if (e.reconnect) alert(`스레드 연결이 끊겼어요. 클로드에게 '스레드 다시 연결'이라고 말해 주세요(set-threads.mjs 를 한 번 더 실행하면 이어져요).\n(${note})`);
    else if (!saved) alert(`스레드 장부를 저장하지 못했어요.\n까닭: ${note}\n${row.thread_id ? "글은 올라갔어요." : "글은 올리지 않았어요."} 인스타 게시는 그대로예요.`);
    else if (row?.tries >= MAX_TRIES) alert(`스레드에 글을 올리지 못했어요.\n까닭: ${note}\n인스타 게시는 그대로예요.`);
    return { failed: 1 };
  }
}
const FIXED = /연결이 끊겼어요|올리지 못했어요|저장하지 못했어요|비어 있어요|쉬고 있어요/; // 글이 다시 올라가면 닫을 알림

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] || "show", queue = process.env.CRUISE_QUEUE || path.join(ROOT, "queue");
  if (!["alert", "episode", "check", "show"].includes(mode)) { console.error("사용: node cloud/threads.mjs alert | episode | check | show"); process.exit(2); }
  const r = await run({ mode, queue, saveQueue: pushQueue(queue, ["ledger/threads.json", "state/threads-token.enc"]), ...issues("스레드 글 확인 필요(크루즈알리미)") });
  if (r.failed) process.exit(1);
}
