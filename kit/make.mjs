// 크루즈로그 한 번에 만들기: 정보 파일 하나 → 영상 + 정리 카드
//   node kit/make.mjs <data.json> <편 폴더 이름> [--no-voice] [--no-render] [--no-cards] [--no-music] [--no-score]
// 순서: 사전 검사 → 장면 목록 → 목소리(대표 목소리, CosyVoice) → 다듬기(무음 자르기·1.15배·EQ·음량 맞춤)
//       → 받아 적어 대조(Whisper + 고유명사 목록, 어긋나면 다시 합성) → 배경 음악 합성(kit/bgm.mjs)
//       → 조립(효과음·음악 덕킹) → hyperframes check → 렌더 → 최종 음량 맞춤(-14 LUFS / -1 dBTP)
//       → 휴대폰용 압축 → 장면표(sheet.jpg) → 소리 점수(earshot critique, 깔려 있을 때만)
//       → 정리 카드 → 최종 검사 → manifest.json
// 이 스크립트는 아무것도 올리지 않는다. 결과물은 episodes/<편>/out/ 에만 생긴다.
import { path as toolPath } from "./paths.mjs"; // 맨 먼저: local-paths.json → process.env
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { buildReel } from "./kit.mjs";
import { photoOf, registerPhotos } from "./photos.mjs";
import { portPhotos } from "./portphoto.mjs";
import { recentNames } from "./assetledger.mjs";
import { videoGate, coverCheck } from "./vgate.mjs";
import { auditFrames } from "./frames.mjs";
import { plan, fareOk, capScenes } from "./templates.mjs";
import { toSpeech, normalizeKo } from "./konum.mjs";
import { buildCards } from "./cards.mjs";
import { buildCovers } from "./cover.mjs";
import { lintKo, textsOf } from "./lint-ko.mjs";
import { screenTexts } from "./screen-texts.mjs";
import { makeBgm } from "./bgm.mjs";
import { checkBrief } from "./brief.mjs";
import { measureAudio, masterAudio, contactSheet, EARSHOT, TARGET } from "./finish.mjs";

const KIT = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(KIT, "..");
const COSY_PY = toolPath("COSY_PY");
const HF = toolPath("HF_BIN");
if (!COSY_PY || !HF) { console.error("COSY_PY·HF_BIN 이 없어요 — 환경변수나 local-paths.json(kit/paths.mjs 참고)"); process.exit(1); }
const VOICE_DIR = process.env.CRUISE_VOICE_DIR || join(ROOT, "sources/voice"); // 러너: 암호 풀어 둔 임시 폴더
const VOICE = { wav: join(VOICE_DIR, "prompt.wav"), txt: join(VOICE_DIR, "prompt.txt") };
// 12-19 컨셉 B: 목소리 견본 폴더에 voice.json {"speed":1.3} 이 있으면 합성 때부터 그 빠르기로(알리미 목소리는 원래 느림). 견본과 같이 다닌다
// 12-19 대장 결정 4: CosyVoice-300M-SFT 한국어 여성 고정 화자(韩语女, 복제·견본 없음)는 CRUISE_VO_SFT=韩语女 일 때만.
//   시험 결과 받아 적기가 대본과 크게 달라(예: "알림 왔어요" → "알리마서로", "80만 원" → "애치만 원") 기본값으로는 켜지 않는다 — 대장 판단 대기
const VO_SFT = process.env.CRUISE_VO_SFT && process.env.CRUISE_VO_SFT !== "off" ? process.env.CRUISE_VO_SFT : "";
// 고정 화자 원래 빠르기는 약 4.6자/초 → 1.3배로 합성하면 5.6~5.9자/초(12-19 시험: 25자 4.21초)
const VOICE_CFG_RAW = (() => { try { return JSON.parse(readFileSync(join(VOICE_DIR, "voice.json"), "utf8")); } catch { return {}; } })();
const VOICE_CFG = VOICE_CFG_RAW;
const VO_SPEED = process.env.CRUISE_VO_SPEED || (VO_SFT ? 1.3 : VOICE_CFG.speed);
// 합성 빠르기: 정보 파일의 video.vo_speed(자동 고치기가 말이 너무 느릴 때 넣음)가 먼저. 바뀌면 목소리를 새로 합성한다
const synthSpeed = () => +(data.video?.vo_speed || VO_SPEED || 1);
// 2026-12-09 대표 선택(목소리 비교 A안): 배속 없이 1.0, 2~3줄 묶어 한 번에 합성. 길이는 대본을 줄여 맞춘다
const SPEED = 1.0, PASS = 0.9, RETRY = 2;

// 쓰지 않는 말(14-4, 14-9). 탑승한 것처럼 쓰는 1인칭도 막는다.
export const BANNED = [
  /마감\s*임박|곧\s*마감/, // 최저가는 12-16 대표 허용 → gate HYPE '최저 요금' 근거로 검사 /남은\s*객실/, /DM\s*으로\s*보내/, /디엠으로\s*보내/, /보내\s*드릴게요/,
  /(제가|저희가|직접)\s*(타|탔|타 ?봤|타봤|탑승)/, /타\s*봤(는데|어요|습니다)/, /다녀왔/, /탑승\s*후기/, /승선\s*후기/,
];
// cruise_line_kr_agent = 선사가 공식 파트너로 지정한 한국 판매사(DATA_FORMAT.md 1장). partner_basis 근거가 있어야 한다
const OFFICIAL_KINDS = ["cruise_line", "cruise_line_kr_agent", "port", "government"];
const DM_WORD = "'크루즈'"; // 2026-12-14 대표: 댓글 키워드 '정리본' → '크루즈'

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const T_START = Date.now();
const [dataPath, epName] = args.filter((a) => !a.startsWith("--"));
if (!dataPath || !epName) { console.error("사용: node kit/make.mjs <data.json> <편 폴더 이름> [--no-voice] [--no-render] [--no-cards]"); process.exit(2); }
const EP = join(ROOT, "episodes", epName);
const log = (...m) => console.log(`[make ${new Date().toTimeString().slice(0, 8)}]`, ...m);
const run = (cmd, a, opt = {}) => execFileSync(cmd, a, { stdio: opt.quiet ? "pipe" : "inherit", cwd: opt.cwd, env: opt.env, maxBuffer: 1 << 26 });

// ── 0. 정보 파일 읽기 + 사전 검사 ──
const data = JSON.parse(readFileSync(dataPath, "utf8"));
// 12-19 대장 "항구 줄이면 그 항구 사진 전체 화면 + 큰 글자": write.mjs 가 항구 장면에 place{ko,en} 를 남기면 그 항구 사진(위키미디어)을 찾아 붙인다.
//   30일 안에 쓴 사진·자동 고치기가 뺀 사진은 건너뛴다. 못 찾으면 그 장면은 다른 볼거리(배 사진·클립)로(templates)
if (data.video?.scenes?.some((s) => s.place?.en)) {
  const recent = (() => { try { return recentNames(); } catch { return new Set(); } })(), avoid = new Set(data.video.avoid_assets || []);
  const near = data.video.scenes.map((s) => s.place?.en).filter(Boolean), used = new Set();
  registerPhotos(data.video.port_photos);
  for (const s of data.video.scenes) {
    if (!s.place?.en) continue;
    if (s.photo && !avoid.has(s.photo.split("/").pop())) { used.add(s.photo.split("/").pop()); continue; }
    delete s.photo;
    const list = await portPhotos(s.place.en, s.place.ko, near).catch((e) => (log(`항구 사진 못 찾음(${s.place.en}): ${e.message}`), []));
    const q = list.find((x) => !avoid.has(x.file) && !recent.has(x.file) && !used.has(x.file));
    if (q) { registerPhotos([q]); s.photo = `photos/${q.file}`; used.add(q.file); (data.video.port_photos ||= []).some((x) => x.file === q.file) || data.video.port_photos.push(q); log(`항구 사진: ${s.place.ko} ← ${q.title} (${q.license})`); }
    else log(`항구 사진 없음: ${s.place.ko} — 다른 볼거리로`);
  }
}
if (data.video?.scenes?.length) data.video.scenes = capScenes(data.video.scenes, data); // 12-19: 장면 수 제한을 대본·말 속도·검사 모두에 같게(잘린 장면 글자가 말 속도에 들어가던 일)
const problems = [];
function precheck(d) {
  const out = [];
  if (d.schema_version !== 1) out.push("schema_version 이 1 이 아님");
  for (const k of ["id", "kind", "slug", "title", "summary", "status", "checked_at", "scope_note"]) if (!d[k]) out.push(`필수 칸 비어 있음: ${k}`);
  if (!d.sources?.length) out.push("출처가 없음");
  for (const s of d.sources || []) {
    if (!s.id || !s.name || !s.url || !s.checked_at) out.push(`출처 칸 부족: ${s.id || s.name}`);
    if (!/^https:\/\//.test(s.url || "")) out.push(`출처 주소가 https 가 아님: ${s.id}`);
    if (!OFFICIAL_KINDS.includes(s.official_kind)) out.push(`공식 출처 종류가 아님(${s.official_kind}): ${s.id}`);
    if (s.official_kind === "cruise_line_kr_agent") {
      const pb = s.partner_basis || {};
      const miss = ["url", "partner", "operator_evidence", "checked_at"].filter((k) => !pb[k]);
      if (miss.length) out.push(`선사 지정 한국 판매사 근거 칸 부족(${miss.join(", ")}): ${s.id}`);
    }
  }
  if (d.card?.dm !== false && d.card?.last_line && !d.card.last_line.includes(DM_WORD)) out.push(`DM 을 켠 편인데 card.last_line 에 '${DM_WORD}'이 없음`);
  // 읽기용 문장(sayTts)이 따로 있으면 say 와 같은 말이어야 한다 — 대본을 고치고 sayTts 를 안 고치면 옛 대본을 읽는다(2026-12-03 실제로 있었음)
  (d.video?.scenes || []).forEach((sc, i) => {
    if (!sc.sayTts || !sc.say) return;
    const bi = (t) => { const s = normalizeKo(toSpeech(t)).replace(/\s/g, ""); const o = new Set(); for (let k = 0; k < s.length - 1; k++) o.add(s.slice(k, k + 2)); return o; };
    const a = bi(sc.say), b = bi(sc.sayTts); let n = 0; for (const x of a) if (b.has(x)) n++;
    if ((2 * n) / (a.size + b.size || 1) < 0.75) out.push(`scenes[${i}].sayTts 가 say 와 다름(옛 대본?) — sayTts 를 지우거나 고칠 것`);
  });
  const ids = new Set((d.sources || []).map((s) => s.id));
  JSON.stringify(d, (k, v) => { if ((k === "src" || k === "source") && typeof v === "string" && !ids.has(v)) out.push(`없는 출처를 가리킴: ${v}`); return v; });
  for (const f of d.fares || []) if (f.amount != null && !fareOk(f)) out.push(`요금 조건 칸 부족 → 금액을 화면에 내지 않음(${f.cabin || "?"})`);
  return out;
}
problems.push(...precheck(data));
const hard = problems.filter((p) => !p.startsWith("요금 조건"));
if (hard.length) { console.error("사전 검사에서 멈춤:\n - " + hard.join("\n - ")); process.exit(1); }
// 대본 말투 검사(AI 티, kit/lint-ko.mjs) — 걸리면 이 편은 보류하고 만들지 않는다(2026-12-02 대표 지시)
// 끝 안내(목소리로 읽는 한 줄)도 같이 검사. 정리본 편은 '정리본' 낱말이 꼭 있어야 한다
const plan0 = plan(data);
const lint = lintKo([...textsOf(data), { where: "끝 안내(유튜브)", text: plan0.endSay, kind: "say" }, ...(flag("--no-reels") ? [] : [{ where: "끝 안내(릴스)", text: plan0.lastSay, kind: "say" }])]);
if (data.card?.dm !== false && !flag("--no-reels") && !plan0.lastSay.includes(DM_WORD)) { console.error(`릴스 끝 안내 목소리(card.last_say)에 '${DM_WORD}'이 없음`); process.exit(1); }
// 화면 글자 전부(표·상자·이름표·끝 화면 포함)도 같은 검사(2026-12-03 대장 검토 B-4: 업계 용어·딱딱한 말끝은 화면에서도 보류)
const lintScreen = lintKo(screenTexts(data, { reels: !flag("--no-reels") }));
if (lintScreen.hold) { console.error("화면 글자 말투 검사에서 보류:\n - " + lintScreen.holdReasons.join("\n - ") + "\n(자세히: node kit/screen-texts.mjs " + dataPath + ")"); process.exit(1); }
// 콘텐츠 기준(2026-12-07, 콘텐츠_기준.md): 기획표·사실 3개·장면마다 구체적 사실·훅 약속 — 걸리면 보류
const briefProblems = checkBrief(data, { file: dataPath });
if (briefProblems.length) { console.error("콘텐츠 기준 검사에서 보류:\n - " + briefProblems.join("\n - ") + "\n(자세히: node kit/brief.mjs " + dataPath + ")"); process.exit(1); }
if (lint.hold) { console.error("대본 말투 검사에서 보류:\n - " + lint.holdReasons.join("\n - ") + "\n(자세히: node kit/lint-ko.mjs " + dataPath + ")"); process.exit(1); }

function bannedIn(texts) {
  const hits = [];
  for (const t of texts) for (const re of BANNED) if (re.test(t)) hits.push(`${re} ← "${t}"`);
  return hits;
}

// ── 1. 편 폴더 준비 ──
mkdirSync(join(EP, "assets/clips"), { recursive: true });
mkdirSync(join(EP, "out"), { recursive: true });
copyFileSync(dataPath, join(EP, "data.json"));
writeFileSync(join(EP, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }, null, 2));
writeFileSync(join(EP, "package.json"), JSON.stringify({ name: `cruiselog-${epName}`, private: true, type: "module" }, null, 2));
writeFileSync(join(EP, "meta.json"), JSON.stringify({ id: `cruiselog-${epName}`, name: `cruiselog-${epName}`, createdAt: new Date().toISOString() }, null, 2));

// 장면 목록을 만들고(매번 새로), 쓰는 자료화면을 복사하고, 읽기용 문장을 붙인다
// HDR(HLG·PQ) 영상이 하나라도 있으면 렌더가 'HDR 겹치기' 방식으로 바뀌어 10배 넘게 느려진다 → 미리 SDR 로 바꿔 둘 것
const hdrChecked = new Set();
function noHdr(f) {
  if (hdrChecked.has(f)) return;
  const t = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", f]).toString().trim();
  if (/arib-std-b67|smpte2084/.test(t)) throw new Error(`HDR 자료화면(${t}): ${f} — ffmpeg zscale+tonemap 으로 SDR 변환 후 쓸 것(archive/hdr-orig 참고)`);
  hdrChecked.add(f);
}
function beatsNow() {
  const p = plan(data);
  // 실제로 쓸 파일을 검사한다(러너에는 원본 sources/pexels 가 없고 색 맞춘 판만 있다)
  for (const b of p.beats) for (const c of [b.clip, ...(b.broll || [])].filter(Boolean)) {
    const f = ["sources/pexels-graded", "sources/pexels-bg-graded", "sources/pexels-bg", "sources/pexels"].map((d) => join(ROOT, d, basename(c))).find((x) => existsSync(x));
    if (f) noHdr(f);
  }
  for (const b of p.beats) {
    if (b.clip) {
      // 색 맞춘 판(kit/grade.mjs, 2026-12-05)이 있으면 그것을, 매번 덮어쓴다
      const name = basename(b.clip), graded = join(ROOT, "sources/pexels-graded", name), src = existsSync(graded) ? graded : join(ROOT, "sources/pexels", name);
      if (!existsSync(src)) throw new Error(`자료화면이 없음: ${src}`);
      copyFileSync(src, join(EP, "assets/clips", name));
    }
    for (const c of [...(b.broll || []), ...(b.reuse || []).map((r) => r.clip)]) {
      // 배경 조각은 미리 4.2초로 잘라 둔 가벼운 파일(sources/pexels-bg, 원본 0.4초부터)을 쓴다 — 원본 그대로면 렌더가 10분 넘게 걸림
      const name = basename(c), gl = join(ROOT, "sources/pexels-bg-graded", name), lite = join(ROOT, "sources/pexels-bg", name), src = existsSync(gl) ? gl : existsSync(lite) ? lite : join(ROOT, "sources/pexels", name);
      if (!existsSync(src)) throw new Error(`자료화면이 없음: ${src}`);
      mkdirSync(join(EP, "assets/bg"), { recursive: true }); copyFileSync(src, join(EP, "assets/bg", name));
    }
    if (b.photo) { // 12-16 위키미디어 사진(kit/photos.mjs) — 러너에는 비공개 저장소 tar 의 photos/ 로 들어옴
      const src = join(ROOT, "sources", b.photo);
      const pm = photoOf(b.photo);
      if (!existsSync(src) && pm?.url) { // 12-19 항구 사진은 저장소·tar 에 없고 위키미디어에서 바로 받는다(키 없음)
        mkdirSync(dirname(src), { recursive: true });
        const raw = src + ".raw";
        execFileSync("curl", ["-sfL", "--retry", "3", "-A", "cruise-allimi-video/1.0", "-o", raw, pm.url]);
        execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-vf", "scale=-2:2200", "-q:v", "3", src]);
        rmSync(raw, { force: true });
      }
      if (!existsSync(src)) throw new Error(`사진이 없음: ${src}`);
      mkdirSync(join(EP, "assets/bg"), { recursive: true }); copyFileSync(src, join(EP, "assets/bg", basename(b.photo)));
    }
    if (b.img) {
      const src = join(ROOT, "sources", b.img);
      if (!existsSync(src)) throw new Error(`사진이 없음: ${src}`);
      const name = basename(b.img);
      copyFileSync(src, join(EP, "assets", name));
      b.img = name;
    }
    if (b.say) b.sayTts = b._sayTts || toSpeech(b.say);
  }
  // 데이터에 sayTts 가 따로 있으면 그것을 쓴다
  (data.video?.scenes || []).forEach((sc, i) => { if (sc.sayTts && p.beats[i]) p.beats[i].sayTts = sc.sayTts; });
  return p;
}
const endVoScript = (p) => ({ "end-yt": toSpeech(p.endSay), ...(flag("--no-reels") ? {} : { "end-reels": toSpeech(p.lastSay) }) });
function assemble(endLine) {
  const p = beatsNow();
  // 끝 안내 목소리: 두 판의 문장을 다 vo-script 에 넣어 한 번에 합성하고, 판마다 맞는 것을 깐다(2026-12-03)
  const reels = !!endLine && endLine === p.lastLine;
  const r = buildReel({ voPad: +(data.video?.vo_pad ?? 0.32), beatMin: +(data.video?.beat_min ?? 1.7), beats: p.beats, style: data.video?.style || "neon", endLine: endLine || p.endLine, out: EP, meta: `크루즈알리미 ${data.id}`, headline: p.headline,
    extraVo: endVoScript(p), endVo: reels ? "end-reels" : "end-yt", noBreak: rawNames(data), badge: p.badge, design: p.design, font: p.font, bodyFont: p.bodyFont, layout: p.layout });
  return { p, r };
}

let { p, r } = assemble();
// 줄바꿈 자동 검사(2026-12-03 대장 검토 A-3): 첫 조립에서 걸리면 목소리 만들기 전에 보류. 결과는 manifest 에
function holdWrap(wr, label) {
  console.error(`줄바꿈 검사에서 보류(${label}) — 문제 ${wr.issues.length}건:\n - ` + wr.issues.map((x) => `(${x.rule}) ${x.where}: ${x.msg}${x.lines?.length ? " | " + x.lines.join(" / ") : ""}`).join("\n - "));
  mkdirSync(join(EP, "out"), { recursive: true });
  writeFileSync(join(EP, "out", "manifest.json"), JSON.stringify({ made_at: new Date().toISOString(), data_id: data.id, hold: true, hold_reason: "줄바꿈 검사", wrap: { [label]: wr } }, null, 1));
  process.exit(1);
}
if (!r.wrap.pass) holdWrap(r.wrap, "첫 조립");
log(`장면 ${p.beats.length}개(틀: ${p.template}), 첫 조립 ${r.total}초`);

// ── 2. 목소리 → 다듬기 → 받아 적어 대조 ──
const voScript = JSON.parse(readFileSync(join(EP, "vo-script.json"), "utf8"));
const sayOf = { ...Object.fromEntries(r.beats.filter((b) => b.say).map((b) => [b.id, b.say])), "end-yt": p.endSay, ...(flag("--no-reels") ? {} : { "end-reels": p.lastSay }) };
const voReport = {};
function lev(a, b) {
  const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const sim = (a, b) => { const x = normalizeKo(a), y = normalizeKo(b); return 1 - lev(x, y) / Math.max(1, x.length, y.length); };
// 숫자 대조: Whisper 가 숫자로 받아 적은 값이 대본에 없으면 유사도와 상관없이 미통과.
// (2026-12-02: "5월 10일"을 "5월 11일"로 읽었는데 유사도 0.95 로 통과한 일이 있었다)
const NATIVE = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 스무: 20, 스물: 20 };
function numbersOf(text) {
  const s = new Set();
  for (const m of String(text || "").match(/\d[\d,.]*/g) || []) { const v = m.replace(/,/g, "").replace(/\.$/, ""); s.add(String(+v)); v.split(".").forEach((x) => x && s.add(String(+x))); }
  for (const m of String(text || "").matchAll(/(한|하나|두|둘|세|셋|네|넷|다섯|여섯|일곱|여덟|아홉|열|스무|스물)\s*(시|척|대|개|명|편|가지|번|곳|박|살)/g)) s.add(String(NATIVE[m[1]]));
  // 받아 적기 쪽과 같게 "181만 원"·"17만 1598" 은 한 수로도 넣는다(2026-12-09: "181만원" 을 1810000 으로 합쳐 맞는 목소리를 떨어뜨림)
  for (const m of String(text || "").matchAll(/(\d[\d,]*)\s*만\s*(\d{1,4})?/g)) s.add(String(+m[1].replace(/,/g, "") * 10000 + (+m[2] || 0)));
  return s;
}
function numberMismatch(script, heard) {
  const want = numbersOf(script);
  // "17만 1598" 처럼 만 단위로 받아 적은 것은 한 수로 합친다
  // "891 달러"를 "890일 달러"처럼 끝자리를 한글 숫자로 받아 적은 것은 합친다(2026-12-14 b4: 맞게 읽었는데 숫자 890 으로 보류)
  const DIGIT = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
  const h0 = String(heard || "").replace(/(\d*0)\s?(일|이|삼|사|오|육|칠|팔|구)(?=\s*(달러|불|원|만|천))/g, (m, a, d) => String(+a + DIGIT[d]));
  const h = h0.replace(/(\d+)\s*만\s*(\d{1,4})?/g, (m, a, b) => String(+a * 10000 + (+b || 0)));
  return [...(h.match(/\d[\d,.]*/g) || [])].map((m) => String(+m.replace(/,/g, "").replace(/\.$/, ""))).filter((v) => !want.has(v));
}

// 묶음: 장면 줄을 순서대로 3줄씩(남는 4줄은 2+2), 끝 안내 두 줄은 한 묶음
function voGroups(keys) {
  const sc = keys.filter((k) => !k.startsWith("end-")), ends = keys.filter((k) => k.startsWith("end-"));
  const out = [];
  for (let i = 0; i < sc.length;) { const rem = sc.length - i, n = rem === 4 ? 2 : Math.min(3, rem); out.push(sc.slice(i, i + n)); i += n; }
  if (ends.length) out.push(ends);
  return out;
}
// 다시 만들 줄이 든 묶음을 통째로 합성한다. 같은 묶음의 다른 줄도 새로 생기므로 그 줄들까지 돌려준다(받아 적기도 다시)
// single: 마지막 재시도는 떨어진 줄만 한 줄씩 합성한다(묶음을 쉼에서 자를 때 문장 사이 쉼을 줄 경계로 잘못 고르는 일을 막음 — 2026-12-09 ep-f b4/b5)
function synth(ids, single = false) {
  const groups = single ? ids.map((id) => [id]) : voGroups(Object.keys(voScript)).filter((g) => g.some((id) => ids.includes(id)));
  const all = groups.flat();
  log(`묶음 합성: ${groups.map((g) => g.join("+")).join(" / ")}`);
  run(COSY_PY, [join(KIT, "voice.py"), EP, VOICE.wav, VOICE.txt, all.join(",")], { env: { ...process.env, CRUISE_VO_GROUPS: JSON.stringify(groups), ...(synthSpeed() !== 1 ? { CRUISE_VO_SPEED: String(synthSpeed()) } : {}), ...(VO_SFT ? { CRUISE_VO_SFT: VO_SFT } : {}) } });
  mkdirSync(join(EP, "assets/vo-raw"), { recursive: true });
  for (const id of all) renameSync(join(EP, "assets/vo", `${id}.wav`), join(EP, "assets/vo-raw", `${id}.wav`));
  polish(all);
  return all;
}
// 다듬기(원본 vo-raw 에서 매번 새로): 앞뒤 무음 자르기 → 1.15배 → 80Hz 아래 웅웅 소리 빼기
// → 1.8kHz 부근 -3dB(earshot critique 가 짚은 "거슬리는 중음") → 6kHz 부근 -3dB(치찰음) → 음량 맞춤(-16 LUFS) → 48kHz 모노
let speedNow = data.video?.speed || SPEED; // 말 속도 맞춤(12-16)으로 바뀔 수 있음
const VOICE_AF = () => [
  "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05",
  "areverse", "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12", "areverse",
  `atempo=${speedNow}`, "highpass=f=80", "equalizer=f=1800:t=q:w=0.9:g=-3", "equalizer=f=6000:t=q:w=1.4:g=-3", "loudnorm=I=-16:TP=-1.5:LRA=11",
].join(",");
function polish(ids) {
  for (const id of ids) {
    const raw = join(EP, "assets/vo-raw", `${id}.wav`);
    if (existsSync(raw)) run("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", VOICE_AF(), "-ar", "48000", "-ac", "1", join(EP, "assets/vo", `${id}.wav`)]);
  }
}
// 고유명사 원문(배·선사·항구 이름) — 화면에서 줄바꿈 안 되게 묶는 데 쓴다(gfx.mjs setNoBreak)
function rawNames(d) {
  const w = new Set([...(d.glossary || []), "크루즈알리미", "알리미"]); // 12-19 끝 꼬리표 "크루즈알리미"를 "알림이 필요합니다"로 받아 적어 보류됨
  for (const s of d.sailings || []) [s.ship, s.line, s.embark_port, s.disembark_port, ...(s.route || [])].forEach((x) => x && w.add(x));
  for (const i of d.itinerary || []) if (i.port) w.add(i.port);
  for (const sc of d.video?.scenes || []) (sc.stops || []).forEach((x) => w.add(typeof x === "string" ? x : x?.name));
  if (d.ship?.name) w.add(d.ship.name);
  if (d.ship?.name_ko) w.add(d.ship.name_ko);
  for (const k of ["MSC 벨리시마", "MSC 월드 유로파", "바이킹 힐드", "쿼크 울트라마린", "실버 노바", "실버 뮤즈", "로얄캐리비안 인터내셔널", "제주 강정", "부산항 국제여객터미널"]) w.add(k);
  return [...w].filter((x) => typeof x === "string" && /\s/.test(x));
}
// 받아 적기 때 Whisper 에 미리 알려 줄 고유명사(배·선사·항구·출처 이름). 문장 전체는 주지 않는다(대조가 무뎌지므로)
function glossary(d) {
  const w = new Set([...(d.glossary || []), "크루즈알리미", "알리미"]); // 12-19 끝 꼬리표 "크루즈알리미"를 "알림이 필요합니다"로 받아 적어 보류됨
  for (const s of d.sailings || []) [s.ship, s.line, s.embark_port, s.disembark_port, ...(s.route || [])].forEach((x) => x && w.add(x));
  for (const i of d.itinerary || []) if (i.port) w.add(i.port);
  for (const sc of d.video?.scenes || []) (sc.stops || []).forEach((x) => w.add(x));
  for (const s of d.sources || []) if (s.short) w.add(s.short);
  if (d.ship?.name) w.add(d.ship.name);
  return [...w].filter((x) => x && x !== "해상").map((x) => toSpeech(String(x))).join(", ").slice(0, 600);
}
function transcribe(ids) {
  const out = join(EP, "out/stt.json");
  execFileSync(COSY_PY, [join(KIT, "stt.py"), process.env.CRUISE_STT_MODEL || "large-v3", out, ...ids.map((id) => join(EP, "assets/vo", `${id}.wav`))], { stdio: "pipe", maxBuffer: 1 << 26, env: { ...process.env, CRUISE_STT_PROMPT: glossary(data) } });
  const j = JSON.parse(readFileSync(out, "utf8"));
  return Object.fromEntries(ids.map((id) => [id, j[join(EP, "assets/vo", `${id}.wav`)] || ""]));
}

if (!flag("--no-voice")) {
  mkdirSync(join(EP, "assets/vo"), { recursive: true });
  // 문장이 바뀌지 않았고 이미 통과한 목소리는 다시 만들지 않는다
  const cacheFile = join(EP, "assets/vo/.done.json");
  const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  let todo = Object.keys(voScript).filter((id) => (data.video?.resynth || []).includes(id) || !(cache[id] && cache[id].tts === voScript[id] && (cache[id].vo_speed || 1) === synthSpeed() && cache[id].pass && !numberMismatch(sayOf[id], cache[id].heard).length && existsSync(join(EP, "assets/vo", `${id}.wav`))));
  for (const id of Object.keys(voScript)) if (!todo.includes(id)) voReport[id] = { ...cache[id], reused: true };
  polish(Object.keys(voScript).filter((id) => !todo.includes(id))); // 이미 통과한 목소리도 지금 다듬기 설정으로 다시 다듬는다
  for (let attempt = 0; attempt <= RETRY && todo.length; attempt++) {
    log(`목소리 합성 ${attempt ? "(다시) " : ""}${todo.length}개`);
    todo = synth(todo, attempt === RETRY && attempt > 0);
    const heard = transcribe(todo);
    const fail = [];
    for (const id of todo) {
      const s = sim(voScript[id], heard[id]);
      const wrongNums = numberMismatch(sayOf[id], heard[id]);
      voReport[id] = { script: sayOf[id], tts: voScript[id], heard: heard[id], similarity: +s.toFixed(3), wrong_numbers: wrongNums, attempts: attempt + 1, vo_speed: synthSpeed(), pass: s >= PASS && !wrongNums.length };
      if (!voReport[id].pass) fail.push(id);
    }
    log(`받아 적기 대조: 통과 ${todo.length - fail.length} / ${todo.length}`);
    todo = fail;
  }
  if (todo.length) problems.push(`받아 적기 대조 미통과(사람이 들어 볼 것): ${todo.join(", ")}`);
  // 말 속도 맞춤(12-16): gate 와 같은 식(띄어쓰기 뺀 글자 ÷ (장면 목소리 합 + 줄 사이 0.35초))으로 재서 5.6~6.9 밖이면
  // 원본(vo-raw)에서 빠르기만 바꿔 다시 다듬는다(0.85~1.25배, 12-19: 너무 빠른 목소리는 늦춤). 12-15 tip-table 5.08·same-money 5.09 로 보류돼 하루가 빈 일
  {
    const sc = data.video?.scenes || [], chars = sc.reduce((a, x) => a + (x.say || "").replace(/\s/g, "").length, 0);
    const durNow = () => sc.map((_, i) => { try { return +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(EP, "assets/vo", `b${i + 1}.wav`)]).toString(); } catch { return 0; } }).filter((x) => x > 0);
    const rateNow = () => { const d = durNow(); const sec = d.reduce((a, b) => a + b, 0) + 0.35 * Math.max(0, d.length - 1); return sec ? chars / sec : null; };
    for (let k = 0; k < 2; k++) {
      const rt = rateNow(); if (!rt || (rt >= 5.6 && rt <= 6.9)) break;
      const next = +Math.min(1.25, Math.max(0.85, speedNow * (rt < 5.6 ? 5.75 / rt : 6.7 / rt))).toFixed(3);
      if (next === speedNow) break;
      log(`말 속도 ${rt.toFixed(2)}자/초 → 빠르기 ${speedNow} → ${next}배로 다시 다듬음`);
      speedNow = next; polish(Object.keys(voScript));
    }
    if (speedNow !== (data.video?.speed || SPEED)) log(`최종 빠르기 ${speedNow}배`);
  }
  writeFileSync(cacheFile, JSON.stringify(voReport, null, 1));
  ({ p, r } = assemble());
  log(`목소리 길이에 맞춰 다시 조립: ${r.total}초`);
}

// ── 2-1. 배경 음악(코드 합성, 저작권 없음) ──
// 끝 화면 길이가 판마다 달라서(유튜브·릴스 끝 문구) 넉넉히 길게 만들고, 소리 태그의 길이·페이드아웃으로 끊는다
const outDir = join(EP, "out");
if (!flag("--no-music")) {
  const bg = makeBgm(r.total + 8, join(EP, "assets/bgm.wav"), data.id);
  log(`배경 음악 ${bg.seconds.toFixed(1)}초 합성(코드, 씨앗 ${data.id}), 내레이션 동안 덕킹`);
} else rmSync(join(EP, "assets/bgm.wav"), { force: true });

// ── 3. 판마다: 조립 → 화면 검사 → 렌더 → 최종 음량 → 휴대폰용 압축 → 장면표 → 소리 점수 ──
// 유튜브판(끝: 설명란 링크)과 릴스판(끝: 카드 마지막 문구 — DM 편은 '정리본' 안내, 아니면 프로필 링크)은 끝 화면만 다르다
const phone = join(outDir, `${data.slug}.mp4`), phoneReels = join(outDir, `${data.slug}-reels.mp4`);
// 판마다 그 플랫폼의 안전 영역으로 검사(유튜브=쇼츠 48~888, 릴스=인스타 65~1015). 틱톡에는 올리지 않으므로 틱톡 오른쪽 780 제한은 쓰지 않는다(2026-12-03 대표: 가운데가 안 맞음)
const variants = [{ key: "youtube", line: p.endLine, file: phone, sheet: "sheet.jpg", crit: "critique.json", check: "check.json" }];
if (!flag("--no-reels")) variants.push({ key: "reels", line: p.lastLine, file: phoneReels, sheet: "sheet-reels.jpg", crit: "critique-reels.json", check: "check-reels.json" });
const timing = {}, audioReport = {}, scores = {}, checks = {}, wraps = {}, frameRes = {}, vgateRes = {};
timing.vo_atempo = speedNow; timing.vo_synth_speed = synthSpeed(); // 12-19 자동 고치기가 다듬기 빠르기 끝값인지 본다
let checkErrors = 0;
const endLines = [];
// 릴스판은 배경음악을 인스타 릴스 음원으로 게시할 때 붙인다(2026-12-14 대표 결정, cloud/instagram.mjs pickTrendingAudio).
// 그래서 CRUISE_IG_MUSIC=1 이면 릴스판에는 코드 음악을 깔지 않는다(목소리·효과음만). 유튜브판은 그대로 코드 음악
const IG_MUSIC = process.env.CRUISE_IG_MUSIC !== "0" /* 12-17 대표 "인스타음원 붙여야하는데 배경음악 넣으면 어떡하냐?": 기본으로 릴스판 음악 뺌(0 일 때만 넣음) */, BGM = join(EP, "assets/bgm.wav"), BGM_KEEP = join(EP, "assets/.bgm-youtube.wav");
for (const v of variants) {
  if (IG_MUSIC && v.key === "reels" && existsSync(BGM)) { renameSync(BGM, BGM_KEEP); log("[reels] 코드 배경음악 뺌 — 게시할 때 릴스 음원을 붙임"); }
  ({ p, r } = assemble(v.line));
  // 12-19 대장: 판마다 index·장면 파일이 달라(릴스판은 배경음악·끝 안내가 다름) 최종 검사(video-gate gate.py --html-dir)가 그 판 그대로 보게 남겨 둔다
  { const snap = join(outDir, `snap-${v.key}`); rmSync(snap, { recursive: true, force: true }); mkdirSync(join(snap, "compositions"), { recursive: true }); copyFileSync(join(EP, "index.html"), join(snap, "index.html")); for (const f of readdirSync(join(EP, "compositions")).filter((x) => x.endsWith(".html"))) copyFileSync(join(EP, "compositions", f), join(snap, "compositions", f)); }
  endLines.push(r.endLine);
  wraps[v.key] = r.wrap;
  // 프레임 검사(gate 9): 렌더 전 완성 합성을 1/15초마다 재서 겹침·UI 자리·넘침·크기·줄 길이·명암비·멈춤 시간을 본다
  { const fr = auditFrames(EP, v.key); frameRes[v.key] = { pass: fr.pass, count: fr.count, leaves: fr.leaves, frames: fr.frames }; log(`[${v.key}] 프레임 검사 ${fr.pass ? "통과" : "실패 " + JSON.stringify(fr.count || fr.error)}(글자 ${fr.leaves}개 · ${fr.frames}프레임)`); if (!fr.pass) { problems.push(`프레임 검사 실패(${v.key}) — out/frames-${v.key}.json`); for (const x of (fr.issues || []).slice(0, 8)) log(`  [${x.rule}] ${x.t}s ${x.text}${x.other ? " ↔ " + x.other : ""} — ${x.msg}`); } }
  if (!r.wrap.pass) holdWrap(r.wrap, v.key);
  let checkJson = null;
  try {
    checkJson = JSON.parse(execFileSync("node", [HF, "check", "--json", "--safe-zone", v.key === "reels" ? "reels" : "shorts"], { cwd: EP, maxBuffer: 1 << 26 }).toString());
  } catch (e) {
    try { checkJson = JSON.parse(e.stdout?.toString() || "null"); } catch { checkJson = { error: String(e.message).slice(0, 400) }; }
  }
  writeFileSync(join(outDir, v.check), JSON.stringify(checkJson, null, 1));
  const errs = JSON.stringify(checkJson || {}).match(/"severity": ?"error"/g)?.length || 0;
  const warns = {};
  for (const m of JSON.stringify(checkJson || {}).match(/"code": ?"[^"]+"/g) || []) { const k = m.replace(/"code": ?"/, "").slice(0, -1); warns[k] = (warns[k] || 0) + 1; }
  checks[v.key] = { errors: errs, codes: warns, duration_s: r.total, end_s: r.endDur, end_line: r.endLine };
  checkErrors += errs;
  if (errs) problems.push(`hyperframes check 오류 ${errs}건(out/${v.check})`);
  // 렌더 전 사전검사(12-17 대표 "한 번 한 번이 크다, 이딴 일 없도록 못박아", 대장 gate.py --pre 와 같음): 금지어·html_forbid(릴스 배경음악·사진 작가 줄)·배치·첫 1초 훅. FAIL 이면 이 판은 렌더하지 않고 보류
  { const pre = videoGate(EP, `pre-${v.key}`, null, [...textsOf(data).filter((x) => x.kind === "say" || x.kind === "post"), { where: "끝 안내", text: v.key === "reels" ? p.lastSay : p.endSay }]); log(`[${v.key}] 사전검사(렌더 전) ${pre.result} (FAIL ${pre.fails.length})`); for (const x of pre.fails.slice(0, 10)) log(`  [${x.check}] ${x.why} | ${x.text || ""} ${x.times || ""}`); vgateRes[`pre_${v.key}`] = { result: pre.result, fails: pre.fails.length }; if (pre.result !== "PASS") { problems.push(`사전검사 실패(${v.key}) — 렌더 안 함, out/vgate-pre-${v.key}.json`); continue; } }
  if (flag("--no-render")) continue;
  log(`[${v.key}] 렌더 시작(${r.total}초, 끝 문구 "${r.endLine}")`);
  const master = join(outDir, "master.mp4");
  let t0 = Date.now();
  // 12-19 대장: 사람 손 0 — 렌더가 한 번 실패하면(받기·브라우저 일시 오류) 20초, 60초 뒤 두 번까지 다시
  for (let k = 0; ; k++) {
    try { run("node", [HF, "render", "-o", "out/master.mp4"], { cwd: EP }); break; }
    catch (e) { if (k >= 2) throw e; log(`[${v.key}] 렌더 실패 — ${k ? 60 : 20}초 뒤 다시(${k + 1}/2)`); execFileSync(process.execPath, ["-e", `setTimeout(()=>{}, ${k ? 60000 : 20000})`]); }
  }
  timing[`${v.key}_render_s`] = +((Date.now() - t0) / 1000).toFixed(1);
  // 최종 음량 맞춤: 2회 측정 loudnorm(유튜브·인스타가 맞추는 재생 음량)
  const mixed = join(outDir, "mix-master.wav");
  audioReport[`${v.key}_before_master`] = masterAudio(master, mixed).measured;
  t0 = Date.now();
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", master, "-i", mixed, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-r", "30", "-vf", "scale=1080:1920", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", v.file]);
  timing[`${v.key}_encode_s`] = +((Date.now() - t0) / 1000).toFixed(1);
  rmSync(mixed, { force: true });
  audioReport[v.key] = measureAudio(v.file);
  log(`[${v.key}] 소리 측정: ${audioReport[v.key].lufs} LUFS, 최고점 ${audioReport[v.key].true_peak_dbtp} dBTP, 음량 폭 ${audioReport[v.key].lra_lu} LU`);
  // 장면표: 장면마다 한 장 + 끝 화면 한 장
  const endShot = { id: "end", start: +(r.total - 1.2).toFixed(2), dur: 1.0 };
  contactSheet(v.file, [...r.beats, endShot], join(outDir, v.sheet));
  // 최종 검사(대표 12-16, kit/vgate.mjs = video-gate 스킬과 같은 규칙): 줄바꿈·간격·배치·금지 문구·첫 화면 훅·검은 화면·소리. FAIL 이면 gate 19) 가 보류
  { const vg = videoGate(EP, v.key, v.file, [...textsOf(data).filter((x) => x.kind === "say" || x.kind === "post"), { where: "끝 안내", text: v.key === "reels" ? p.lastSay : p.endSay }]); vgateRes[v.key] = { result: vg.result, fails: vg.fails.length, warns: vg.warns.length }; log(`[${v.key}] 최종 검사 ${vg.result} (FAIL ${vg.fails.length} · WARN ${vg.warns.length})`); for (const x of vg.fails.slice(0, 10)) log(`  [${x.check}] ${x.why} | ${x.text || ""} ${x.times || ""}`); if (vg.result !== "PASS") problems.push(`최종 검사 실패(${v.key}) — out/vgate-${v.key}.json`); }
  // 소리 점수: earshot CLI(MIT, 로컬)가 깔려 있으면 전문 영상 7편 기준과 비교. 없으면 건너뛴다(필수 아님)
  if (!flag("--no-score") && existsSync(EARSHOT)) {
    t0 = Date.now();
    try {
      execFileSync(EARSHOT, ["critique", v.file, "--json", "--out", join(outDir, v.crit)], { stdio: "pipe", maxBuffer: 1 << 26, timeout: 600000 });
      const c = JSON.parse(readFileSync(join(outDir, v.crit), "utf8"));
      scores[v.key] = { tool: "earshot critique 1.0.0", score: c.score, verdict: c.verdict, in_range: `${c.in_range}/${c.scored}`, critical: c.critical_issues, major: c.major_issues, actions: c.actions.map((a) => `${a.weight}: ${a.action}`) };
      log(`[${v.key}] 소리 점수 ${c.score} (${c.verdict}), 심각 ${c.critical_issues} · 주요 ${c.major_issues}`);
    } catch (e) { scores[v.key] = { error: String(e.message).slice(0, 300) }; }
    timing[`${v.key}_score_s`] = +((Date.now() - t0) / 1000).toFixed(1);
  }
}
if (existsSync(BGM_KEEP)) renameSync(BGM_KEEP, BGM); // 유튜브판 코드 음악 되돌림
// 장면 목록·카드·최종 검사는 유튜브판 기준으로 다시 맞춰 둔다(장면은 두 판이 같다)
({ p, r } = assemble(p.endLine));
audioReport.final = audioReport.youtube;
const score = scores.youtube || null;

// ── 4. 정리 카드 ──
let cards = [], covers = [], coverRes = null;
if (!flag("--no-cards")) {
  const cdir = join(outDir, "cards");
  rmSync(cdir, { recursive: true, force: true });
  mkdirSync(cdir, { recursive: true });
  cards = buildCards(p, cdir);
  log(`카드 ${cards.length}장`);
  // 표지(2026-12-05 A-6): 릴스 표지·썸네일·카드 첫 장을 배 사진 + 큰 글 한 줄로. 카드 첫 장은 사진 표지로 바꾼다
  covers = buildCovers(p, outDir, data); // v5 표지(12-17 대표 "후킹 개쩌는 섬네일")
  const cc = covers.find((c) => c.file.endsWith("card-cover.jpg"));
  if (cc && cards[0]) { copyFileSync(cc.file, cards[0].file); cards[0].bytes = cc.bytes; }
  log(`표지 ${covers.length}장(out/covers)`);
  // 표지 검사(12-17 대장 video-gate thumb.py 이식): FAIL 이면 문제로 → gate 19 가 보류
  if (covers.length) { coverRes = coverCheck(outDir); log(`표지 검사 ${coverRes.result} (FAIL ${coverRes.fails.length})`); for (const x of coverRes.fails.slice(0, 8)) log(`  [${x.where} ${x.check}] ${x.why} | ${x.text || ""}`); if (coverRes.result !== "PASS") problems.push("표지 검사 실패 — out/vgate-covers.json"); }
}

// ── 5. 최종 검사: 화면 글자 = 검증된 데이터, 그래픽 장면마다 데이터에 출처가 있음(화면에는 출처를 적지 않는다), 금지어 없음 ──
const dataNums = new Set();
JSON.stringify({ ...data, video: undefined, card: undefined, posts: undefined }).replace(/\d[\d,]*(?:\.\d+)?/g, (m) => { dataNums.add(m.replace(/,/g, "")); m.split(/[,.]/).forEach((x) => dataNums.add(String(+x))); return m; });
const screen = r.beats.flatMap((b) => b.texts).concat([...endLines, p.cover.title, p.cover.sub, p.cover.kicker, ...(p.cover.lines || []), ...p.cards.flatMap((c) => [c.title, c.kicker])]).filter(Boolean);
// 숫자 하나가 데이터에 있는가. "2026.12.02" 같은 날짜 표기는 조각마다 본다.
const known = (m) => { const v = m.replace(/,/g, ""); return dataNums.has(v) || dataNums.has(String(+v)) || m.split(/[.]/).every((x) => dataNums.has(String(+x.replace(/,/g, "")))); };
const strayNums = [];
for (const t of screen) for (const m of t.match(/\d[\d,.]*\d|\d/g) || []) if (!known(m)) strayNums.push(`${m} ← "${t}"`);
const sayNums = [];
for (const b of r.beats) for (const m of (b.say || "").match(/\d[\d,.]*\d|\d/g) || []) if (!known(m)) sayNums.push(`${m} ← "${b.say}"`);
const srcIds = new Set((data.sources || []).map((s) => s.id));
const noSource = r.beats.filter((b, i) => p.beats[i]?.gfx && !srcIds.has(p.beats[i].srcId)).map((b) => b.id);
const banned = bannedIn([...screen, ...r.beats.map((b) => b.say), ...Object.values(data.posts || {}).map(String)]);
const final = {
  screen_numbers_not_in_data: strayNums,
  narration_numbers_not_in_data: sayNums,
  gfx_scenes_without_source: noSource,
  banned_phrases: banned,
  pass: !strayNums.length && !sayNums.length && !noSource.length && !banned.length,
};
if (!final.pass) problems.push("최종 검사 미통과(manifest.json 의 final 참고)");

const sha = (f) => (existsSync(f) ? createHash("sha256").update(readFileSync(f)).digest("hex") : null);
const probe = (f) => (existsSync(f) ? JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size,bit_rate:stream=codec_name,width,height,r_frame_rate", "-of", "json", f]).toString()) : null);
const manifest = {
  made_at: new Date().toISOString(),
  data_id: data.id, kind: data.kind, template: p.template, checked_at: data.checked_at,
  data_sha256: sha(join(EP, "data.json")),
  duration_s: r.total,
  hook_pick: data.video?.hook_pick || null, // 훅 후보·점수(대장 12-14, 훅 유형별 성과용)
  beats: r.beats.map((b) => ({ id: b.id, start: b.start, dur: b.dur, say: b.say, texts: b.texts, clips: b.clips, ...(b.photo ? { photo: b.photo } : {}), ...(b.reuse ? { reuse: b.reuse } : {}) })), // photo: 말=장면 검사가 배 사진 장면도 본다
  sources: data.sources.map((s) => ({ id: s.id, name: s.name, url: s.url, checked_at: s.checked_at, official_kind: s.official_kind })),
  lint: { pass: !lint.hold, hits: lint.hits.map((h) => `${h.level} ${h.rule}: ${h.hit} (${h.where})`) },
  lint_screen: { pass: !lintScreen.hold, hits: lintScreen.hits.map((h) => `${h.level} ${h.rule}: ${h.hit} (${h.where})`) },
  wrap: wraps,
  frames: frameRes,
  cover_check: coverRes && { result: coverRes.result, fails: coverRes.fails.length, seen: coverRes.seen },
  final_check: vgateRes,
  // 사진 표기는 화면 밖으로(12-17 대표): 유튜브 설명 맨 아래 '사진' 한 줄. 인스타 캡션에는 넣지 않는다
  youtube_description: [data.posts?.youtube_description, (() => { const ph = [...new Set([...p.beats.map((b) => b.photo).filter(Boolean), ...covers.map((c) => c.photo).filter(Boolean)])].map((f) => photoOf(f)).filter(Boolean); return ph.length ? "사진: " + ph.map((q) => `${q.author}(${q.license === "Public domain" ? "퍼블릭 도메인" : q.license}, 위키미디어 공용)`).filter((x, i, a) => a.indexOf(x) === i).join(", ") : ""; })()].filter(Boolean).join("\n"), // 최종 검사(kit/vgate.mjs) 판마다 결과 — 자세한 건 out/vgate-<판>.json, 시트 out/vgate-<판>-sheet.jpg
  stock: { provider: "Pexels", license: "Pexels License (무료·상업 사용 가능·저작자 표시 의무 없음, https://www.pexels.com/license/)", clips: [...new Set(p.beats.flatMap((b) => [b.clip, ...(b.broll || [])]).filter(Boolean).map((c) => basename(c)))], note: "특정 배·선사의 시설로 소개하지 않음, 로고·배 이름이 크게 보이는 컷 제외" },
  port_photos: data.video?.port_photos || [], // 12-19 gate 가 항구 사진 설명(see)을 읽는다
  photos: [...new Set(p.beats.map((b) => b.photo).filter(Boolean))].map((f) => { const q = photoOf(f); return q ? { file: q.file, ship: q.ship, place: q.place, author: q.author, license: q.license, license_url: q.license_url, page: q.page, changes: "세로 화면에 맞춰 자르고 천천히 확대·이동" } : { file: f }; }),
  voice: voReport,
  audio: { ...audioReport, target: TARGET, music: flag("--no-music") ? null : `kit/bgm.mjs 코드 합성(씨앗 ${data.id}), 내레이션 동안 0.35배`, sfx: "kit/sfxbank.json 실제 녹음(Mixkit 무료 효과음·CC0) — 효과음_분석_2026-12-19 근거, sfx-source.json" },
  sound_score: score,
  timing,
  sheet: existsSync(join(outDir, "sheet.jpg")) ? join(outDir, "sheet.jpg") : null,
  hyperframes_check_errors: checkErrors,
  video: existsSync(phone) ? { file: phone, sha256: sha(phone), probe: probe(phone) } : null,
  video_reels: existsSync(phoneReels) ? { file: phoneReels, sha256: sha(phoneReels), probe: probe(phoneReels), end_line: endLines[1] } : null,
  checks,
  sound_scores: scores,
  cards: cards.map((c) => ({ file: c.file, bytes: c.bytes, sha256: sha(c.file) })),
  covers: covers.map((c) => ({ file: c.file, bytes: c.bytes, sha256: sha(c.file), ...(c.box ? { lines: c.lines, box: c.box, crop: c.crop } : {}), ...(c.clip ? { clip: c.clip } : {}), ...(c.design ? { design: c.design, text: c.text, stamp: c.stamp, photo: c.photo, credit: c.credit, crop: c.crop } : {}) })), // v5 표지 칸(12-19: 빠져서 gate 16 이 옛 표지로 보고 보류하던 것)
  final,
  problems,
  note: "연습용 견본. 게시·업로드하지 않음. 승인 칸은 건드리지 않음.",
};
manifest.timing.total_s = +((Date.now() - T_START) / 1000).toFixed(1);
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1));
log(`끝: ${r.total}초, 카드 ${cards.length}장, 최종 검사 ${final.pass ? "통과" : "미통과"}, 문제 ${problems.length}건`);
for (const x of problems) log(" - " + x);
