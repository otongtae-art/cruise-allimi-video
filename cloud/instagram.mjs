// 인스타 릴스 실제 게시(2026-12-09, 대표 승인 — 인스타 세션 작성). cloud/run.mjs publish() 가 CRUISE_PUBLISH=1 일 때 부른다.
// 순서: 캡션 만들기·검사 → POST /{ig}/media (REELS, video_url, caption, share_to_feed) → 상태 FINISHED 까지 기다림 → POST /{ig}/media_publish
// 토큰 두 가지: EAA(페이스북 로그인) → graph.facebook.com, IG…(인스타 로그인) → graph.instagram.com. 토큰은 POST 본문으로만 보내고 찍지 않는다.
// 안전장치(run.mjs publish 쪽): 하루 1편, gate 통과(made)만, 같은 편 두 번 금지(ledger), 실패 3번(처음 + 재시도 2) 뒤 멈춤.
// 남기는 것: 게시물 id 만(queue ledger). 사람 정보는 받지도 남기지도 않는다.
import { BANNED, HYPE, EVIDENCE } from "../kit/gate.mjs";

export const API_VERSION = "v27.0";
export const BRAND_TAG = "#크루즈알리미";
// 캡션 끝 안내. 댓글 DM 이 켜진 편(card.dm !== false, write.mjs 가 정함)에만 붙는다 — 그래서 DM 약속을 해도 된다(2026-12-14 휴머나이즈)
export const COMMENT_CTA = "댓글에 '크루즈' 남기면 이 일정 정리 페이지를 DM으로 보내 드려요.";
// 기획안 v2(대표 12-18 승인 "ㅇㅇ 진행해", 릴스_기획안_v2_2026-12-18.md 1·6장): 12-24 게시분부터. 12-23 까지는 예전 모양 그대로
export const V2_FROM = "2026-12-24"; // 12-23 대장: 새 편을 12-24부터 당겨 올려 27 → 24
// 채널 컨셉 B "알리미 언니의 크루즈 알림"(대표 12-19 확정, 채널컨셉_기획_2026-12-19.md): 첫 줄 "띵! 크루즈 ○○ 알림, <훅>", 둘째 줄 "알림 전문은 댓글에 '크루즈'"
export const COMMENT_CTA_V2 = "👉 알림 전문은 댓글에 '크루즈' 남겨 주세요. 팔로우하면 DM으로 바로 와요";
export const COMMENT_CTA_ANY = "👉 알림 전문은 아무 댓글이나 남겨 주세요. 팔로우하면 DM으로 바로 와요"; // '아무 댓글' 시험 주(cloud/comment-any.on)
// 알림 종류 딱지(가격/출발/처음): 한국 항구에서 바로 타면 출발, 배·요금이 없는 꿀팁·안내 편은 처음, 나머지(가격·특가·추천)는 가격
const KOREA_PORTS = ["부산", "인천", "속초", "제주", "여수", "포항"];
// 정보 파일 alert_kind("가격"|"출발"|"처음")가 있으면 그 값을 쓴다(대장 12-22: 게시글·DM·홈페이지 딱지를 한 값으로). 다른 값·없으면 아래 규칙.
// "처음"은 영상 딱지(kit/allimi.mjs '처음 타요 알림')와 같은 글자로 "처음 타요"를 낸다
export const ALERT_KIND_FIXED = { 가격: "가격", 출발: "출발", 처음: "처음 타요" };
export function alertKind(data = {}) {
  if (Object.hasOwn(ALERT_KIND_FIXED, String(data.alert_kind ?? ""))) return ALERT_KIND_FIXED[data.alert_kind];
  const port = String(data.embark_port || data.sailings?.[0]?.embark_port || "");
  if (KOREA_PORTS.some((k) => port.startsWith(k))) return "출발";
  const hasFare = (data.fares || []).some((f) => f && f.amount != null);
  if (!hasFare && !data.ship && !(data.sailings || []).length) return "처음 타요";
  return "가격";
}
export const isStory = (data = {}) => data.brief?.story === true;
export const alertHead = (data) => `띵! 크루즈 ${alertKind(data)} 알림`;
const seoulDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const isV2 = (date) => String(date || seoulDate()) >= V2_FROM;
// 첫 화면 훅 문장(영상 첫 장면 use:"hook"). 없으면 null → 예전 첫 줄(posts.instagram_first_line)
// 정보 파일 posts.hook_line 이 있으면 그 문장이 먼저(제작 12-23: 영상 대사는 "이 배엔"이어도 게시글·DM 은 배 이름을 말하게)
export function hookLine(data = {}) {
  const own = typeof data.posts?.hook_line === "string" ? data.posts.hook_line.replace(/\s+/g, " ").trim() : "";
  if (own) return own.slice(0, 120);
  const sc = (data.video?.scenes || []).find((x) => x?.use === "hook") || data.video?.scenes?.[0];
  if (!sc) return null;
  // 화면 숫자가 '?!' 훅이면(예: 1인 약 50만 원?!) 큰 제목과 함께, 아니면 말하는 훅 문장(숫자만 떼면 뜻이 안 남는 편: '2만 원')
  const t = sc.num_title && /\?!$/.test(String(sc.num || "")) ? `${sc.num_title}, ${sc.num}` : String(sc.say || "").trim() || (sc.num_title && sc.num ? `${sc.num_title}, ${sc.num}` : "");
  return t ? t.replace(/\s+/g, " ").slice(0, 120) : null;
}
export const AFFILIATE_LINE = "[광고] 제휴 링크가 있으며, 이를 통해 예약하면 크루즈알리미가 수수료를 받습니다.";
const CAPTION_MAX = 2200;
const TAG_MIN = 3, TAG_MAX = 5;

export const apiBase = (token) => `https://graph.${String(token).startsWith("EAA") ? "facebook" : "instagram"}.com/${API_VERSION}`;

// 첫 줄 구체적 사실: 숫자, 또는 이 편의 배·선사·항구 이름
export function hasFact(line, data = {}) {
  if (/\d/.test(line)) return true;
  const names = [data.ship, data.line, data.embark_port, data.disembark_port].filter(Boolean).map(String);
  return names.some((n) => n && line.includes(n));
}

const normTag = (t) => {
  const s = String(t || "").trim().replace(/^#+/, "").replace(/\s+/g, "");
  return s ? `#${s}` : null;
};

// 이모지 줄머리 요약 카드(2026-12-16 대표 레퍼런스 릴스, 레퍼런스_릴스_2026-12-16.md 3장): 📅 날짜·항구 / ✔️ 기항지 / 💰 가격·조건.
// 정보 파일에 있는 칸만 쓴다(일정 최대 2개). 일정·요금이 없는 편(가이드·팁)은 빈 배열 → 카드 없이 예전과 같다.
const ymdDot = (v) => { const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}.${+m[2]}.${+m[3]}` : ""; };
const money = (f) => f.currency === "USD" ? `US$${Number(f.amount).toLocaleString("en-US")}` : f.currency === "KRW" ? `${Number(f.amount).toLocaleString("en-US")}원` : `${Number(f.amount).toLocaleString("en-US")} ${f.currency || ""}`.trim();
export function captionCard(data = {}, { v2 = false } = {}) {
  const top = typeof data.ship === "string" && data.depart_date ? [{ ship: data.ship, depart_date: data.depart_date, nights: data.nights, embark_port: data.embark_port, route: data.route, src: data.fares?.[0]?.source }] : [];
  const sailings = (Array.isArray(data.sailings) && data.sailings.length ? data.sailings : top).slice(0, 2);
  const fares = Array.isArray(data.fares) ? data.fares : [];
  const out = [];
  for (const s of sailings) {
    const lines = [];
    const when = [ymdDot(s.depart_date), s.embark_port ? `${s.embark_port} 출발` : "", s.nights ? `${s.nights}박` : ""].filter(Boolean).join(" ");
    if (v2) { if (when) lines.push(`📅 ${when}`); if (s.ship) lines.push(`🚢 ${s.ship}`); } // v2: 📅 날짜·항구 / 🚢 배 / ✔️ 기항지 / 💰
    else if (when) lines.push(`📅 ${sailings.length > 1 && s.ship ? `${s.ship} ` : ""}${when}`);
    const stops = Array.isArray(s.route) ? s.route.filter((x, i, a) => x && !((i === 0 || i === a.length - 1) && x === s.embark_port)) : [];
    if (stops.length) lines.push(`✔️ ${[...new Set(stops)].join(" · ")}`);
    const f = fares.find((x) => x.source === s.src && (!x.valid_for || x.valid_for === s.depart_date)) || (sailings.length === 1 ? fares[0] : null);
    if (f && f.amount != null) {
      // 선실 이름에 센 말('최저가 선실' 등)이 있으면 빼고 쓴다 — 캡션 검사(HYPE)에 걸리지 않게
      const cabin = f.cabin && !HYPE.some(([re]) => re.test(f.cabin)) ? f.cabin : "";
      const cond = [f.occupancy, cabin, f.tax_included == null ? "" : `세금 ${f.tax_included ? "포함" : "별도"}`, f.tip_included == null ? "" : `팁 ${f.tip_included ? "포함" : "별도"}`].filter(Boolean).join(", ");
      lines.push(`💰 ${f.per || "1인"} ${money(f)}${f.price_kind === "from" ? "부터" : ""}${cond ? ` (${cond})` : ""}`);
    }
    if (lines.length) out.push(...(out.length ? [""] : []), ...lines);
  }
  return out;
}

// 출처 문장 빼기(2026-12-16 대표 "게시글에서도 출처문장 빼고"): '○○ 기준(확인 날짜).' 문장(대리점·선사 이름 포함)과 '출처:' 줄.
// 환율 문장('원화는 1달러 …원(날짜) 기준.')과 💰 줄 조건(2인 1실·세금·팁)은 남긴다. write.mjs·손 편 파일 어느 쪽에서 와도 여기서 거른다
export function stripSources(text) {
  return String(text || "")
    .split("\n")
    .filter((l) => !/^\s*출처\s*[:：]/.test(l))
    .map((l) => l.replace(/(^|(?<=[.!?]\s)|(?<=,\s?))[^.!?\n]*기준\s*\(확인[^)]*\)\.?\s*/g, "").replace(/[,\s]+$/, "").replace(/^\s+/, ""))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// 선실 이름 쉬운 말(대장 12-17, 홈페이지와 같게): '인테리어(창 없는 방)'→'창 없는 방', 그 밖의 '인테리어(선실)'→'안쪽 방'. 정보 파일은 그대로
export const plainCabin = (t) => String(t || "").replace(/인테리어\s*\(\s*창\s*없는\s*방\s*\)/g, "창 없는 방").replace(/인테리어(\s*선실)?/g, "안쪽 방");

// 편 data → 캡션. 반환 { caption, problems[] } — problems 가 있으면 게시하지 않는다
// opts.date = 게시 날짜(KST, 없으면 오늘) → V2_FROM 부터 v2 모양. opts.any = '아무 댓글' 시험 주(안내 문구만 바뀜)
export function buildCaption(data, { date, any = false } = {}) {
  const p = data.posts || {};
  const problems = [];
  const v2 = isV2(date);
  const hk = v2 ? hookLine(data) : null; // 훅에 구체적 사실(숫자·배·항구)이 없으면 예전 첫 줄을 쓴다(콘텐츠_기준 첫 줄 사실)
  const fact = (hk && hasFact(hk, data) ? hk : "") || stripSources(p.instagram_first_line);
  const first = v2 && fact ? `${alertHead(data)}, ${fact}` : fact;
  const body = stripSources(p.instagram_caption);
  if (!first) problems.push("posts.instagram_first_line 없음");
  else if (!hasFact(first, data)) problems.push("첫 줄에 구체적 사실(배·날짜·항구·금액) 없음");
  if (!body) problems.push("posts.instagram_caption 없음");

  const tags = [];
  for (const t of [].concat(p.instagram_hashtags || [])) {
    const n = normTag(t);
    if (n && n !== BRAND_TAG && !tags.includes(n)) tags.push(n);
  }
  const hashtags = [...tags.slice(0, TAG_MAX - 1), BRAND_TAG];
  if (hashtags.length < TAG_MIN) problems.push(`해시태그 ${hashtags.length}개(${TAG_MIN}~${TAG_MAX}개 필요)`);

  const lines = [];
  if (data.affiliate?.url) lines.push(AFFILIATE_LINE);
  // '크루즈' 댓글 안내는 댓글 DM 이 켜진 편(card.dm !== false)에만 — DM 이 안 가는데 댓글을 부르면 답을 못 받는다(2026-12-14)
  // 2026-12-16 대장(레퍼런스 릴스): 첫 줄 사실 → 둘째 줄 댓글 '크루즈' 안내 → 이모지 요약 카드 → 본문 → 해시태그
  const card = captionCard(data, { v2 });
  const cta = v2 ? (any ? COMMENT_CTA_ANY : COMMENT_CTA_V2) : COMMENT_CTA;
  // 이야기 편(brief.story, 대장 12-23): 일정 칸은 이야기 배와 다른 배일 수 있어 첫 줄 바로 아래에 두면 같은 배처럼 읽힌다 →
  // 본문 뒤로 옮기고 머리에 '🔔 출발 알림'. 본문의 "출발 알림 하나: …" 줄은 칸과 겹치므로 뺀다(칸이 없으면 그대로 둠)
  if (isStory(data) && card.length) {
    const storyBody = body.split("\n").filter((l) => !/^\s*출발\s*알림\s*하나\s*[:：]/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    lines.push(first, ...(data.card?.dm === false ? [] : [cta]), "", storyBody, "", "🔔 출발 알림", ...card, "", hashtags.join(" "));
  } else lines.push(first, ...(data.card?.dm === false ? [] : [cta]), "", ...(card.length ? [...card, ""] : []), body, "", hashtags.join(" "));
  const caption = plainCabin(lines.join("\n"));

  problems.push(...checkCaption(caption, data));
  return { caption, hashtags, problems };
}

// gate 와 같은 금지 문구(4장)·센 훅(4-1장, 근거 없으면 금지)·링크·길이
export function checkCaption(caption, data = {}) {
  const problems = [];
  for (const b of BANNED) if (caption.includes(b)) problems.push(`금지 문구 '${b}'`);
  // 2026-12-16 대표 "약간의 과장은 있어야해 최저가와 같은 후킹": '최저가'는 그 일정의 '…부터' 값(가장 싼 방)이 정보 파일에 있으면 허용.
  // '역대급·역대 최저'·'제일 싸'·'내렸어요' 등은 그대로 가격 기록 근거(hook_evidence)가 있을 때만. '100% 보장·무조건'은 금지
  if (/100\s?%\s?보장|무조건/.test(caption)) problems.push("금지 문구 '100% 보장·무조건'");
  const hasFrom = (data.fares || []).some((f) => f && f.amount != null && (f.price_kind ?? "from") === "from");
  const hypeText = hasFrom ? caption.replace(/(?<!역대\s?)최저가/g, "") : caption;
  const ev = [].concat(data.video?.hook_evidence || []);
  for (const [re, kind] of HYPE) {
    if (!re.test(hypeText)) continue;
    const ok = ev.some((e) => e && e.kind === kind && EVIDENCE[kind]?.(e));
    if (!ok) problems.push(`센 말(${kind}) 근거 없음`);
  }
  if (/https?:\/\/|www\./i.test(caption)) problems.push("캡션에 링크(인스타 캡션 링크는 눌리지 않음)");
  // DM 약속은 정해 둔 끝 안내(COMMENT_CTA)로만 — 다른 곳에서 약속하면 막는다
  if (/DM\s*으로|DM\s*드(려|릴)|보내\s*드(려|릴)/.test([COMMENT_CTA, COMMENT_CTA_V2, COMMENT_CTA_ANY].reduce((t, c) => t.split(c).join(""), caption))) problems.push("DM 약속 문구");
  if (caption.length > CAPTION_MAX) problems.push(`캡션 ${caption.length}자(최대 ${CAPTION_MAX})`);
  return problems;
}

// 댓글 DM 문안 검사: 캡션과 같은 금지 문구·센 말, 이모지·길이(짧게)
export function checkDm(text) {
  const problems = [];
  for (const b of BANNED) if (text.includes(b)) problems.push(`금지 문구 '${b}'`);
  for (const [re, kind] of HYPE) if (re.test(text)) problems.push(`센 말(${kind})`);
  if (/\p{Extended_Pictographic}/u.test(text)) problems.push("이모지");
  if (text.length > 1000) problems.push(`DM ${text.length}자(인스타 DM 1000자 이하)`);
  return problems;
}

// ─── Meta 호출 ───
async function call(fetchFn, method, url, params) {
  const body = new URLSearchParams(params);
  const res = method === "GET"
    ? await fetchFn(`${url}?${body}`, { method })
    : await fetchFn(url, { method, body, headers: { "content-type": "application/x-www-form-urlencoded" } });
  let j = {};
  try { j = await res.json(); } catch {}
  if (!res.ok || j.error) {
    const e = j.error || {};
    const err = new Error(`Meta 오류 ${e.code ?? res.status}: ${String(e.message || "응답 없음").replace(/access_token=[^&\s]+/g, "access_token=***").slice(0, 200)}`);
    err.code = e.code;
    throw err;
  }
  return j;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 컨테이너 상태: FINISHED 면 끝, ERROR/EXPIRED 면 실패, IN_PROGRESS 면 기다림
export async function waitFinished({ fetchFn, base, token, container, tries = 40, everyMs = 10000, sleepFn = sleep }) {
  for (let i = 0; i < tries; i++) {
    const s = await call(fetchFn, "GET", `${base}/${container}`, { fields: "status_code,status", access_token: token });
    if (s.status_code === "FINISHED" || s.status_code === "PUBLISHED") return s.status_code;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`컨테이너 ${s.status_code}: ${String(s.status || "").slice(0, 120)}`);
    await sleepFn(everyMs);
  }
  throw new Error("컨테이너 처리 시간 초과(다음 실행에서 이어 봄)");
}

// 릴스 1편 게시. resume.container 가 있으면(지난 실행이 만든 것) 그것부터 확인한다.
// onContainer(id) 는 컨테이너 id 를 바로 기록하라고 부른다(재시도 때 같은 영상을 두 번 올리지 않게).
// 반환 { media_id, container }
// 릴스 음원(2026-12-14 대표: "배경음악은 항상 릴스 음원으로"): Instagram Audio API(GET /ig_audio)로 지금 뜨는 음악을 골라
// 게시할 때 audio_configuration 으로 붙인다. 음원 파일은 받지도 영상에 넣지도 않는다(인스타가 붙이는 방식, 제3자 사용이 허락된 곡만 나옴).
// 페이스북 로그인 토큰(EAA…)만 된다 — 인스타 로그인 토큰은 이 API 를 못 씀. 못 고르면 null → run.mjs 가 게시를 보류한다.
export const IG_AUDIO = { audio_volume: 30, video_volume: 100 }; // 목소리는 그대로, 음악은 배경으로
export async function pickTrendingAudio({ fetchFn = fetch, token, igUserId, minMs = 31000, skip = [] }) {
  if (!String(token).startsWith("EAA")) return { audio: null, why: "인스타 로그인 토큰이라 릴스 음원 API(ig_audio)를 쓸 수 없음 — 페이스북 로그인 토큰 필요" };
  const base = apiBase(token);
  const r = await call(fetchFn, "GET", `${base}/ig_audio`, { audio_type: "music", user_id: igUserId, access_token: token });
  // 실제 응답은 { audio: [...] }(2026-12-14 확인). 예전 가정 data 도 받는다
  const list = (r.audio || r.data || []).filter((a) => a.audio_id && !skip.includes(a.audio_id));
  const a = list.find((x) => !x.duration_in_ms || x.duration_in_ms >= minMs) || null;
  return a ? { audio: { audio_id: a.audio_id, title: a.title || "", artist: a.display_artist || "" }, why: "" } : { audio: null, why: `지금 뜨는 음악 ${list.length}곡 중 영상보다 긴 곡이 없음` };
}

export async function publishReel({ fetchFn = fetch, token, igUserId, videoUrl, coverUrl, caption, audioId = null, resume = {}, onContainer = () => {}, sleepFn }) {
  if (!token || !igUserId) throw new Error("INSTAGRAM_ACCESS_TOKEN·INSTAGRAM_USER_ID 없음");
  const base = apiBase(token);
  let container = resume.container || null;
  if (container) {
    try {
      const st = await waitFinished({ fetchFn, base, token, container, tries: 1, everyMs: 0, sleepFn });
      if (st === "PUBLISHED") return { media_id: null, container, already: true };
    } catch { container = null; } // 만료·오류·아직 처리 중 → 새로 만든다
  }
  if (!container) {
    const params = { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true", access_token: token };
    if (coverUrl) params.cover_url = coverUrl;
    if (audioId) params.audio_configuration = JSON.stringify({ audio_id: audioId, ...IG_AUDIO });
    container = (await call(fetchFn, "POST", `${base}/${igUserId}/media`, params)).id;
    if (!container) throw new Error("컨테이너 id 없음");
    onContainer(container);
  }
  await waitFinished({ fetchFn, base, token, container, sleepFn });
  const pub = await call(fetchFn, "POST", `${base}/${igUserId}/media_publish`, { creation_id: container, access_token: token });
  if (!pub.id) throw new Error("게시물 id 없음");
  return { media_id: pub.id, container };
}

// 릴리스 자산 이름 → 공개 내려받기 주소(공개 저장소)
export function assetUrls(repo, tag, names) {
  const reel = names.find((n) => /-reels\.mp4$/.test(n));
  const cover = names.find((n) => n === "reels-cover.jpg");
  const u = (n) => `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(n)}`;
  return { videoUrl: reel ? u(reel) : null, coverUrl: cover ? u(cover) : null };
}
