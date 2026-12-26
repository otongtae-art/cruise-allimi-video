// node --test cloud/threads.test.mjs — 이 컴퓨터 안에 띄운 가짜 스레드로만 돈다(실제 글 없음)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jobsAt } from "./clock.mjs";
import { ACCOUNT, MAX_TRIES, TEXT_MAX, alertPost, episodePost, open, pickAlert, run, seal } from "./threads.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const item = (o = {}) => ({ id: "aaaa1111", kind: "new", ship: "MSC 벨리시마", line: "MSC 크루즈", date: "2027-08-13", nights: 5, port: "부산", end: "부산", region: "일본", korea: true, near: true, stops: ["후쿠오카", "상하이", "서귀포"], price: "150만원", won: 1501698, cond: "세금 포함", two: true, at: "2027-01-05", since: "2027-01-03", ...o });
const drop = (o = {}) => item({ id: "bbbb2222", kind: "drop", ship: "셀러브리티 밀레니엄", port: "도쿄", end: "도쿄", korea: false, stops: ["오사카", "고치", "부산", "나가사키", "가고시마", "시미즈(후지산)"], nights: 12, date: "2027-05-01", price: "321만원", won: 3206353, was: 3811000, cut: 604647, ...o });

test("점심 글: 새 일정·내린 일정·싼 일정·돌아오지 않는 일정", () => {
  const a = alertPost(item()), b = alertPost(drop()), c = alertPost(item({ id: "c", price: "23.8만원", won: 238000, nights: 3 })), d = alertPost(item({ id: "d", end: "홍콩", port: "싱가포르" }));
  for (const p of [a, b, c, d]) { assert.deepEqual(p.problems, []); assert.ok([...p.text].length <= TEXT_MAX); assert.match(p.text, /^띵! /); }
  assert.match(a.text, /부산에서 떠나는 5박이 새로 들어왔어요/);
  assert.match(a.text, /MSC 벨리시마가 2027년 8월 13일\(금\)에 떠나요/);
  assert.match(a.text, /1인 150만원부터예요\(둘이 가장 싼 방을 쓸 때, 세금 포함\)/);
  assert.equal(a.link, "https://cruise-allimi.vercel.app/find/trip?id=aaaa1111&src=threads-post&campaign=alert-new-2027-08-13");
  assert.match(b.text, /셀러브리티 밀레니엄 요금이 60만원 내렸어요/); // 381 → 321, 보이는 숫자끼리 뺀다
  assert.match(b.text, /1월 3일에 1인 381만원이던 게 지금 321만원이에요/);
  assert.match(b.text, /가고시마 등이에요/);
  assert.match(c.text, /1박에 8만원꼴/);
  assert.match(c.text, /1인 23만 8천원부터/);
  assert.match(d.text, /에 떠나서 홍콩에서 끝나요/);
});
test("점심 글 고르기: 한국 출발이 먼저, 같은 일정·같은 배·같은 항구는 되풀이하지 않고, 마땅치 않으면 쉰다", () => {
  const far = item({ id: "far", korea: false, near: false, port: "마이애미", ship: "카니발 컨퀘스트", nights: 4 });
  const today = "2027-01-05", done = (i) => ({ kind: "alert", state: "done", key: i.id, ship: i.ship, port: i.port });
  assert.equal(pickAlert([far, drop(), item()], [], today).id, "aaaa1111");
  assert.equal(pickAlert([far, drop(), item()], [done(item())], today).id, "bbbb2222");
  assert.equal(pickAlert([item({ id: "other", port: "인천" })], [done(item())], today), null);           // 같은 배
  assert.equal(pickAlert([item({ id: "other", ship: "다른 배" })], [done(item())], today), null);         // 같은 항구
  assert.equal(pickAlert([far], [], today), null);
  assert.equal(pickAlert([item({ date: "2027-01-10" })], [], today), null);                                // 너무 가까움
  assert.equal(pickAlert([], [], today), null);
  assert.equal(pickAlert([item({ at: "2027-01-01" })], [], today), null);                                  // 나흘 전에 확인한 요금
  assert.equal(pickAlert([item(), drop()], [{ ...done(item()), state: "posting", day: "2027-01-04" }], today).id, "bbbb2222"); // 어제 올리다 멈춘 것
});
test("저녁 글: 예약해 둔 편 전부가 검사를 통과하고, 스레드에서 안 되는 말은 빠진다", () => {
  const files = fs.readdirSync(path.join(ROOT, "reserve")).filter((f) => /^\d{4}.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "reserve", f), "utf8")).data_file).filter((f) => f.includes("story-"));
  assert.ok(files.length >= 15);
  for (const f of files) {
    const p = episodePost(JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8")));
    assert.deepEqual(p.problems, [], f);
    assert.ok(!/팔로우|댓글|#|DM/.test(p.text), f);
    assert.match(p.link, /\/v\/[\w-]+\?src=threads-post&campaign=[\w-]+$/);
  }
  assert.equal(episodePost({ posts: {} }), null);
  assert.equal(episodePost({ slug: "x", posts: { threads_text: "손으로 쓴 글은 그대로 나가요. 배 길이는 316m고 방은 2,200개가 넘어요.\n\n여기서 볼 수 있어요 https://cruise-allimi.vercel.app/v/x?src=threads-post&campaign=x" } }).text, "손으로 쓴 글은 그대로 나가요. 배 길이는 316m고 방은 2,200개가 넘어요.");
  assert.ok(episodePost({ slug: "x", posts: { youtube_title: "짧음", instagram_caption: "" } }).problems.length);
  // 앞말이 끊기는 끝 줄은 통째로 뺀다
  assert.ok(!episodePost({ slug: "x", posts: { youtube_title: "제목", instagram_caption: "배는 파도 위에서 시소처럼 앞뒤로 움직여서 가운데가 편해요.\n\n둘 중 고르셨으면, 팔로우하고 댓글에 '크루즈'" } }).text.includes("고르셨으면"));
});
test("토큰은 잠겨 저장되고, 열쇠가 다르면 열리지 않는다", () => {
  const x = seal({ token: "THAA-VALUE" }, "a".repeat(64));
  assert.match(x, /^[0-9a-f]+$/);
  assert.deepEqual(open(x, "a".repeat(64)), { token: "THAA-VALUE" });
  assert.throws(() => open(x, "b".repeat(64)));
});

// ─── 가짜 스레드 ───
function fake(t, o = {}) {
  const st = { posts: [], calls: [], refreshed: 0, ready: o.ready ?? 1, box: null, valid: new Set(["FIRST-VALUE", "SECOND-VALUE", "NEW-VALUE"]) };
  const srv = http.createServer((q, s) => {
    const u = new URL(q.url, "http://x"), chunks = [];
    q.on("data", (c) => chunks.push(c)).on("end", () => {
      const f = new URLSearchParams(q.method === "GET" ? u.search : Buffer.concat(chunks).toString()), tok = f.get("access_token"), p = u.pathname;
      st.calls.push(`${q.method} ${p}`);
      const json = (code, j) => { s.writeHead(code, { "content-type": "application/json" }); s.end(JSON.stringify(j)); };
      if (p === "/alerts.json") return o.noList ? json(500, {}) : json(200, { items: o.items || [item()] });
      if (o.revoked || !st.valid.has(tok)) return json(401, { error: { message: `Error validating access token: ${tok}`, code: 190 } });
      if (p === "/refresh_access_token") { if (o.young) return json(400, { error: { message: "too young", code: 10 } }); st.refreshed++; return json(200, { access_token: "SECOND-VALUE", expires_in: 5184000 }); }
      if (p === "/v1.0/me") return json(200, { id: "77", username: o.who || ACCOUNT });
      if (p === "/v1.0/77/threads" && q.method === "GET") return json(200, { data: st.posts });
      if (p === "/v1.0/77/threads") { if (o.refuse) return json(500, { error: { message: "nope", code: 2 } }); st.box = Object.fromEntries(f); return json(200, { id: "box1" }); }
      if (p === "/v1.0/box1") return json(200, { status: st.ready-- > 0 ? "IN_PROGRESS" : "FINISHED" });
      if (p === "/v1.0/77/threads_publish") { st.posts.push({ id: `p${st.posts.length + 1}`, text: st.box.text, permalink: "https://www.threads.com/x" }); if (o.dropAfter) { o.dropAfter = false; return q.socket.destroy(); } return json(200, { id: st.posts.at(-1).id }); }
      if (/^\/v1\.0\/p\d$/.test(p)) return json(200, { permalink: "https://www.threads.com/x" });
      json(404, { error: { message: "no path", code: 1 } });
    });
  });
  return new Promise((r) => srv.listen(0, "127.0.0.1", () => { process.env.THREADS_API = `http://127.0.0.1:${srv.address().port}`; process.env.ALERTS_URL = `${process.env.THREADS_API}/alerts.json`; t.after(() => { srv.closeAllConnections(); srv.close(); }); r({ st }); }));
}
const FILE = "data/story-12-30-harbor-pilot.json", KEY = "c".repeat(64);
function place(t, { on = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "th-test-")), root = path.join(dir, "root"), queue = path.join(dir, "queue");
  for (const d of [path.join(root, "cloud"), path.join(root, "data"), path.join(queue, "ledger")]) fs.mkdirSync(d, { recursive: true });
  if (on) fs.writeFileSync(path.join(root, "cloud", "threads.on"), JSON.stringify(on));
  fs.copyFileSync(path.join(ROOT, FILE), path.join(root, FILE));
  fs.writeFileSync(path.join(queue, "ledger", "posts.json"), JSON.stringify([{ date: "2027-01-05", data_file: FILE, practice: false, ig_media_id: "9" }]));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const alerts = [], saves = [], out = [], fixed = [], enc = path.join(queue, "state", "threads-token.enc");
  const go = async (mode, day = "2027-01-05", env = {}, save = (w) => saves.push(w)) => {
    const [a, b] = [console.log, console.error]; console.log = console.error = (...x) => out.push(x.join(" "));
    try { return await run({ mode, env: { THREADS_TOKEN: "FIRST-VALUE", THREADS_KEY: KEY, ...env }, root, queue, wait: async () => {}, saveQueue: save, alert: (x) => alerts.push(x), good: (re) => fixed.push(re), now: new Date(`${day}T03:10:00Z`) }); } finally { [console.log, console.error] = [a, b]; }
  };
  const book = () => JSON.parse(fs.readFileSync(path.join(queue, "ledger", "threads.json"), "utf8"));
  return { go, alerts, saves, out, fixed, book, token: () => open(fs.readFileSync(enc, "utf8"), KEY), raw: () => fs.readFileSync(enc, "utf8"), edit: (f) => { const b = book(); f(b); fs.writeFileSync(path.join(queue, "ledger", "threads.json"), JSON.stringify(b)); } };
}

test("스위치가 없으면 부르지 않고, 연결 값이 비면 알리기만 한다", async (t) => {
  const y = await fake(t), a = place(t, { on: null }), b = place(t);
  assert.deepEqual(await a.go("alert"), { off: true });
  assert.deepEqual(await b.go("alert", undefined, { THREADS_TOKEN: "" }), { failed: 1 });
  assert.equal(b.alerts.length, 1);
  assert.equal(y.st.calls.length, 0);
});
test("점심·저녁 한 번씩만 쓰고, 토큰은 어디에도 드러나지 않는다", async (t) => {
  const y = await fake(t), p = place(t);
  assert.deepEqual(await p.go("alert"), { posted: 1 });
  assert.deepEqual(await p.go("alert"), { posted: 0 });
  assert.deepEqual(await p.go("episode"), { posted: 1 });
  assert.deepEqual(await p.go("episode"), { posted: 0 });
  assert.equal(y.st.posts.length, 2);
  assert.equal(y.st.box.link_attachment, "https://cruise-allimi.vercel.app/v/harbor-pilot?src=threads-post&campaign=harbor-pilot");
  assert.equal(y.st.box.topic_tag, "크루즈여행");
  assert.deepEqual(p.book().map((l) => [l.kind, l.state, l.tries, l.thread_id]), [["alert", "done", 1, "p1"], ["episode", "done", 1, "p2"]]);
  // 다음 날 같은 일정·같은 편은 다시 쓰지 않는다
  assert.deepEqual(await p.go("alert", "2027-01-06"), { posted: 0 });
  assert.deepEqual(await p.go("episode", "2027-01-06"), { posted: 0 });
  assert.equal(p.token().token, "SECOND-VALUE");
  assert.ok(!/(FIRST|SECOND)-VALUE/.test(p.out.join("\n") + JSON.stringify(p.book()) + p.raw() + p.alerts.join()));
});
test("갓 받은 토큰은 아직 못 늘려도 그대로 쓰고, 7일마다 늘리며, 대표가 새로 넣으면 새것을 쓴다", async (t) => {
  const o = { young: true }, y = await fake(t, o), p = place(t);
  assert.deepEqual(await p.go("check"), { ok: true });
  assert.equal(p.token().token, "FIRST-VALUE");
  o.young = false;
  await p.go("check", "2027-01-06");
  assert.equal(p.token().token, "SECOND-VALUE");
  await p.go("check", "2027-01-10");
  assert.equal(y.st.refreshed, 1);
  await p.go("check", "2027-01-15");
  assert.equal(y.st.refreshed, 2);
  o.young = true;
  await p.go("check", "2027-01-16", { THREADS_TOKEN: "NEW-VALUE" });
  assert.equal(p.token().token, "NEW-VALUE");
});
test("올리자마자 끊겨도 다음번에 이미 올라간 것을 알아보고 또 쓰지 않는다", async (t) => {
  const y = await fake(t, { dropAfter: true }), p = place(t);
  assert.deepEqual(await p.go("alert"), { failed: 1 });
  assert.deepEqual(await p.go("alert"), { posted: 0 });
  assert.equal(y.st.posts.length, 1);
  assert.equal(p.book()[0].state, "done");
});
test("계속 안 되면 하루 두 번(시계가 부르는 만큼)에서 멈추고 한 번 알린다", async (t) => {
  const y = await fake(t, { refuse: true }), p = place(t);
  const slots = []; for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m++) slots.push(...jobsAt({ h, m, wd: "Tue" }, { th: true }).filter(([w]) => w === "cruise-threads.yml").map(([, i]) => i.mode));
  assert.deepEqual(["alert", "episode"].map((k) => slots.filter((x) => x === k).length), [MAX_TRIES, MAX_TRIES]);
  for (let i = 0; i < 5; i++) await p.go("alert");
  assert.equal(p.book()[0].tries, MAX_TRIES);
  assert.equal(p.alerts.length, 1);
  assert.equal(y.st.calls.filter((c) => c === "POST /v1.0/77/threads").length, MAX_TRIES);
});
test("연결이 끊기거나 다른 계정이면 글을 쓰지 않고 알린다", async (t) => {
  const p = place(t);
  let y = await fake(t, { revoked: true });
  assert.deepEqual(await p.go("alert"), { failed: 1 });
  assert.match(p.alerts[0], /set-threads\.mjs/);
  assert.ok(!p.out.join().includes("FIRST-VALUE"));
  y = await fake(t, { who: "someone_else" });
  assert.deepEqual(await p.go("alert"), { failed: 1 });
  assert.equal(y.st.posts.length, 0);
});
test("알릴 만한 일정이 없는 날은 조용히 쉰다", async (t) => {
  const y = await fake(t, { items: [item({ korea: false, near: false, port: "마이애미" })] }), p = place(t);
  assert.deepEqual(await p.go("alert"), { posted: 0 });
  assert.equal(p.alerts.length, 0);
  assert.equal(y.st.posts.length, 0);
});

// ─── 혼자 도는 동안 생길 수 있는 일(2026-12-26 다른 눈 검사에서 나온 것) ───
const two = () => [item(), drop({ korea: true, at: "2027-01-06" })];
test("마지막 번에 올라갔는데 답을 못 받아도, 다음 날 같은 글을 또 쓰지 않는다", async (t) => {
  const y = await fake(t, { dropAfter: true, items: two() }), p = place(t);
  assert.deepEqual(await p.go("alert"), { failed: 1 });
  assert.deepEqual(await p.go("alert", "2027-01-06"), { posted: 1 });
  assert.equal(y.st.posts.length, 2);
  assert.notEqual(y.st.posts[0].text, y.st.posts[1].text);
});
test("장부가 통째로 없어져도 이미 올라간 글은 또 쓰지 않는다", async (t) => {
  const y = await fake(t), p = place(t);
  assert.deepEqual(await p.go("alert"), { posted: 1 });
  p.edit((b) => b.splice(0));
  assert.deepEqual(await p.go("alert"), { posted: 0 });
  assert.equal(y.st.posts.length, 1);
  assert.equal(p.book()[0].state, "done");
});
test("첫 번에 잠깐 막히고 두 번째에 되면 알리지 않는다. 두 번 다 막히면 알린다", async (t) => {
  const o = { noList: true }, y = await fake(t, o), p = place(t), q = place(t);
  assert.deepEqual(await p.go("alert"), { failed: 1 });
  o.noList = false;
  assert.deepEqual(await p.go("alert"), { posted: 1 });
  assert.equal(p.alerts.length, 0);
  o.noList = true;
  await q.go("alert"); await q.go("alert");
  assert.equal(q.alerts.length, 1);
});
test("날마다 거절당하면 날마다 알릴 거리가 남고, 풀리면 올리고 알림을 닫는다", async (t) => {
  const o = { refuse: true, items: [item(), drop({ korea: true, at: "2027-01-08" })] }, y = await fake(t, o), p = place(t);
  for (const d of ["2027-01-05", "2027-01-06"]) for (let i = 0; i < 2; i++) await p.go("alert", d);
  assert.equal(p.alerts.length, 2);
  assert.deepEqual(p.book().map((l) => l.key), ["bbbb2222", "aaaa1111"]); // 거절당한 일정이 다음 날도 앞을 막지 않는다
  o.refuse = false;
  assert.deepEqual(await p.go("episode"), { posted: 1 });
  assert.ok(p.fixed.at(-1).test(p.alerts[0].split("\n")[0]));
});
test("장부를 저장하지 못하면 쓰지 않고 알린다. 올린 뒤에만 못 적으면 올라갔다고 알린다", async (t) => {
  const y = await fake(t), p = place(t), q = place(t), stop = () => { throw new Error("장부를 저장하지 못해 멈춤"); };
  assert.deepEqual(await p.go("alert", undefined, {}, stop), { failed: 1 });
  assert.equal(y.st.posts.length, 0);
  assert.match(p.alerts[0], /^스레드 장부를 저장하지 못했어요[^]*글은 올리지 않았어요/);
  let n = 0;
  assert.deepEqual(await q.go("alert", undefined, {}, (w) => { if (/올림|실패/.test(w)) stop(); n++; }), { failed: 1 });
  assert.equal(y.st.posts.length, 1);
  assert.match(q.alerts[0], /글은 올라갔어요/);
});
test("글 검사에 걸리는 일정은 건너뛰고 다음 것을 쓴다", async (t) => {
  const y = await fake(t, { items: [item({ ship: "역대급 특가 null" }), drop({ korea: true })] }), p = place(t);
  assert.deepEqual(await p.go("alert"), { posted: 1 });
  assert.match(y.st.posts[0].text, /밀레니엄/);
});
test("토큰을 한 번도 못 늘리면 끝나기 2주 전에 알린다", async (t) => {
  const y = await fake(t, { young: true }), p = place(t);
  await p.go("check"); await p.go("check", "2027-02-10");
  assert.equal(p.alerts.length, 0);
  await p.go("check", "2027-02-20");
  assert.match(p.alerts[0], /3월 5일쯤 끝나요/);
});
