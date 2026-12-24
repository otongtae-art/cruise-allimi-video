// node --test cloud/instagram.test.mjs — 가짜 Meta 로만 돈다(실제 게시 없음)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiBase, assetUrls, buildCaption as buildCaptionAt, hookLine, alertKind, captionCard, COMMENT_CTA_V2, COMMENT_CTA_ANY, V2_FROM, checkCaption, stripSources, plainCabin, publishReel, pickTrendingAudio, BRAND_TAG, COMMENT_CTA } from "./instagram.mjs";
// 예전 모양 시험은 v2 시작(12-24) 전 날짜로 고정 — 날짜가 지나도 깨지지 않게
const buildCaption = (d, o = {}) => buildCaptionAt(d, { date: "2026-12-20", ...o });

const EP_F = JSON.parse(readFileSync(new URL("../data/pick-diamond-princess-japan-2027-07.json", import.meta.url), "utf8"));
const base = () => ({
  ship: "다이아몬드 프린세스",
  posts: {
    instagram_first_line: "다이아몬드 프린세스 2027년 7월 2일 요코하마 출발 9박, 1인 US$1,249부터",
    instagram_caption: "하코다테·니가타·부산·나가사키·가고시마를 도는 9박. 2인 1실 1인 US$1,249부터(세금 포함, 팁 별도).",
    instagram_hashtags: ["크루즈", "#크루즈여행", "일본크루즈", "프린세스크루즈", "가족여행", "#크루즈알리미"],
  },
});

test("캡션: 사실 첫 줄 → 본문 → '정리본' 안내 → 해시태그 5개(마지막 #크루즈알리미)", () => {
  const { caption, hashtags, problems } = buildCaption(base());
  assert.deepEqual(problems, []);
  const lines = caption.split("\n");
  assert.match(lines[0], /^다이아몬드 프린세스 2027년/);
  assert.ok(caption.includes(COMMENT_CTA));
  assert.equal(hashtags.length, 5);
  assert.equal(hashtags.at(-1), BRAND_TAG);
  assert.equal(lines.at(-1), hashtags.join(" "));
});

test("ep-f 실제 정보 파일로 만든 캡션이 검사를 통과한다", () => {
  const { problems, caption } = buildCaption(EP_F);
  assert.deepEqual(problems, [], caption);
});

test("첫 줄에 사실이 없으면, 금지 문구가 있으면, 근거 없는 센 말이면 게시하지 않는다", () => {
  const d = base();
  d.posts.instagram_first_line = "부모님 모시고 첫 크루즈 알아보는 분";
  assert.ok(buildCaption(d).problems.some((p) => p.includes("첫 줄")));
  const d2 = base();
  d2.posts.instagram_caption += " 요금은 방마다 달라요.";
  assert.ok(buildCaption(d2).problems.some((p) => p.includes("금지 문구")));
  assert.ok(checkCaption("이 일정, 역대급 최저가예요", {}).some((p) => p.includes("근거 없음")));
  assert.ok(checkCaption("자세히는 https://x.com", {}).length);
  assert.ok(checkCaption("DM으로 보내 드려요", {}).length);
});

test("제휴 편은 [광고] 줄이 맨 위", () => {
  const d = { ...base(), affiliate: { url: "https://partner.example/x" } };
  assert.match(buildCaption(d).caption, /^\[광고\]/);
});

test("토큰 앞글자로 주소를 고른다(EAA → facebook, IG → instagram)", () => {
  assert.equal(apiBase("EAAxyz"), "https://graph.facebook.com/v27.0");
  assert.equal(apiBase("IGAAxyz"), "https://graph.instagram.com/v27.0");
});

test("릴리스 자산 → 공개 주소(-reels.mp4, reels-cover.jpg)", () => {
  const u = assetUrls("o/r", "cruise-2026-12-10-morning-r1-1", ["x.mp4", "x-reels.mp4", "reels-cover.jpg", "01.jpg"]);
  assert.equal(u.videoUrl, "https://github.com/o/r/releases/download/cruise-2026-12-10-morning-r1-1/x-reels.mp4");
  assert.ok(u.coverUrl.endsWith("/reels-cover.jpg"));
  assert.equal(assetUrls("o/r", "t", ["x.mp4"]).videoUrl, null);
});

function fakeMeta(statuses) {
  const calls = [];
  let n = 0;
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method, body: init.body ? Object.fromEntries(init.body) : null });
    let body = {};
    if (init.method === "POST" && url.endsWith("/media")) body = { id: "C1" };
    else if (init.method === "POST" && url.endsWith("/media_publish")) body = { id: "M9" };
    else if (init.method === "GET") body = { status_code: statuses[Math.min(n++, statuses.length - 1)] };
    return { ok: true, status: 200, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

test("게시: 컨테이너(REELS·share_to_feed) → FINISHED 기다림 → media_publish. 토큰은 POST 본문으로만", async () => {
  const f = fakeMeta(["IN_PROGRESS", "FINISHED"]);
  const seen = [];
  const r = await publishReel({ fetchFn: f, token: "EAAtok", igUserId: "178", videoUrl: "https://v/x-reels.mp4", coverUrl: "https://v/c.jpg", caption: "캡션", onContainer: (c) => seen.push(c), sleepFn: async () => {} });
  assert.deepEqual(r, { media_id: "M9", container: "C1" });
  assert.deepEqual(seen, ["C1"]);
  const create = f.calls[0];
  assert.equal(create.url, "https://graph.facebook.com/v27.0/178/media");
  assert.equal(create.body.media_type, "REELS");
  assert.equal(create.body.share_to_feed, "true");
  assert.equal(create.body.cover_url, "https://v/c.jpg");
  assert.ok(f.calls.filter((c) => c.method === "POST").every((c) => !c.url.includes("access_token")));
  assert.equal(f.calls.at(-1).url, "https://graph.facebook.com/v27.0/178/media_publish");
});

test("지난 실행의 컨테이너가 이미 PUBLISHED 면 다시 올리지 않는다", async () => {
  const f = fakeMeta(["PUBLISHED"]);
  const r = await publishReel({ fetchFn: f, token: "IGAAtok", igUserId: "178", videoUrl: "u", caption: "c", resume: { container: "C0" }, sleepFn: async () => {} });
  assert.equal(r.already, true);
  assert.equal(f.calls.filter((c) => c.method === "POST").length, 0);
});

test("컨테이너 ERROR 면 실패로 끝난다(오류 메시지에 토큰 없음)", async () => {
  const f = fakeMeta(["ERROR"]);
  await assert.rejects(publishReel({ fetchFn: f, token: "IGAAsecret", igUserId: "1", videoUrl: "u", caption: "c", sleepFn: async () => {} }),
    (e) => /ERROR/.test(e.message) && !e.message.includes("IGAAsecret"));
});

test("댓글 DM 을 끈 편(card.dm: false)은 '정리본' 안내를 캡션에 넣지 않는다", () => {
  const d = base(); d.card = { ...(d.card || {}), dm: false };
  const { caption, problems } = buildCaption(d);
  assert.deepEqual(problems, []);
  assert.ok(!caption.includes(COMMENT_CTA));
});

test("릴스 음원: 지금 뜨는 음악 중 영상보다 긴 첫 곡을 고르고, 게시 컨테이너에 audio_configuration 으로 붙인다", async () => {
  const calls = [];
  const fetchFn = async (url, opt = {}) => {
    const u = new URL(url); calls.push({ method: opt.method || "GET", path: u.pathname, body: opt.body ? String(opt.body) : "", q: u.search });
    const j = u.pathname.endsWith("/ig_audio") ? { audio: [{ audio_id: "1", title: "짧은 곡", duration_in_ms: 15000 }, { audio_id: "2", title: "긴 곡", display_artist: "가수", duration_in_ms: 60000 }] }
      : u.pathname.endsWith("/media") ? { id: "C1" } : u.pathname.endsWith("/media_publish") ? { id: "M1" } : { status_code: "FINISHED" };
    return { ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) };
  };
  const { audio } = await pickTrendingAudio({ fetchFn, token: "EAAx", igUserId: "9" });
  assert.equal(audio.audio_id, "2");
  const r = await publishReel({ fetchFn, token: "EAAx", igUserId: "9", videoUrl: "https://x/v.mp4", caption: "c", audioId: audio.audio_id, sleepFn: async () => {} });
  assert.equal(r.media_id, "M1");
  const create = calls.find((c) => c.method === "POST" && c.path.endsWith("/media"));
  assert.match(decodeURIComponent(create.body + create.q), /audio_configuration/);
  assert.match(decodeURIComponent(create.body + create.q), /"audio_id":"2"/);
});

test("릴스 음원: 인스타 로그인 토큰이면 고르지 않는다(ig_audio 는 페이스북 로그인 전용)", async () => {
  const { audio, why } = await pickTrendingAudio({ fetchFn: async () => { throw new Error("부르면 안 됨"); }, token: "IGAAx", igUserId: "9" });
  assert.equal(audio, null);
  assert.match(why, /페이스북 로그인/);
});

test("캡션 순서(2026-12-16): 첫 줄 사실 → 둘째 줄 '크루즈' 안내 → 📅·✔️·💰 카드(있는 칸만)", async () => {
  const { buildCaption: bc, captionCard: cc, COMMENT_CTA: cta } = await import("./instagram.mjs");
  const d = JSON.parse((await import("node:fs")).readFileSync(new URL("../data/pick-diamond-princess-japan-2027-07.json", import.meta.url), "utf8"));
  const { caption, problems } = bc(d, { date: "2026-12-23" }); // 예전 모양(V2_FROM 전)
  const L = caption.split("\n");
  assert.deepEqual(problems, []);
  assert.equal(L[1], cta);
  assert.ok(L[3].startsWith("📅 ") && L[4].startsWith("✔️ ") && L[5].startsWith("💰 "));
  assert.deepEqual(cc({ title: "가이드" }), []);
  assert.deepEqual(cc({ ship: "배", depart_date: "2027-01-02" }), ["📅 2027.1.2"]);
});

test("출처 문장은 캡션에서 빠지고 환율 문장·💰 조건은 남는다(2026-12-16 대표)", () => {
  const d = base();
  d.posts.instagram_caption = "MSC 벨리시마 1월 26일 출발, 원화로 1인 약 50만 원.\n\nMSC 공식 파트너(ICK) 기준(확인 2026.12.16). 원화는 1달러 1,341.55원(2026-12-15) 기준.\n출처: msc.com";
  const { caption } = buildCaption(d);
  assert.ok(!/기준\(확인|ICK|출처/.test(caption), caption);
  assert.match(caption, /원화는 1달러 1,341\.55원\(2026-12-15\) 기준\./);
  assert.equal(stripSources("…165만 원. 프린세스 크루즈 공식 홈페이지 기준(확인 2026.12.09)."), "…165만 원.");
});

test("최저가는 '…부터' 값이 있으면 허용, 역대급·역대 최저가·100% 보장·무조건은 막는다(2026-12-16 대표)", () => {
  const from = { fares: [{ amount: 369, price_kind: "from" }] };
  assert.deepEqual(checkCaption("부산 출발 4박 최저가 1인 약 50만 원 | MSC 벨리시마", from), []);
  assert.ok(checkCaption("부산 출발 4박 최저가 1인 약 50만 원", {}).some((p) => p.includes("근거 없음")));
  assert.ok(checkCaption("역대 최저가 1인 50만 원", from).some((p) => p.includes("근거 없음")));
  assert.ok(checkCaption("역대급 하락 1인 50만 원", from).some((p) => p.includes("근거 없음")));
  assert.ok(checkCaption("최저가 100% 보장", from).some((p) => p.includes("100% 보장")));
  assert.ok(checkCaption("무조건 이 배", from).some((p) => p.includes("무조건")));
});

test("선실 이름 쉬운 말: '인테리어(창 없는 방)'→'창 없는 방', 그 밖의 '인테리어'→'안쪽 방'(대장 12-17)", () => {
  assert.equal(plainCabin("2인 1실, 인테리어(창 없는 방), 세금 포함"), "2인 1실, 창 없는 방, 세금 포함");
  assert.equal(plainCabin("인테리어 선실 1인 US$539"), "안쪽 방 1인 US$539");
  assert.equal(plainCabin("인테리어 기준"), "안쪽 방 기준");
  const d = base();
  d.posts.instagram_caption += " 인테리어(창 없는 방) 기준.";
  assert.ok(!buildCaption(d).caption.includes("인테리어"));
});

test("기획안 v2(12-24 게시분부터): 첫 줄 영상 훅 · 둘째 줄 이모지+팔로우 댓글 안내 · 📅🚢✔️💰 · 해시태그 3~5", () => {
  const d = JSON.parse(readFileSync(new URL("../data/hand-busan-msc-bellissima-2027-01-26.json", import.meta.url), "utf8"));
  const old = buildCaptionAt(d, { date: "2026-12-23" });
  const { caption, problems, hashtags } = buildCaptionAt(d, { date: V2_FROM });
  assert.deepEqual(problems, [], caption);
  const ls = caption.split("\n");
  assert.equal(ls[0], `띵! 크루즈 출발 알림, ${hookLine(d)}`); // 컨셉 B(12-19): 부산 출발 → 출발 알림
  assert.match(ls[0], /\d/);
  assert.equal(ls[1], COMMENT_CTA_V2);
  assert.match(caption, /📅 .*\n🚢 .*\n✔️ .*\n💰 /);
  assert.ok(hashtags.length >= 3 && hashtags.length <= 5);
  assert.notEqual(old.caption.split("\n")[1], COMMENT_CTA_V2); // 12-23 까지는 예전 모양
  assert.equal(buildCaptionAt(d, { date: V2_FROM, any: true }).caption.split("\n")[1], COMMENT_CTA_ANY);
  assert.deepEqual(buildCaptionAt(d, { date: V2_FROM, any: true }).problems, []);
  assert.ok(!captionCard(d).some((l) => l.startsWith("🚢")));
});

test("컨셉 B 알림 종류 딱지: 한국 항구 출발=출발, 배·요금 없는 안내=처음, 나머지=가격", () => {
  assert.equal(alertKind({ ship: "MSC 벨리시마", embark_port: "부산", fares: [{ amount: 369 }] }), "출발");
  assert.equal(alertKind({ ship: "다이아몬드 프린세스", embark_port: "요코하마", fares: [{ amount: 1149 }] }), "가격");
  assert.equal(alertKind({ posts: {} }), "처음 타요");
});

test("정보 파일 alert_kind 가 있으면 그 값(가격/출발/처음), 잘못된 값·칸 없음은 규칙대로 — 게시글 첫 줄·DM 카드 같은 값(대장 12-22)", async () => {
  const { gateMessage } = await import("./comment-dm.mjs");
  const busan = { ship: "MSC 벨리시마", embark_port: "부산", fares: [{ amount: 369 }] }; // 규칙대로면 출발
  const cases = [[{ ...busan, alert_kind: "가격" }, "가격"], [{ ...busan, alert_kind: "출발" }, "출발"], [{ ...busan, alert_kind: "처음" }, "처음 타요"],
    [{ ...busan, alert_kind: "price" }, "출발"], [{ ...busan, alert_kind: "" }, "출발"], [{ ...busan, alert_kind: null }, "출발"], [busan, "출발"],
    [{ ship: "다이아몬드 프린세스", embark_port: "요코하마", fares: [{ amount: 1149 }], alert_kind: "출발" }, "출발"]];
  for (const [d, want] of cases) assert.equal(alertKind(d), want, JSON.stringify(d.alert_kind));
  const d = JSON.parse(readFileSync(new URL("../data/hand-busan-msc-bellissima-2027-01-26.json", import.meta.url), "utf8"));
  for (const k of ["가격", "출발", "처음"]) {
    const x = { ...d, alert_kind: k };
    const first = buildCaptionAt(x, { date: V2_FROM }).caption.split("\n")[0];
    const title = gateMessage(buildCaptionAt(x, { date: V2_FROM }).caption, "s", alertKind(x)).attachment.payload.elements[0].title;
    assert.ok(first.startsWith(`띵! 크루즈 ${alertKind(x)} 알림, `), first);
    assert.ok(title.startsWith(`[${alertKind(x)} 알림] `), title);
  }
});

test("이야기 편(brief.story): 일정 칸은 본문 뒤 '🔔 출발 알림' 아래로, 본문의 '출발 알림 하나:' 줄은 한 번만(대장 12-23) · 일반 편은 그대로", () => {
  const base = { ship: "MSC 벨리시마", fares: [], sailings: [{ ship: "마리너 오브 더 시즈", depart_date: "2027-05-11", nights: 7, embark_port: "바르셀로나", route: ["바르셀로나", "말라가", "바르셀로나"] }],
    posts: { instagram_first_line: "MSC 벨리시마는 폭 43m, 물에 잠긴 건 9m쯤", instagram_caption: "폭은 43m예요.\n출발 알림 하나: 5월 11일 바르셀로나에서 마리너 오브 더 시즈 7박이 떠나요.\n\n궁금하면 댓글에", instagram_hashtags: ["크루즈", "크루즈여행"] } };
  const story = { ...base, brief: { story: true } };
  const { caption, problems } = buildCaptionAt(story, { date: V2_FROM });
  assert.deepEqual(problems, [], caption);
  const ls = caption.split("\n");
  assert.ok(ls.indexOf("🔔 출발 알림") > ls.indexOf("폭은 43m예요."), caption);
  assert.equal(ls[ls.indexOf("🔔 출발 알림") + 1], "📅 2027.5.11 바르셀로나 출발 7박");
  assert.ok(!caption.includes("출발 알림 하나"), caption);
  assert.equal((caption.match(/마리너 오브 더 시즈/g) || []).length, 1);
  const plain = buildCaptionAt(base, { date: V2_FROM }).caption; // 이야기 편이 아니면 예전 순서(칸이 본문 위, 본문 그대로)
  assert.ok(!plain.includes("🔔 출발 알림") && plain.includes("출발 알림 하나") && plain.indexOf("📅") < plain.indexOf("폭은 43m"));
  const noCard = buildCaptionAt({ ...story, sailings: [] }, { date: V2_FROM }).caption; // 칸이 없으면 본문 줄을 지우지 않음
  assert.ok(noCard.includes("출발 알림 하나") && !noCard.includes("🔔"));
});

test("새 모양은 12-24 게시분부터, 12-23 은 예전 모양(대장 12-23)", () => {
  const d = JSON.parse(readFileSync(new URL("../data/hand-busan-msc-bellissima-2027-01-26.json", import.meta.url), "utf8"));
  assert.ok(!buildCaptionAt(d, { date: "2026-12-23" }).caption.startsWith("띵!"));
  assert.ok(buildCaptionAt(d, { date: "2026-12-24" }).caption.startsWith("띵!"));
});

test("posts.hook_line 이 있으면 게시글 첫 줄·DM 카드 제목이 그 문장, 없거나 비면 영상 훅 그대로(제작 12-23)", async () => {
  const { gateMessage } = await import("./comment-dm.mjs");
  const d = JSON.parse(readFileSync(new URL("../data/cutaway-middle-room-bellissima-2027-01-26.json", import.meta.url), "utf8"));
  const say = "MSC 벨리시마엔 방이 2,200개가 넘어요.";
  const x = { ...d, posts: { ...d.posts, hook_line: say } };
  const { caption, problems } = buildCaptionAt(x, { date: "2026-12-25" });
  assert.deepEqual(problems, []);
  assert.equal(caption.split("\n")[0], `띵! 크루즈 ${alertKind(x)} 알림, ${say}`);
  assert.equal(gateMessage(caption, "s", alertKind(x), true).attachment.payload.elements[0].title, `[${alertKind(x)} 알림] ${say}`);
  const { hook_line, ...rest } = d.posts;
  for (const posts of [rest, { ...rest, hook_line: "" }, { ...rest, hook_line: "  " }]) assert.equal(hookLine({ ...d, posts }), "이 배엔 방이 2,200개가 넘어요.");
});
