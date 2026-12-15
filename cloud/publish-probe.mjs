// 게시 리허설(2026-12-16 대장): 실제 게시 직전까지만 돌려 본다. media_publish 는 절대 부르지 않는다.
// 순서: 릴스 음원 고르기 → 이미 만든 릴스 영상으로 컨테이너 만들기(REELS) → FINISHED 까지 기다림 → 멈춤.
// 만든 컨테이너는 게시하지 않으면 24시간 뒤 인스타가 지운다. 토큰은 찍지 않는다.
import { execFileSync } from "node:child_process";
import { apiBase, pickTrendingAudio, assetUrls, waitFinished, IG_AUDIO } from "./instagram.mjs";
const token = process.env.INSTAGRAM_ACCESS_TOKEN, ig = process.env.INSTAGRAM_USER_ID;
const repo = process.env.GITHUB_REPOSITORY || "otongtae-art/cruise-allimi-video";
const tag = process.env.PROBE_TAG || execFileSync("gh", ["release", "list", "--repo", repo, "-L", "1", "--json", "tagName", "--jq", ".[0].tagName"], { encoding: "utf8" }).trim();
const names = execFileSync("gh", ["release", "view", tag, "--repo", repo, "--json", "assets", "--jq", ".assets[].name"], { encoding: "utf8" }).split("\n").filter(Boolean);
const { videoUrl, coverUrl } = assetUrls(repo, tag, names);
const base = apiBase(token);
const post = async (url, params) => (await fetch(url, { method: "POST", body: new URLSearchParams(params) })).json();
console.log(`리허설 영상: ${tag} · 영상 ${videoUrl ? "있음" : "없음"} · 표지 ${coverUrl ? "있음" : "없음"} · 토큰 ${String(token).startsWith("EAA") ? "EAA" : "IG"}`);
if (!videoUrl) { console.log("결과: 실패 — 릴리스에 릴스 영상 없음"); process.exit(1); }
const { audio, why } = await pickTrendingAudio({ token, igUserId: ig });
console.log(`릴스 음원: ${audio ? `골라짐(${audio.title})` : `못 고름 — ${why}`}`);
const params = { media_type: "REELS", video_url: videoUrl, caption: "리허설(게시 안 함)", share_to_feed: "true", access_token: token };
if (coverUrl) params.cover_url = coverUrl;
if (audio) params.audio_configuration = JSON.stringify({ audio_id: audio.audio_id, ...IG_AUDIO });
const c = await post(`${base}/${ig}/media`, params);
if (!c.id) { console.log(`결과: 실패 — 컨테이너 못 만듦: ${c.error ? `${c.error.code} ${c.error.message}` : JSON.stringify(c).slice(0, 200)}`); process.exit(1); }
console.log("컨테이너 만들어짐 — 인스타가 영상 처리 중");
try {
  const st = await waitFinished({ fetchFn: fetch, base, token, container: c.id, tries: 30, everyMs: 10000 });
  console.log(`결과: 성공 — 컨테이너 ${st}. 게시(media_publish)는 하지 않음. 24시간 뒤 자동 삭제.`);
} catch (e) { console.log(`결과: 실패 — ${e.message}`); process.exit(1); }
