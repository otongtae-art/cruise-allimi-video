// node --test cloud/youtube.test.mjs — 이 컴퓨터 안에 띄운 가짜 유튜브로만 돈다(실제 업로드 없음)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildMeta, hasPage, pageOf, pick, readSwitch, run, useUntil, videoBody, TITLE_MAX, DESC_MAX, MAX_TRIES } from "./youtube.mjs";
import { needsCredit } from "../kit/clipcredits.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const reserved = fs.readdirSync(path.join(ROOT, "reserve")).filter((f) => /^\d{4}.*\.json$/.test(f)).map((f) => read(`reserve/${f}`).data_file).filter((f) => fs.existsSync(path.join(ROOT, f)));

test("예약해 둔 편 전부: 제목·설명이 검사를 통과하고 편 주소와 영상 출처가 들어간다", () => {
  assert.ok(reserved.length >= 15);
  for (const f of reserved.filter((f) => f.includes("story-"))) {
    const d = read(f), m = buildMeta(d);
    assert.deepEqual(m.problems, [], f);
    assert.ok([...m.title].length <= TITLE_MAX && [...m.description].length <= DESC_MAX, f);
    assert.ok(hasPage(m.description, d.slug), f);
    assert.ok(!/[<>]|DM|보내\s*드|팔로우하고/.test(m.title + m.description), f);
    for (const c of (d.video?.credits || []).filter(needsCredit)) assert.ok(m.description.includes(c.url) && m.description.includes(c.author), `${f} ${c.url}`);
    assert.equal(m.synthetic, false);
  }
});
test("설명에 빠진 영상 출처는 저절로 붙고, 저작자를 모르면 올리지 않는다", () => {
  const d = { slug: "x", posts: { youtube_title: "제목 #크루즈", youtube_description: "배 길이는 316m예요." }, video: { credits: [{ title: "T", author: "A", url: "https://www.youtube.com/watch?v=1", license: "CC BY 3.0" }, { url: "u", license: "Pexels License" }] } };
  const m = buildMeta(d);
  assert.deepEqual(m.problems, []);
  assert.match(m.description, /영상 출처\(CC BY 3\.0[^\n]*\n- T \(A\) https:\/\/www\.youtube\.com\/watch\?v=1/);
  assert.ok(!m.description.includes("Pexels"));
  d.video.credits[0].author = "";
  assert.ok(buildMeta(d).problems.length);
  assert.ok(buildMeta({ slug: "y", posts: { youtube_title: "역대급 특가", youtube_description: "본문" } }).problems.some((p) => p.includes("센 말")));
  assert.equal(videoBody({ ...m, synthetic: true }, "public").status.containsSyntheticMedia, true);
});
test("편 주소는 이름이 비슷한 다른 편과 헷갈리지 않는다", () => {
  assert.ok(hasPage(`여기 ${pageOf("ship")}\n끝`, "ship"));
  assert.ok(!hasPage(pageOf("ship-wake"), "ship"));
});
test("고르기: 오늘 편 먼저, 밀린 편은 오래된 것부터, 떠난 일정·자동 편·이미 올린 편·세 번 실패한 편은 뺀다", () => {
  const p = (date, f, o = {}) => ({ date, data_file: f, release: "r", ig_media_id: "1", practice: false, prerendered: true, ...o });
  const posts = [p("2027-01-01", "a"), p("2027-01-02", "b"), p("2027-01-03", "gone"), p("2027-01-04", "auto", { prerendered: undefined }), p("2027-01-05", "c"), p("2026-12-30", "old"), p("2027-01-05", "c")];
  const dataOf = (f) => ({ sail_ref: { date: f === "gone" ? "2027-01-04" : "2027-06-01" } });
  const conf = { since: "2027-01-01", privacy: "public", per_day: 3 }, today = "2027-01-05";
  const names = (ledger, c = conf) => pick({ posts, ledger, conf: c, today, dataOf }).map((x) => x.data_file);
  assert.deepEqual(names([]), ["c", "a", "b"]);
  assert.deepEqual(names([], { ...conf, per_day: 1 }), ["c"]);
  assert.deepEqual(names([{ data_file: "c", state: "done", day: today }], { ...conf, per_day: 1 }), []);
  assert.deepEqual(names([{ data_file: "c", state: "done", day: today }, { data_file: "a", state: "failed", tries: MAX_TRIES }]), ["b"]);
  assert.deepEqual(names([{ data_file: "c", state: "done", day: today, test: true }], { ...conf, since: null }), ["c"]);
});

// ─── 가짜 유튜브 ───
const VIDEO = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(3e5, 7)]);
function fake(t, o = {}) {
  const st = { videos: [], covers: [], calls: [], got: Buffer.alloc(0), cut: o.cut || 0, processing: o.processing ?? 1 };
  const srv = http.createServer((q, s) => {
    const u = new URL(q.url, "http://x"), chunks = [];
    st.calls.push(`${q.method} ${u.pathname}`);
    const json = (code, j, h = {}) => { s.writeHead(code, { "content-type": "application/json", ...h }); s.end(JSON.stringify(j)); };
    const body = () => Buffer.concat(chunks);
    q.on("data", (c) => {
      chunks.push(c);
      // 올리는 도중 연결이 끊김: 받은 만큼만 남긴다
      if (u.pathname === "/session" && st.cut > 0 && body().length > 1e5 && !q.headers["content-range"]) { st.cut--; st.got = body().subarray(0, 1e5); q.socket.destroy(); }
    });
    q.on("error", () => {});
    q.on("end", () => {
      if (u.pathname === "/token") return o.revoked ? json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." }) : json(200, { access_token: "ACCESS-VALUE", expires_in: 3599 });
      if (q.headers.authorization !== "Bearer ACCESS-VALUE") return json(401, { error: { code: 401, message: "no auth" } });
      if (u.pathname === "/youtube/v3/channels") return o.down ? json(o.down, { error: { code: o.down, message: "API disabled", errors: [{ reason: "accessNotConfigured" }] } }) : json(200, { items: [{ id: o.channel || "UC-OURS", contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
      if (u.pathname === "/youtube/v3/playlistItems") return st.videos.length ? json(200, { items: st.videos.map((v) => ({ snippet: { description: v.snippet.description, resourceId: { videoId: v.id } } })) }) : json(404, { error: { code: 404, errors: [{ reason: "playlistNotFound" }] } });
      if (u.pathname === "/upload/youtube/v3/videos") {
        if (o.refuse) return json(o.refuse, { error: { code: o.refuse, message: "nope", errors: [{ reason: "backendError" }] } });
        st.meta = JSON.parse(body()); st.size = Number(q.headers["x-upload-content-length"]); st.got = Buffer.alloc(0);
        return json(200, {}, { location: `http://127.0.0.1:${srv.address().port}/session` });
      }
      if (u.pathname === "/session") {
        const r = q.headers["content-range"];
        if (r?.startsWith("bytes */")) { s.writeHead(308, st.got.length ? { range: `bytes=0-${st.got.length - 1}` } : {}); return s.end(); }
        st.got = r ? Buffer.concat([st.got.subarray(0, Number(/(\d+)-/.exec(r)[1])), body()]) : body();
        assert.equal(st.got.length, st.size);
        st.videos.push({ id: `vid${st.videos.length + 1}`, ...st.meta });
        return json(201, { id: st.videos.at(-1).id });
      }
      if (u.pathname === "/youtube/v3/videos") { const done = st.processing-- <= 0; return json(200, { items: [{ status: { privacyStatus: o.locked ? "private" : st.meta.status.privacyStatus, uploadStatus: "processed" }, processingDetails: { processingStatus: done ? "succeeded" : "processing" } }] }); }
      if (u.pathname === "/upload/youtube/v3/thumbnails/set") { st.covers.push(body().length); return json(200, {}); }
      json(404, {});
    });
  });
  return new Promise((r) => srv.listen(0, "127.0.0.1", () => { process.env.YT_API = `http://127.0.0.1:${srv.address().port}`; process.env.YT_TOKEN_URL = `${process.env.YT_API}/token`; t.after(() => { srv.closeAllConnections(); srv.close(); }); r({ st }); }));
}
const FILE = "data/story-12-30-harbor-pilot.json", SECRET = { YT_CLIENT_ID: "ID-VAL", YT_CLIENT_SECRET: "SEC-VAL", YT_REFRESH_TOKEN: "REF-VAL" };
function place(t, { on = { since: "2027-01-05", channel: "UC-OURS" }, ledger, date = "2027-01-05" } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yt-test-")), root = path.join(dir, "root"), queue = path.join(dir, "queue");
  for (const d of [path.join(root, "cloud"), path.join(root, "data"), path.join(queue, "ledger")]) fs.mkdirSync(d, { recursive: true });
  if (on) fs.writeFileSync(path.join(root, "cloud", "youtube.on"), JSON.stringify(on));
  fs.copyFileSync(path.join(ROOT, FILE), path.join(root, FILE));
  fs.writeFileSync(path.join(queue, "ledger", "posts.json"), JSON.stringify([{ date, data_file: FILE, release: "tag", practice: false, ig_media_id: "9", prerendered: true }]));
  if (ledger) fs.writeFileSync(path.join(queue, "ledger", "youtube.json"), JSON.stringify(ledger));
  const video = path.join(dir, "x-reels.mp4"), cover = path.join(dir, "reels-cover.jpg");
  fs.writeFileSync(video, VIDEO); fs.writeFileSync(cover, Buffer.alloc(2048, 1));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const alerts = [], saves = [], out = [], fixed = [];
  const go = async (o = {}) => {
    const [a, b] = [console.log, console.error]; console.log = console.error = (...x) => out.push(x.join(" "));
    try { return await run({ env: SECRET, root, queue, wait: async () => {}, download: () => ({ video, cover }), saveQueue: (w) => saves.push(w), alert: (t) => alerts.push(t), good: (re) => fixed.push(re), now: new Date("2027-01-05T11:30:00Z"), ...o }); } finally { [console.log, console.error] = [a, b]; }
  };
  return { go, alerts, saves, out, fixed, root, queue, video, cover, book: () => JSON.parse(fs.readFileSync(path.join(queue, "ledger", "youtube.json"), "utf8")), wipe: () => fs.rmSync(path.join(queue, "ledger", "youtube.json")) };
}

test("스위치가 없으면 아무것도 부르지 않고, 연결 값이 비면 알리기만 한다", async (t) => {
  const y = await fake(t), a = place(t, { on: null }), b = place(t);
  assert.deepEqual(await a.go(), { off: true });
  assert.deepEqual(await b.go({ env: {} }), { failed: 1 });
  assert.equal(b.alerts.length, 1);
  assert.equal(y.st.calls.length, 0);
});
test("한 편 올리기: 중간에 끊겨도 이어서, 표지까지. 다시 돌거나 장부가 없어져도 두 번 올리지 않는다", async (t) => {
  const y = await fake(t, { cut: 1 }), p = place(t);
  assert.deepEqual(await p.go(), { uploaded: 1, failed: 0 });
  assert.ok(y.st.got.equals(VIDEO));
  assert.equal(y.st.calls.filter((c) => c === "PUT /session").length, 3); // 끊김 → 어디까지 갔는지 묻기 → 나머지
  assert.equal(y.st.videos[0].status.privacyStatus, "public");
  assert.equal(y.st.videos[0].status.selfDeclaredMadeForKids, false);
  assert.deepEqual(y.st.covers, [2048]);
  const [row] = p.book();
  assert.deepEqual([row.state, row.day, row.video_id, row.cover, row.tries], ["done", "2027-01-05", "vid1", true, 1]);
  assert.match(p.saves[0], /올리는 중/); // 올리기 전에 먼저 적어 둔다
  assert.deepEqual(await p.go(), { uploaded: 0 });
  p.wipe();
  await p.go();
  assert.equal(y.st.videos.length, 1);
  assert.equal(p.book()[0].video_id, "vid1");
  assert.ok(!/ACCESS-VALUE|SEC-VAL|REF-VAL/.test(p.out.join("\n") + JSON.stringify(p.book()) + p.alerts.join()));
});
test("연결이 끊기면 알리고, 편의 실패 횟수로 세지 않는다", async (t) => {
  const y = await fake(t, { revoked: true }), p = place(t);
  assert.deepEqual(await p.go(), { uploaded: 0, failed: 1 });
  assert.match(p.alerts[0], /set-youtube\.mjs/);
  assert.equal(p.book()[0].tries, 0);
});
test("유튜브가 계속 거절하면 세 번에서 멈추고 한 번 알린다", async (t) => {
  const y = await fake(t, { refuse: 503 }), p = place(t);
  for (let i = 0; i < 5; i++) await p.go();
  assert.equal(p.book()[0].tries, MAX_TRIES);
  assert.equal(p.alerts.length, 1);
  assert.equal(y.st.calls.filter((c) => c.endsWith("/upload/youtube/v3/videos")).length, MAX_TRIES);
});
test("공개로 올렸는데 유튜브가 비공개로 바꾸면 알린다", async (t) => {
  const y = await fake(t, { locked: true }), p = place(t);
  await p.go();
  assert.match(p.alerts[0], /'private'/);
});
test("연결 시험은 스위치 없이도 '일부 공개'로 한 번, 진짜 장부와 섞이지 않는다", async (t) => {
  const y = await fake(t), p = place(t, { on: null });
  assert.deepEqual(await p.go({ test: true }), { uploaded: 1, failed: 0 });
  assert.equal(y.st.videos[0].status.privacyStatus, "unlisted");
  assert.match(y.st.videos[0].snippet.title, /^연결 시험/);
  assert.ok(!hasPage(y.st.videos[0].snippet.description, "harbor-pilot"));
  assert.equal(p.book()[0].test, true);
});
test("스위치 파일: 이상한 값은 안전한 값으로", () => {
  const f = path.join(os.tmpdir(), `yt-on-${process.pid}`);
  fs.writeFileSync(f, '{"since":"어제","privacy":"everyone","per_day":99}');
  assert.deepEqual(readSwitch(f), { since: null, channel: null, privacy: "public", per_day: 3 });
  fs.rmSync(f);
  assert.equal(readSwitch(f), null);
});

// ─── 혼자 도는 동안 생길 수 있는 일(2026-12-26 다른 눈 검사에서 나온 것) ───
test("스위치에 채널 번호가 없거나 다른 채널에 연결돼 있으면 올리지 않고 알린다", async (t) => {
  let y = await fake(t); const a = place(t, { on: { since: "2027-01-05" } });
  assert.deepEqual(await a.go(), { failed: 1 });
  assert.match(a.alerts[0], /채널 번호가 없어요/);
  assert.equal(y.st.calls.length, 0);
  y = await fake(t, { channel: "UC-OTHER" }); const b = place(t);
  assert.deepEqual(await b.go(), { uploaded: 0, failed: 1 });
  assert.equal(y.st.videos.length, 0);
  assert.match(b.alerts[0], /다른 채널/);
});
test("올리기 전에 유튜브가 계속 거절하면 세 번째에 알리고, 편의 실패로 세지 않는다. 풀리면 올리고 알림을 닫는다", async (t) => {
  const o = { down: 403 }, y = await fake(t, o), p = place(t);
  await p.go(); await p.go();
  assert.equal(p.alerts.length, 0);
  await p.go();
  assert.equal(p.alerts.length, 1);
  assert.match(p.alerts[0], /^유튜브 연결에서 막혀/);
  assert.equal(p.book()[0].tries, undefined);
  o.down = 0;
  assert.deepEqual(await p.go(), { uploaded: 1, failed: 0 });
  assert.ok(p.fixed.at(-1).test(p.alerts[0].split("\n")[0]));
  assert.equal(p.book()[0].fails, undefined);
});
test("파일을 못 받는 편은 세 번 뒤에 알리고 넘어간다(뒤의 편을 막지 않는다)", async (t) => {
  const y = await fake(t), p = place(t, { date: "2027-01-02", on: { since: "2027-01-01", channel: "UC-OURS" } });
  const next = "data/story-01-03-ship-wake.json"; fs.copyFileSync(path.join(ROOT, next), path.join(p.root, next));
  const f = path.join(p.queue, "ledger", "posts.json"); fs.writeFileSync(f, JSON.stringify([...JSON.parse(fs.readFileSync(f, "utf8")), { date: "2027-01-03", data_file: next, release: "tag2", practice: false, ig_media_id: "8", prerendered: true }]));
  const download = (tag) => { if (tag === "tag") throw new Error("release not found"); return { video: p.video, cover: p.cover }; };
  for (let i = 0; i < 3; i++) await p.go({ download });
  assert.equal(p.alerts.length, 1);
  assert.match(p.alerts[0], /harbor-pilot/);
  assert.deepEqual(await p.go({ download }), { uploaded: 1, failed: 0 });
  assert.equal(p.book().at(-1).data_file, next);
});
test("장부를 저장하지 못하면 올리지 않고 알린다", async (t) => {
  const y = await fake(t), p = place(t);
  assert.deepEqual(await p.go({ saveQueue: () => { throw new Error("장부를 저장하지 못해 멈춤"); } }), { uploaded: 0, failed: 1 });
  assert.equal(y.st.videos.length, 0);
  assert.match(p.alerts[0], /^유튜브 장부를 저장하지 못했어요/);
});
test("밀린 편: 예약 파일의 use_until 이나 마지막 출발일이 지났으면 올리지 않는다", () => {
  const until = useUntil(ROOT);
  assert.ok(until.size >= 3);
  const one = (f, today, data) => pick({ posts: [{ date: "2027-01-01", data_file: f, release: "r", ig_media_id: "1", prerendered: true }], ledger: [], conf: { since: "2027-01-01", per_day: 1 }, today, dataOf: () => data, until }).length;
  for (const [f, day] of until) { const later = new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10); assert.equal(one(f, day, read(f)), 1, f); assert.equal(one(f, later, read(f)), 0, f); }
  assert.equal(one("x", "2027-02-01", { sailings: [{ depart_date: "2027-01-10" }, { depart_date: "2027-01-31" }] }), 0);
  assert.equal(one("x", "2027-01-31", { sailings: [{ depart_date: "2027-01-10" }, { depart_date: "2027-01-31" }] }), 1);
});
test("올릴 편이 이레 넘게 없으면 알린다", async (t) => {
  const p = place(t, { ledger: [{ data_file: FILE, state: "done", day: "2027-01-05", video_id: "v" }] });
  await fake(t);
  await p.go({ now: new Date("2027-01-12T11:30:00Z") });
  assert.equal(p.alerts.length, 0);
  await p.go({ now: new Date("2027-01-13T11:30:00Z") });
  assert.match(p.alerts[0], /올릴 편이 7일 넘게 없어요/);
});
