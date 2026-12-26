// 유튜브 쇼츠 자동 올리기(2026-12-26, 대표 "수익화 요소·시스템 개발 끝까지 전부 진행해"). 처음에는 꺼 둔다.
// 켜는 것: cloud/youtube.on 파일 + 비밀값 3개(YT_CLIENT_ID · YT_CLIENT_SECRET · YT_REFRESH_TOKEN, 대표가 set-youtube.mjs 로 직접 넣음).
//   youtube.on 내용(JSON): {"since":"2027-01-05","channel":"UC…","privacy":"public","per_day":1}
//   since = 이날 인스타에 올라간 편부터, channel = 우리 채널 번호(없거나 다른 채널에 연결돼 있으면 올리지 않고 알린다)
// 하는 일: 인스타에 올라간 편(ledger/posts.json)의 같은 영상(-reels.mp4 = 목소리·효과음만, 음악 없음)을 저녁에 올린다.
//   따로 도는 워크플로(cruise-youtube.yml)라 여기서 무슨 일이 나도 인스타 게시는 그대로다.
// 올리는 편: 우리가 직접 만들어 예약한 편(prerendered)만. 자동 편은 화면 사진·영상의 저작자 표시를 설명 글에 다 적을 수 없어 올리지 않는다.
// 두 번 올리지 않기: ledger/youtube.json(올리기 전에 '올리는 중'으로 먼저 저장) + 내 채널 최근 영상 설명에 이 편 주소가 있는지 확인.
// 멈춤: 같은 편 3번 실패면 그 편은 그만두고 알린다. 편을 올리기 전에(연결·채널 확인) 막힌 것은 편 탓으로 세지 않고, 세 번마다 알린다.
//   비밀값·토큰은 어디에도 찍지 않는다. 시청자 정보는 받지 않는다.
// 사용: node cloud/youtube.mjs          스위치가 꺼져 있으면 아무 일도 안 함
//       node cloud/youtube.mjs --test   스위치와 상관없이 마지막 편을 '일부 공개'로 한 번 올려 연결만 확인(장부에는 test 로만)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkCaption } from "./instagram.mjs";
import { needsCredit } from "../kit/clipcredits.mjs";
import { SITE, issues, pushQueue, readJson, realPost, seoulDay, sleep } from "./social.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const TITLE_MAX = 100, DESC_MAX = 5000, TAGS_MAX = 500, MAX_TRIES = 3;
const BRAND = "크루즈알리미", TRAVEL = "19"; // 유튜브 분류 19 = 여행
const API = () => process.env.YT_API || "https://www.googleapis.com";
const TOKEN_URL = () => process.env.YT_TOKEN_URL || "https://oauth2.googleapis.com/token";

// ─── 글 ───
export const pageOf = (slug) => `${SITE}/v/${slug}`;
export const hasPage = (text, slug) => new RegExp(`${pageOf(slug).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(String(text || ""));
const CREDIT_HEAD = /^\s*영상 출처/;
const creditLine = (c) => `- ${[c.title, c.author ? `(${c.author})` : ""].filter(Boolean).join(" ")} ${c.url}`;

// 정보 파일 → 제목·설명·꼬리표. problems 가 있으면 올리지 않는다
export function buildMeta(data = {}) {
  const p = data.posts || {}, problems = [];
  const clean = (t) => String(t || "").replace(/[<>]/g, "").trim();
  const title = clean(p.youtube_title);
  if (!title) problems.push("posts.youtube_title 없음");
  if ([...title].length > TITLE_MAX) problems.push(`제목 ${[...title].length}자(최대 ${TITLE_MAX})`);
  if (!data.slug) problems.push("slug 없음(정리 페이지 주소를 만들 수 없음)");
  const lines = clean(p.youtube_description).split("\n");
  const at = lines.findIndex((l) => CREDIT_HEAD.test(l));
  const body = (at < 0 ? lines : lines.slice(0, at)).join("\n").trim();
  let credits = at < 0 ? "" : lines.slice(at).join("\n").trim();
  if (!body) problems.push("posts.youtube_description 없음");
  // 저작자 표시가 조건인 영상 컷은 설명 글에 빠짐없이(CC BY)
  const missing = (data.video?.credits || []).filter(needsCredit).filter((c) => !credits.includes(c.url || "\0"));
  if (missing.some((c) => !c.url || !c.author)) problems.push("영상 컷 출처(저작자·주소)가 비어 있음");
  else if (missing.length) credits = [credits || `영상 출처(${missing[0].license}, 잘라서 색 보정·글자 얹음):`, ...missing.map(creditLine)].join("\n");
  problems.push(...checkCaption(`${title}\n${body}`, data).map((x) => `글 검사: ${x}`));

  const tagText = [...new Set([].concat(p.instagram_hashtags || []).map((t) => String(t).replace(/^#+/, "").replace(/\s+/g, "")).filter(Boolean))].filter((t) => t !== BRAND);
  // 영상 속 '댓글에 크루즈'는 인스타에서만 DM 이 간다 → 유튜브에서는 바로 볼 수 있는 주소를 맨 앞에 적는다
  const description = [body, "", "댓글 대신 여기서 바로 볼 수 있어요", pageOf(data.slug), "", [...tagText.slice(0, 2), BRAND].map((t) => `#${t}`).join(" "), ...(credits ? ["", credits] : [])].join("\n");
  if ([...description].length > DESC_MAX) problems.push(`설명 ${[...description].length}자(최대 ${DESC_MAX})`);
  const tags = [];
  for (const t of [BRAND, ...tagText, data.sail_ref?.ship, data.sail_ref?.port && `${data.sail_ref.port} 크루즈`].filter(Boolean)) {
    const size = [...tags, t].reduce((n, x) => n + x.length + (/\s/.test(x) ? 2 : 0) + 1, 0);
    if (!tags.includes(t) && size <= TAGS_MAX) tags.push(t);
  }
  return { title, description, tags, synthetic: data.video?.synthetic === true, problems };
}

// 유튜브에 보내는 칸. 실제처럼 보이는 AI 장면이 든 편(정보 파일 video.synthetic: true)만 '변형·합성 콘텐츠'로 알린다(유튜브 규칙: 그림·3D 만화와 본인 목소리 합성은 알릴 필요 없음)
export const videoBody = (meta, privacy) => ({
  snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: TRAVEL, defaultLanguage: "ko", defaultAudioLanguage: "ko" },
  status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, embeddable: true, license: "youtube", containsSyntheticMedia: meta.synthetic },
});

// ─── 유튜브 호출 ───
export class YtError extends Error { constructor(msg, extra = {}) { super(msg); Object.assign(this, extra); } }
async function fail(res, what) {
  let j = {};
  try { j = await res.json(); } catch {}
  const reason = j.error?.errors?.[0]?.reason || j.error?.status || (typeof j.error === "string" ? j.error : "") || "";
  const text = String(j.error?.message || j.error_description || "").replace(/<[^>]+>/g, "").replace(/ya29\.[\w-]+|1\/\/[\w-]+/g, "***").slice(0, 160);
  // 연결이 끊긴 것(대표가 다시 연결)과 잠깐 안 되는 것을 가른다
  return new YtError(`${what} 실패 ${res.status}${reason ? ` ${reason}` : ""}${text ? `: ${text}` : ""}`, { status: res.status, reason, reconnect: reason === "invalid_grant" || reason === "invalid_client" || res.status === 401 });
}
export async function accessToken({ clientId, clientSecret, refreshToken, fetchFn = fetch }) {
  const res = await fetchFn(TOKEN_URL(), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }) });
  if (!res.ok) throw await fail(res, "연결(토큰)");
  const t = (await res.json()).access_token;
  if (!t) throw new YtError("연결(토큰) 응답이 비어 있음");
  return t;
}
async function get(token, what, pathAndQuery, fetchFn = fetch) {
  const res = await fetchFn(`${API()}/youtube/v3/${pathAndQuery}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw await fail(res, what);
  return res.json();
}
// 내 채널 최근 영상 가운데 설명에 이 편 주소가 있는 것 → 영상 번호(없으면 null)
export async function findUploaded({ token, slug, channel, fetchFn = fetch }) {
  const ch = (await get(token, "내 채널 보기", "channels?part=contentDetails&mine=true", fetchFn)).items?.[0];
  if (!ch) throw new YtError("이 계정에 유튜브 채널이 없음", { reconnect: true });
  if (ch.id !== channel) throw new YtError("우리 채널이 아닌 다른 채널에 연결돼 있어 멈춤", { reconnect: true });
  let j;
  try { j = await get(token, "최근 영상 보기", `playlistItems?part=snippet&maxResults=50&playlistId=${ch.contentDetails.relatedPlaylists.uploads}`, fetchFn); }
  catch (e) { if (e.status === 404) return null; throw e; } // 영상이 하나도 없는 새 채널
  return j.items?.find((x) => hasPage(x.snippet?.description, slug))?.snippet?.resourceId?.videoId || null;
}
// 이어 올리기(resumable): 끊기면 어디까지 갔는지 묻고 그다음부터 보낸다
export async function upload({ token, bytes, body, notify = true, fetchFn = fetch, wait = sleep }) {
  const auth = { authorization: `Bearer ${token}` }, size = bytes.length;
  const start = await fetchFn(`${API()}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=${notify}`, {
    method: "POST", headers: { ...auth, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(size), "x-upload-content-type": "video/mp4" }, body: JSON.stringify(body) });
  if (!start.ok) throw await fail(start, "올리기 시작");
  const url = start.headers.get("location");
  if (!url) throw new YtError("올리기 주소를 못 받음");
  const send = (headers, part) => fetchFn(url, { method: "PUT", headers: { ...auth, "content-type": "video/mp4", ...headers }, ...(part ? { body: part } : {}) });
  let from = 0;
  for (let n = 0; n < 6; n++) {
    let res = null;
    try { res = await send(from ? { "content-range": `bytes ${from}-${size - 1}/${size}` } : {}, from ? bytes.subarray(from) : bytes); } catch {}
    if (res?.ok) return res.json();
    if (res && res.status < 500 && res.status !== 308) throw await fail(res, "올리기");
    await wait(2000 * 2 ** n);
    try { res = await send({ "content-range": `bytes */${size}` }); } catch { continue; }
    if (res.ok) return res.json();
    if (res.status === 308) { const r = /-(\d+)$/.exec(res.headers.get("range") || ""); from = r ? Number(r[1]) + 1 : 0; }
    else if (res.status < 500) throw await fail(res, "올리기(이어서)");
  }
  throw new YtError("올리다가 여섯 번 끊김");
}
// 처리(processing)가 끝날 때까지 기다렸다가 지금 상태를 돌려준다. 최대 분 수를 넘으면 그때까지의 상태
export async function waitReady({ token, id, minutes = 8, fetchFn = fetch, wait = sleep }) {
  let v = null;
  for (let n = 0; n <= minutes * 3; n++) {
    v = (await get(token, "영상 상태 보기", `videos?part=status,processingDetails&id=${id}`, fetchFn)).items?.[0] || null;
    const s = v?.processingDetails?.processingStatus;
    if (s && s !== "processing") break;
    await wait(20000);
  }
  return { privacy: v?.status?.privacyStatus || null, upload: v?.status?.uploadStatus || null, reject: v?.status?.rejectionReason || v?.status?.failureReason || null, processed: v?.processingDetails?.processingStatus === "succeeded" };
}
export async function setCover({ token, id, bytes, fetchFn = fetch }) {
  const res = await fetchFn(`${API()}/upload/youtube/v3/thumbnails/set?videoId=${id}&uploadType=media`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" }, body: bytes });
  if (!res.ok) throw await fail(res, "표지");
}

// ─── 무엇을 올릴까 ───
export function readSwitch(file) {
  if (!fs.existsSync(file)) return null;
  const j = readJson(file, {});
  return { since: /^\d{4}-\d{2}-\d{2}$/.test(j.since || "") ? j.since : null, channel: /^UC[\w-]+$/.test(j.channel || "") ? j.channel : null, privacy: ["public", "unlisted", "private"].includes(j.privacy) ? j.privacy : "public", per_day: Math.min(3, Math.max(1, Number(j.per_day) || 1)) };
}
// 밀린 편을 언제까지 올려도 되나: 예약 파일의 use_until(영상에 적힌 날짜가 지나는 날), 없으면 정보 파일에 적힌 마지막 출발일
export function useUntil(root) {
  const m = new Map();
  for (const dir of ["reserve", "reserve/ready"]) {
    let names = []; try { names = fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".json")); } catch {}
    for (const f of names) { const r = readJson(path.join(root, dir, f), {}); if (r?.data_file && r.use_until) m.set(r.data_file, r.use_until); }
  }
  return m;
}
const lastDay = (d, until) => until || [d?.sail_ref?.date, d?.depart_date, ...(d?.sailings || []).map((s) => s.depart_date)].filter(Boolean).sort().at(-1);
// 오늘 인스타에 올라간 편이 먼저, 그다음 밀린 편을 오래된 것부터. 떠난 일정이 붙은 밀린 편은 빼고, 같은 편은 한 번만
export function pick({ posts, ledger, conf, today, dataOf, until = new Map() }) {
  const done = ledger.filter((l) => l.state === "done" && !l.test);
  const left = conf.per_day - done.filter((l) => l.day === today).length;
  if (left <= 0) return [];
  const seen = new Set();
  return posts
    .filter((l) => realPost(l) && l.release && l.prerendered && l.date >= (conf.since || today) && l.date <= today)
    .filter((l) => !done.some((x) => x.data_file === l.data_file) && !(ledger.find((x) => !x.test && x.data_file === l.data_file)?.tries >= MAX_TRIES))
    .filter((l) => l.date === today || !(lastDay(dataOf(l.data_file), until.get(l.data_file)) < today))
    .sort((a, b) => (b.date === today) - (a.date === today) || a.date.localeCompare(b.date))
    .filter((l) => !seen.has(l.data_file) && seen.add(l.data_file))
    .slice(0, left);
}

// ─── 실행 ───
export async function run({ test = false, env = process.env, fetchFn = fetch, wait = sleep, root = ROOT, queue = process.env.CRUISE_QUEUE, download = ghDownload, saveQueue = () => {}, alert = () => {}, good = () => {}, now = new Date() } = {}) {
  const log = (...a) => console.log("[youtube]", ...a), today = seoulDay(now);
  const conf = readSwitch(path.join(root, "cloud", "youtube.on"));
  if (!conf && !test) { log("꺼져 있음(cloud/youtube.on 없음)"); return { off: true }; }
  const keys = { clientId: env.YT_CLIENT_ID, clientSecret: env.YT_CLIENT_SECRET, refreshToken: env.YT_REFRESH_TOKEN };
  if (Object.values(keys).some((v) => !v)) { alert("유튜브 연결 값이 비어 있어요(YT_CLIENT_ID · YT_CLIENT_SECRET · YT_REFRESH_TOKEN)."); return { failed: 1 }; }
  if (!test && !conf.channel) { alert("유튜브 연결에 우리 채널 번호가 없어요(cloud/youtube.on 의 channel)."); return { failed: 1 }; }
  const file = path.join(queue, "ledger", "youtube.json"), ledger = readJson(file, []);
  const save = async (why) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(ledger, null, 1) + "\n"); await saveQueue(why); };
  const dataOf = (f) => readJson(path.join(root, f), null) ?? readJson(path.join(queue, f), null);
  const posts = readJson(path.join(queue, "ledger", "posts.json"), []);
  const list = test ? posts.filter((l) => realPost(l) && l.release && l.prerendered).slice(-1) : pick({ posts, ledger, conf, today, dataOf, until: useUntil(root) });
  if (!list.length) {
    log("올릴 편 없음");
    const last = ledger.filter((l) => l.state === "done" && !l.test && l.day).map((l) => l.day).sort().at(-1) || conf?.since;
    if (last && Date.parse(today) - Date.parse(last) > IDLE * 864e5) alert(`유튜브에 올릴 편이 ${IDLE}일 넘게 없어요.\n예약해 둔 편이 떨어지면 유튜브는 쉬어요. 클로드에게 '크루즈릴스 만들어 줘'라고 말해 주세요.`);
    return { uploaded: 0 };
  }
  let uploaded = 0, failed = 0, token = null;
  for (const l of list) {
    let row = ledger.find((x) => x.data_file === l.data_file && !!x.test === test);
    if (!row) ledger.push((row = { data_file: l.data_file, release: l.release, ig_date: l.date, ...(test ? { test: true } : {}) }));
    const privacy = test ? "unlisted" : conf.privacy, tried = row.tries || 0;
    try {
      const data = dataOf(l.data_file);
      const meta = data ? buildMeta(data) : { problems: ["정보 파일을 읽을 수 없음"] };
      if (meta.problems.length) throw new YtError(meta.problems.join("; "), { stop: true });
      // 시험 영상에는 편 주소를 적지 않는다(주소로 '이미 올라간 편'을 가리므로)
      if (test) Object.assign(meta, { title: `연결 시험 ${meta.title}`.slice(0, TITLE_MAX), description: "연결 시험 영상이에요. 지워도 돼요." });
      token ??= await accessToken({ ...keys, fetchFn });
      // 지난번에 올리다 멈췄거나 장부가 없어졌어도 채널에 이미 있으면 다시 올리지 않는다
      const have = test ? null : await findUploaded({ token, slug: data.slug, channel: conf.channel, fetchFn });
      if (have) { Object.assign(row, { state: "done", day: row.day || today, video_id: have, note: "이미 올라가 있음" }); await save(`유튜브 확인 ${data.slug}`); log(`이미 있음: ${data.slug} → ${have}`); good(FIXED); continue; }
      row.tries = tried + 1; // 여기부터 막히면 이 편의 실패로 센다(파일을 못 받는 편이 뒤의 편을 영영 막지 않게)
      const got = await download(l.release);
      const bytes = fs.readFileSync(got.video);
      if (bytes.length < 1e5 || bytes.subarray(4, 8).toString("latin1") !== "ftyp") throw new YtError("릴스 영상 파일이 이상함", { stop: true });
      Object.assign(row, { state: "uploading", started_at: now.toISOString() });
      await save(`유튜브 올리는 중 ${data.slug}`);
      const v = await upload({ token, bytes, body: videoBody(meta, privacy), notify: !test, fetchFn, wait });
      Object.assign(row, { state: "done", day: today, video_id: v.id, posted_at: new Date().toISOString() });
      delete row.note; delete row.started_at; delete row.fails;
      await save(`유튜브 올림 ${data.slug}`);
      uploaded++;
      log(`올림: ${data.slug} → https://www.youtube.com/shorts/${v.id} (${privacy})`);
      good(FIXED);
      // 아래는 실패해도 올린 것은 그대로 둔다
      try {
        const st = await waitReady({ token, id: v.id, fetchFn, wait });
        Object.assign(row, { privacy: st.privacy || privacy });
        if (st.reject) alert(`유튜브가 '${meta.title}' 영상을 받아 주지 않았어요(${st.reject}).`);
        else if (st.privacy && st.privacy !== privacy) alert(`유튜브가 '${meta.title}' 영상을 '${st.privacy}'로 바꿔 두었어요. 유튜브 스튜디오에서 까닭을 확인해야 해요.`);
        if (got.cover && st.processed) { await setCover({ token, id: v.id, bytes: fs.readFileSync(got.cover), fetchFn }); row.cover = true; log("표지 넣음"); }
      } catch (e) { row.cover = false; log(`표지·상태 확인은 건너뜀: ${e.message}`); }
      await save(`유튜브 표지 ${data.slug}`);
    } catch (e) {
      failed++;
      const early = row.tries === undefined || row.tries === tried; // 편을 올리기 전에 막힘(연결·채널 확인)
      if (e.stop) row.tries = MAX_TRIES; else if (e.reconnect) row.tries = tried; // 연결이 끊긴 것은 편 탓이 아니다 → 다시 연결하면 이어서
      // 영상은 올라갔는데 그 뒤에 막힌 것이면 '올림'을 그대로 둔다
      Object.assign(row, { state: row.video_id ? "done" : "failed", note: String(e.message).slice(0, 200) });
      if (early && !e.stop && !e.reconnect) row.fails = (row.fails || 0) + 1;
      console.error(`[youtube] ${row.note}`);
      try { await save("유튜브 실패 기록"); } catch (x) {
        console.error(`[youtube] ${x.message}`);
        alert(`유튜브 장부를 저장하지 못했어요.\n까닭: ${row.note}\n${row.video_id ? "영상은 올라갔어요." : "영상은 올리지 않았어요."} 인스타 게시는 그대로예요.`);
        break; // 장부를 못 적으면 다음 편도 올리지 않는다
      }
      if (e.reconnect) { alert(`유튜브 연결이 끊겼어요. 클로드에게 '유튜브 다시 연결'이라고 말해 주세요(set-youtube.mjs 를 한 번 더 실행하면 이어져요).\n(${row.note})`); break; }
      if (early && !e.stop) { if (row.fails % MAX_TRIES === 0) alert(`유튜브 연결에서 막혀 올리지 못하고 있어요.\n까닭: ${row.note}\n인스타 게시는 그대로예요.`); break; }
      if (!row.video_id && row.tries >= MAX_TRIES) alert(`유튜브에 올리지 못한 편이 있어요: ${l.data_file}\n까닭: ${row.note}\n인스타 게시는 그대로예요.`);
    }
  }
  return { uploaded, failed };
}

const IDLE = 7, FIXED = /연결이 끊겼어요|연결에서 막혀|연결 값이 비어|채널 번호가 없어요|저장하지 못했어요|올릴 편이/; // 다시 올라가면 닫을 알림(편마다 다른 알림은 그대로 둔다)

// ─── 러너에서 쓰는 것 ───
export function ghDownload(tag) {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || ROOT, "yt-"));
  execFileSync("gh", ["release", "download", tag, "-R", process.env.GITHUB_REPOSITORY, "-p", "*-reels.mp4", "-p", "reels-cover.jpg", "-D", dir], { stdio: ["ignore", "ignore", "inherit"] });
  const names = fs.readdirSync(dir), video = names.find((n) => n.endsWith("-reels.mp4"));
  if (!video) throw new YtError(`릴리스 ${tag} 에 릴스 영상이 없음`, { stop: true });
  return { video: path.join(dir, video), cover: names.includes("reels-cover.jpg") ? path.join(dir, "reels-cover.jpg") : null };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const queue = process.env.CRUISE_QUEUE || path.join(ROOT, "queue");
  const r = await run({ test: process.argv.includes("--test"), queue, saveQueue: pushQueue(queue, ["ledger/youtube.json"]), ...issues("유튜브 올리기 확인 필요(크루즈알리미)") });
  if (r.failed) process.exit(1);
}
