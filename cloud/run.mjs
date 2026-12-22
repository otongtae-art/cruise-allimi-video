// 러너에서 편 만들기·릴리스 올리기·(연습 모드) 게시 기록 — cruise-video.yml 의 run 작업이 부른다(2026-12-09).
//   node cloud/run.mjs make      보관함 오늘·내일 planned 편을 만든다. 만든 뒤 kit/gate.mjs 최소 검사 — 걸리면 held. CRUISE_DATA_FILE 이 있으면 그 한 편만(수동 실행용)
//   node cloud/run.mjs release   이번 실행에서 만든 편의 영상·표지·카드를 새 릴리스 cruise-<날짜>-<칸>-r<run_id>-<시도> 에 올리고, 자산 목록이 이번 파일과 같은지 확인한다
//   node cloud/run.mjs publish   올릴 시간이 된 편을 처리한다. CRUISE_PUBLISH=1 이면 인스타 릴스 실제 게시(cloud/instagram.mjs), 아니면 기록만(연습 모드)
// 규칙: 비밀값·목소리 파일은 찍지도 올리지도 않는다. 올릴 목록은 $RUNNER_TEMP/uploads.txt 에 적어 leakcheck 가 먼저 본다.
// 실패하면 그 편을 held 로 적고 0 이 아닌 코드로 끝낸다(Actions 에서 빨간 실패 → 알림).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { seoulNow, addDays, readDay, CATCHUP, PUBLISH_LEAD_MIN, plusMin } from "./due.mjs";
import { fix as autoFix } from "../kit/autofix.mjs";
import { swapIn } from "./reserve.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUEUE = process.env.CRUISE_QUEUE || path.join(ROOT, "cloud", "queue");
const TMP = process.env.RUNNER_TEMP || path.join(ROOT, "out");
const STATE = path.join(TMP, "cruise-run.json"); // make → release 사이에 넘기는 목록(이번 실행에서 만든 편)
const step = process.argv[2];

const log = (...a) => console.log("[run]", ...a);
const writeDay = (date, entries) => { fs.mkdirSync(QUEUE, { recursive: true }); fs.writeFileSync(path.join(QUEUE, `${date}.json`), JSON.stringify(entries, null, 2) + "\n"); };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const sh = (cmd, args, opt = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit", ...opt });

// 정보 파일 → 편 폴더 이름. data id 앞 글자(pck-·gde-·sch-…)를 빼고 slug 를 쓴다
function episodeOf(dataFile) {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, dataFile), "utf8"));
  const slug = d.slug || d.id.replace(/^[a-z]{3}-/, "");
  return { ep: `run-${slug}`.slice(0, 60), id: d.id };
}

// 미리 렌더한 편: 렌더는 건너뛰고(make --no-render 로 표지·카드·manifest 만) 받은 mp4 를 릴스판으로 쓴다.
//   검사: brief·lint(대본) → 대장 쪽 video-gate 결과가 PASS → 여기서 받은 파일로 최종 검사의 파일·문구 부분(kit/vgate.mjs: 세로 1080x1920·소리·검은 화면·첫 0.6초 움직임·첫 1초 소리·LUFS·금지 문구)
//   배치 검사(줄바꿈·간격)는 HTML 이 있어야 해서 대장 쪽 결과를 믿는다. 하나라도 걸리면 보류(held)
function makePrerendered(dataFile, ep, id, pre) {
  log(`미리 렌더한 영상으로 만들기: ${dataFile} → ${ep} (reserve/${pre.reserve})`);
  const startedAt = new Date().toISOString();
  const dataHash = createHash("sha256").update(fs.readFileSync(path.join(ROOT, dataFile))).digest("hex");
  sh("node", ["kit/brief.mjs", dataFile]);
  sh("node", ["kit/lint-ko.mjs", dataFile]);
  sh("node", ["kit/make.mjs", dataFile, ep, "--no-voice", "--no-render", "--no-music", "--no-score"]); // 표지·카드·manifest
  const out = path.join(ROOT, "episodes", ep, "out"), data = JSON.parse(fs.readFileSync(path.join(ROOT, dataFile), "utf8"));
  for (const f of fs.readdirSync(out)) if (/\.mp4$/.test(f)) fs.rmSync(path.join(out, f));
  const reels = path.join(out, `${data.slug}-reels.mp4`);
  const fails = [];
  try { fetchVideo(pre, reels); } catch (e) { fails.push(String(e.message).split("\n")[0]); }
  // 표지(12-17 대표 "썸네일들도 다 중요한거 알지?"): 예약에 cover: { reels: {url, sha256}, thumb: {url, sha256} } 가 있으면 대장이 만들고 검사(thumb.py)한 표지를 그대로 쓴다.
  //  없으면 make 가 만든 v5 표지를 쓰고, 그 표지 검사(out/vgate-covers.json)가 PASS 여야 한다
  const COVER_DIM = { reels: ["reels-cover.jpg", 1080, 1920], thumb: ["thumb.jpg", 1280, 720] };
  const supplied = [];
  for (const [k, [name, w, h]] of Object.entries(COVER_DIM)) {
    const c = pre.cover?.[k];
    if (!c) continue;
    if (!c.url || !c.sha256) { fails.push(`cover.${k} 에 url·sha256 가 없음`); continue; }
    const dest = path.join(out, "covers", name);
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true }); fetchVideo(c, dest);
      const dim = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", dest], { encoding: "utf8" }).trim();
      if (dim !== `${w},${h}`) fails.push(`표지 ${k} 크기 ${dim}(필요 ${w}x${h})`); else supplied.push(k);
    } catch (e) { fails.push(`표지 ${k}: ${String(e.message).split("\n")[0]}`); }
  }
  if (supplied.length < 2) { const cv = readJson(path.join(out, "vgate-covers.json"), null); if (cv && cv.result !== "PASS") fails.push(`표지 검사 실패(자동 표지): ${cv.fails.slice(0, 3).map((x) => x.where + " " + x.check + " " + (x.text || x.why)).join(" / ")}`); }
  if (!/PASS/.test(String(pre.gate || ""))) fails.push(`video.gate 에 PASS 가 없음: ${String(pre.gate || "").slice(0, 80)}`);
  let vg = null;
  if (fs.existsSync(reels)) {
    const texts = JSON.stringify(collectTexts(data));
    fs.mkdirSync(TMP, { recursive: true }); const tf = path.join(TMP, `vgate-texts-${ep}.json`); fs.writeFileSync(tf, texts);
    try { execFileSync("node", ["-e", `import("./kit/vgate.mjs").then((m) => { const fs = require("fs"); const r = m.fileCheck(process.argv[1], 0, process.argv[2]); const b = m.bannedHits(JSON.parse(fs.readFileSync(process.argv[3], "utf8"))); fs.writeFileSync(process.argv[4], JSON.stringify({ label: "reels", prerendered: true, result: r.fails.length + b.length ? "FAIL" : "PASS", fails: [...b, ...r.fails], warns: [], lufs: r.lufs, layout: "대장 쪽 video-gate(이 PC)" }, null, 1)); })`, reels, path.join(out, "vgate-reels-sheet.jpg"), tf, path.join(out, "vgate-reels.json")], { cwd: ROOT, stdio: "inherit" }); } catch (e) { fails.push("최종 검사 실행 실패"); }
    vg = readJson(path.join(out, "vgate-reels.json"), null);
    if (vg?.result !== "PASS") fails.push(`최종 검사 실패(reels): ${(vg?.fails || []).slice(0, 3).map((x) => x.check + " " + (x.text || x.why)).join(" / ")}`);
  }
  const mf = path.join(out, "manifest.json"), m = readJson(mf, {});
  m.prerendered = { url: pre.url, sha256: pre.sha256, gate: pre.gate, reserve: pre.reserve, covers_supplied: supplied, cover: pre.cover || null, final_check: vg && { result: vg.result, fails: vg.fails.length, lufs: vg.lufs } };
  delete m.duration_s; delete m.voice; delete m.frames; // 렌더를 안 한 조립 값이라 지운다(영상은 위 파일)
  fs.writeFileSync(mf, JSON.stringify(m, null, 1));
  stamp(dataFile, ep, startedAt, dataHash);
  if (fails.length) { fs.writeFileSync(path.join(out, "gate.json"), JSON.stringify({ checked_at: new Date().toISOString(), pass: false, fails }, null, 1)); holdOutputs(ep); throw new Error("미리 렌더한 편 보류: " + fails.join(" / ")); }
  log(`미리 렌더한 편 통과: ${ep}`);
  return { ep, id, verdict: "skipped", files: outputsOf(ep) };
}
// 금지 문구를 볼 글: 대사·화면 글·올릴 글(kit/lint-ko.mjs textsOf 와 같은 범위를 간단히)
function collectTexts(d) {
  const out = [];
  for (const [i, sc] of (d.video?.scenes || []).entries()) for (const k of ["say", "title", "kicker", "num", "num_title", "num_sub", "strip"]) if (sc[k]) out.push({ where: `scenes[${i}].${k}`, text: [].concat(sc[k]).join(" ") });
  for (const [k, v] of Object.entries(d.posts || {})) if (typeof v === "string") out.push({ where: `posts.${k}`, text: v });
  for (const k of ["last_say", "cover_title", "cover_sub", "cover_kicker"]) if (d.card?.[k]) out.push({ where: `card.${k}`, text: d.card[k] });
  return out;
}

// 만든 결과 중 올릴 것: 영상 두 판(유튜브·릴스), 표지, 카드. 목소리·중간 파일은 넣지 않는다
function outputsOf(ep) {
  const out = path.join(ROOT, "episodes", ep, "out");
  const files = [];
  for (const f of fs.readdirSync(out)) if (/\.mp4$/.test(f) && f !== "master.mp4") files.push(path.join(out, f));
  for (const sub of ["covers", "cards"]) {
    const dir = path.join(out, sub);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (/\.(jpe?g|png)$/i.test(f)) files.push(path.join(dir, f));
  }
  files.push(path.join(out, "manifest.json"));
  return files;
}

// 보류: 영상·표지·카드를 episodes/<편>/held/ 로 옮긴다(올릴 목록에서 빠짐).
// 보류된 편은 릴리스에 절대 올리지 않는다. $RUNNER_TEMP/held-out/<편>/ 에 복사해 Actions artifact(보존 7일)로만 남긴다(2026-12-09)
function holdOutputs(ep) {
  const out = path.join(ROOT, "episodes", ep, "out"), held = path.join(ROOT, "episodes", ep, "held");
  fs.mkdirSync(held, { recursive: true });
  for (const f of fs.readdirSync(out)) if ((/\.mp4$/.test(f) && f !== "master.mp4") || ["covers", "cards", "gate.json"].includes(f) || /^vgate-/.test(f) /* 최종 검사 결과·시트(12-16)도 보류 기록에 */) fs.renameSync(path.join(out, f), path.join(held, f));
  const art = path.join(TMP, "held-out", ep);
  fs.mkdirSync(art, { recursive: true });
  fs.cpSync(held, art, { recursive: true });
  if (fs.existsSync(path.join(out, "manifest.json"))) fs.copyFileSync(path.join(out, "manifest.json"), path.join(art, "manifest.json"));
  const list = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else list.push(p); } };
  walk(art);
  fs.appendFileSync(path.join(TMP, "held.txt"), list.join("\n") + "\n");
  log(`보류: episodes/${ep}/held → artifact 폴더 ${art}`);
}

// 어느 판인지: 실행 시작 커밋 SHA 와 data 파일 sha256 을 manifest 에 적는다(2026-12-09)
const RUN_SHA = process.env.GITHUB_SHA || (() => { try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return null; } })();
function stamp(dataFile, ep, startedAt, dataHash) {
  const mf = path.join(ROOT, "episodes", ep, "out", "manifest.json");
  if (!fs.existsSync(mf)) return;
  const m = JSON.parse(fs.readFileSync(mf, "utf8"));
  m.provenance = { commit: RUN_SHA, data_file: dataFile, data_sha256: dataHash, started_at: startedAt, run_id: process.env.GITHUB_RUN_ID || null };
  fs.writeFileSync(mf, JSON.stringify(m, null, 1));
}

// 검사기(크루즈봇 저장소 verifier) — CRUISE_VERIFIER 에 그 저장소 폴더가 있으면 최종 판정까지 본다
function verify(dataFile, ep) {
  const dir = process.env.CRUISE_VERIFIER;
  if (!dir) return "skipped";
  const py = process.env.CRUISE_VERIFIER_PY || process.env.PYTHON || "python3";
  const r = execFileSync(py, ["-m", "verifier", "check", path.join(ROOT, dataFile), "--manifest", path.join(ROOT, "episodes", ep, "out", "manifest.json")], { cwd: dir, encoding: "utf8" });
  const m = r.match(/판정:\s*(\w+)/);
  return m ? m[1] : "unknown";
}

// 미리 렌더한 영상(12-16 대표 "예약함 넣고 시스템 전부 가동", 대장이 이 PC 에서 video-gate 를 통과시킨 편).
//   reserve/*.json 중 data_file 이 같고 video: { url, sha256, gate } 가 있는 것을 찾는다. ready 와 상관없이 찾는다(게시 날짜는 예약함·보관함이 정한다).
//   url = 이 저장소 릴리스 자산 주소(https://github.com/<저장소>/releases/download/<태그>/<파일>) 권장. 저장소 안 경로(repo:assets/…)도 받는다.
function prerenderedOf(dataFile) {
  const dir = path.join(ROOT, "reserve");
  if (!fs.existsSync(dir)) return null;
  for (const f of fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort().reverse()) {
    const rv = readJson(path.join(dir, f), null);
    if (rv?.data_file === dataFile && rv.video?.url && rv.video?.sha256) return { ...rv.video, cover: rv.cover || null, repost: rv.repost === true, reserve: f };
  }
  return null;
}
function fetchVideo(v, dest) {
  const m = String(v.url).match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/releases\/download\/([^/]+)\/([^/?#]+)$/);
  if (m) {
    const tmp = path.join(TMP, "prerendered"); fs.mkdirSync(tmp, { recursive: true });
    execFileSync("gh", ["release", "download", decodeURIComponent(m[2]), "-R", m[1], "-p", decodeURIComponent(m[3]), "-D", tmp, "--clobber"], { cwd: ROOT, stdio: "inherit" });
    fs.copyFileSync(path.join(tmp, decodeURIComponent(m[3])), dest);
  } else if (/^repo:/.test(v.url)) {
    const src = path.resolve(ROOT, v.url.slice(5));
    if (!src.startsWith(ROOT + path.sep)) throw new Error("video.url 저장소 밖 경로");
    fs.copyFileSync(src, dest);
  } else throw new Error(`video.url 은 이 저장소 릴리스 자산 주소나 repo:경로만: ${v.url}`);
  const got = createHash("sha256").update(fs.readFileSync(dest)).digest("hex");
  if (got !== String(v.sha256).toLowerCase()) throw new Error(`미리 렌더한 영상 sha256 다름(${got.slice(0, 12)}… ≠ ${String(v.sha256).slice(0, 12)}…)`);
}

// ── q4 형식(12-21 대장: 12-27 자동 편부터 기본) ──
// 쓰기 단계가 그날 편의 기획서(cloud/plan.mjs --subject, 보관함 plans/<날짜>.json)를 만들어 두면 여기서
//   기획서 → q4 명세(장면 고르기: 소재 장부 30일·지역·흐림 검사) → kit/q4.mjs(②번 목소리·렌더) → kit/qcheck.mjs → video-gate 전체판(kit/videogate/full/gate.py:
//   배치·금지 문구·말=장면·기획 겹침·소재 장부·컷 품질·대충 만든 티 8개) → 표지(kit/q3cover.mjs + thumb.py).
//   걸리면 장면 고르기 씨앗을 바꿔 다시(최대 CRUISE_FIX_MAX 번, 기준은 그대로) → 그래도 걸리면 held(기존 다음 후보·예비 편 흐름).
const PY = process.env.PYTHON || "python3";
function q4Ledger() {
  const f = process.env.CRUISE_ASSET_LEDGER || path.join(QUEUE, "ledger", "assets.json");
  if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(path.join(ROOT, "data", "asset-ledger.json"), f); } // 처음엔 저장소의 장부(대장이 이 PC 에서 올린 편들)로 시작
  return f;
}
// 소재 장부에 이 편의 사진·영상을 적는다(30일 안 다시 안 씀). 만든 편만 — 보류된 편은 적지 않는다
function recordAssets(ep, date, tag, dataFile) {
  try { sh("node", ["kit/assetledger.mjs", "record", `episodes/${ep}`, "--date", date, "--release", tag, "--data", dataFile], { env: { ...process.env, CRUISE_ASSET_LEDGER: q4Ledger() } }); }
  catch (e) { log(`소재 장부 기록 실패(다음 편 gate 가 못 막을 수 있음): ${String(e.message).split("\n")[0].slice(0, 160)}`); }
}
function makeQ4(dataFile, ep, id, planFile) {
  const t = Date.now(), startedAt = new Date(t).toISOString();
  const planAbs = [path.join(QUEUE, planFile), path.join(ROOT, planFile)].find((f) => fs.existsSync(f));
  if (!planAbs) throw new Error(`기획서 없음: ${planFile}`);
  const plan = readJson(planAbs, null);
  const EP = path.join(ROOT, "episodes", ep), out = path.join(EP, "out");
  const env = { ...process.env, CRUISE_ASSET_LEDGER: q4Ledger(), CRUISE_PLAN_LEDGER: path.join(QUEUE, "ledger", "plans.json"), CRUISE_DIR: ROOT, CRUISE_REQUIRE_EARSHOT: process.env.CI ? "1" : (process.env.CRUISE_REQUIRE_EARSHOT || "") };
  const FIX_MAX = +(process.env.CRUISE_FIX_MAX ?? 2);
  log(`q4 만들기 시작: ${dataFile} · 기획 ${plan.id}(${plan.angle?.label} · ${plan.hook}/${plan.structure}/${plan.device}/${plan.ask}) → ${ep}`);
  let last = "";
  for (let n = 0; n <= FIX_MAX; n++) {
    const spec = path.join(EP, `q4-spec${n ? "-" + n : ""}.json`);
    fs.mkdirSync(EP, { recursive: true });
    // 지난 시도의 컷·영상·표지·검사 결과가 섞이지 않게(목소리 assets/vo·받아 적기 out/stt.json 은 같은 대본이면 다시 씀)
    fs.rmSync(path.join(EP, "assets", "img"), { recursive: true, force: true }); fs.rmSync(path.join(EP, "gate"), { recursive: true, force: true });
    if (fs.existsSync(out)) for (const f of fs.readdirSync(out)) if (/\.mp4$|gate-pass\.json$|^covers$|^cover-src$|^manifest\.json$/.test(f)) fs.rmSync(path.join(out, f), { recursive: true, force: true });
    try {
      sh("node", ["cloud/plan.mjs", "--to-q4", planAbs, "--out", spec, ...(n ? ["--seed", `fix${n}`] : [])], { env });
      sh("node", ["kit/q4.mjs", spec, ep], { env });
      const reels = fs.readdirSync(out).find((f) => /-reels\.mp4$/.test(f));
      if (!reels) throw new Error("릴스 영상이 안 나옴");
      sh("node", ["kit/qcheck.mjs", EP, path.join(out, reels)], { env });
      sh(PY, [path.join(ROOT, "kit", "videogate", "full", "gate.py"), ".", `out/${reels}`], { env, cwd: EP });
      sh("node", ["kit/q3cover.mjs", spec, ep], { env });
      fs.mkdirSync(path.join(out, "covers"), { recursive: true });
      for (const f of fs.readdirSync(path.join(out, "cover-src"))) if (/\.html$/.test(f)) fs.copyFileSync(path.join(out, "cover-src", f), path.join(out, "covers", f));
      sh(PY, [path.join(ROOT, "kit", "videogate", "full", "thumb.py"), path.join(out, "covers")], { env });
      // 올릴 기록(manifest.json): q4 명세 요약·검사 결과·출처(설명란용, 화면에는 안 씀)
      const q4m = readJson(path.join(EP, "q4-manifest.json"), {}), gp = readJson(path.join(out, `${reels}.gate-pass.json`), null);
      const dataHash = createHash("sha256").update(fs.readFileSync(path.join(ROOT, dataFile))).digest("hex");
      fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ format: "q4", data_file: dataFile, plan: { id: plan.id, file: planFile, angle: plan.angle?.id, hook: plan.hook, structure: plan.structure, device: plan.device, ask: plan.ask, claim: plan.claim },
        q4: q4m, gate: gp ? { result: "PASS", at: gp.at || gp.checked_at || null } : null, fix_tries: n,
        provenance: { commit: RUN_SHA, data_file: dataFile, data_sha256: dataHash, started_at: startedAt, run_id: process.env.GITHUB_RUN_ID || null } }, null, 1));
      log(`q4 만들기 끝: ${ep} ${Math.round((Date.now() - t) / 1000)}초${n ? ` (장면 다시 고르기 ${n}번)` : ""}`);
      return { ep, id, verdict: "gate", files: outputsOf(ep), q4: true };
    } catch (e) {
      last = String(e.message).split("\n")[0].slice(0, 300);
      const rep = readJson(path.join(EP, "gate", "report.json"), null);
      log(`q4 검사 보류(${n + 1}번째): ${rep ? (rep.fails || []).slice(0, 4).map((f) => `${f.check} ${f.why || ""} ${f.text || ""}`).join(" / ") : last}`);
      if (/기획서|장면 재료가 모자람|목소리|earshot|CosyVoice/.test(last)) break; // 장면을 다시 골라도 안 바뀌는 실패
    }
  }
  if (fs.existsSync(out)) holdOutputs(ep);
  throw new Error(`q4 보류(${last})`);
}

function makeOne(dataFile, planFile = null, manual = false) {
  const { ep, id } = episodeOf(dataFile);
  fs.mkdirSync(path.join(ROOT, "episodes", ep, "out"), { recursive: true });
  // 수동 연습 실행(plan_file 을 준 때)만 기획서 먼저 — 같은 정보 파일에 예약 영상이 있어도 q4 를 시험. 실제 날짜 칸은 완성 영상 먼저(12-22 대장)
  if (planFile && manual) return makeQ4(dataFile, ep, id, planFile);
  const pre = prerenderedOf(dataFile);
  if (pre) return makePrerendered(dataFile, ep, id, pre);
  if (planFile) return makeQ4(dataFile, ep, id, planFile);
  log(`만들기 시작: ${dataFile} → ${ep}`);
  const t = Date.now(), startedAt = new Date(t).toISOString();
  const dataHash = createHash("sha256").update(fs.readFileSync(path.join(ROOT, dataFile))).digest("hex"); // 시작 시점의 해시
  sh("node", ["kit/brief.mjs", dataFile]);           // 기획표 검사(빠짐·빈 장면)
  sh("node", ["kit/lint-ko.mjs", dataFile]);         // 말투 검사
  // 12-19 대표 "자동검사에서 거르면 고쳐서 올려야지": 최소 검사(kit/gate.mjs)에 걸리면 실패 항목을 읽어(kit/autofix.mjs)
  //   영상 설정만 바꾼 고침판(episodes/<편>/fix-<n>.json)으로 다시 만든다. 최대 FIX_MAX 번. 검사 기준은 그대로
  const FIX_MAX = +(process.env.CRUISE_FIX_MAX ?? 2);
  let use = dataFile;
  for (let n = 0; ; n++) {
    sh("node", ["kit/make.mjs", use, ep]);           // 목소리·받아 적기 대조·조립·렌더·카드·표지·검사
    stamp(dataFile, ep, startedAt, dataHash);
    // 최소 검사(kit/gate.mjs, 로컬과 같은 코드). 걸리면 결과물을 held/ 로 옮겨 올리기·게시 단계에 안 넘긴다
    try { sh("node", ["kit/gate.mjs", use, ep]); break; }
    catch {
      const out = path.join(ROOT, "episodes", ep, "out");
      const gate = readJson(path.join(out, "gate.json"), null), manifest = readJson(path.join(out, "manifest.json"), null);
      log(`최소 검사 보류(${n + 1}번째): ${(gate?.fails || []).join(" / ").slice(0, 400)}`);
      const fx = n < FIX_MAX && gate ? autoFix(readJson(path.join(ROOT, use), {}), gate, manifest, n) : null;
      if (!fx) { holdOutputs(ep); throw new Error(`최소 검사 보류(episodes/${ep}/out/gate.json)${n ? ` — 자동 고치기 ${n}번 뒤에도` : ""}`); }
      use = path.posix.join("episodes", ep, `fix-${n + 1}.json`);
      fs.writeFileSync(path.join(ROOT, use), JSON.stringify(fx.data, null, 1));
      log(`자동 고치기 ${n + 1}: ${fx.did.join(" / ")}`);
    }
  }
  const verdict = verify(dataFile, ep);
  if (!["pass", "skipped"].includes(verdict)) { holdOutputs(ep); throw new Error(`검사기 판정 ${verdict}`); }
  log(`만들기 끝: ${ep} ${Math.round((Date.now() - t) / 1000)}초, 검사기 ${verdict}`);
  return { ep, id, verdict, files: outputsOf(ep) };
}

// 릴리스 태그(2026-12-09 대장): 실행마다 새 태그. 같은 태그에 덮어쓰면 이번에 만들지 않은 옛 자산(04~07.jpg 등)이 섞여 남았다.
// Actions 에서는 run_id·시도 번호를 붙이고, 로컬에서는 시각을 붙인다
const RUN_TAG = process.env.GITHUB_RUN_ID ? `r${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT || 1}` : `l${Date.now()}`;
const tagOf = (date, slot, ep) => (slot === "manual" ? `cruise-${date}-manual-${ep}` : `cruise-${date}-${slot}`) + "-" + RUN_TAG;

// 12-19 대장 "하루가 비는 일 0": 오늘 저녁 칸이 비었고(만든·게시한 편 없음) 자동 편이 3번 이상 보류됐거나 17시가 지났으면
// 예약함(reserve/)의 다음 예비 편(오늘 이후 날짜, ready·미리 렌더 영상 있음, 아직 안 만든 편)을 오늘 칸에 넣어 만든다.
// 예약함 파일은 고치지 않는다(대장 담당). 돌려주는 값: 예비 편으로 메운 실패 수(실행을 빨간 실패로 끝내지 않게)
function fillFromReserve(now, made) {
  const day = readDay(now.date) || [];
  if (day.some((e) => ["made", "posted"].includes(e.status))) return 0;
  const held = day.filter((e) => e.status === "held").length;
  if (held < 3 && now.time < "17:00") return 0;
  const dir = path.join(ROOT, "reserve");
  if (!fs.existsSync(dir)) return 0;
  const usedFiles = new Set();
  for (let k = -30; k <= 14; k++) for (const e of readDay(addDays(now.date, k)) || []) if (["made", "posted"].includes(e.status)) usedFiles.add(e.data_file);
  const next = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) > now.date).sort()
    .map((f) => ({ f, rv: readJson(path.join(dir, f), null) })).find(({ rv }) => rv?.ready && rv.data_file && rv.video?.url && !usedFiles.has(rv.data_file) && !day.some((e) => e.data_file === rv.data_file && e.status === "held"));
  if (!next) { log("예비 편 없음 — 오늘 칸을 못 채움"); return 0; }
  log(`오늘 칸이 비어 예비 편으로 채움: ${next.rv.data_file} (reserve/${next.f}, 자동 편 보류 ${held}번)`);
  const e = { slot: "evening", time: "19:50", data_file: next.rv.data_file, format: "reserve", status: "planned", note: `예비 편(reserve/${next.f}) — 오늘 자동 편 보류 ${held}번` };
  day.push(e);
  try {
    if (!fs.existsSync(path.join(ROOT, e.data_file)) && fs.existsSync(path.join(QUEUE, e.data_file))) { fs.mkdirSync(path.dirname(path.join(ROOT, e.data_file)), { recursive: true }); fs.copyFileSync(path.join(QUEUE, e.data_file), path.join(ROOT, e.data_file)); } // 보관함에만 있는 정보 파일
    const r = makeOne(e.data_file);
    Object.assign(e, { status: "made", made_at: new Date().toISOString(), release: tagOf(now.date, e.slot, r.ep), episode: r.ep, verifier: r.verdict, ...(prerenderedOf(e.data_file) ? { pre_sha: prerenderedOf(e.data_file).sha256 } : {}) });
    made.push({ ...r, date: now.date, slot: e.slot });
    writeDay(now.date, day);
    return held ? 1 : 0;
  } catch (err) {
    Object.assign(e, { status: "held", note: `예비 편 만들기 실패: ${String(err.message).split("\n")[0].slice(0, 200)}` });
    writeDay(now.date, day);
    return 0;
  }
}

function make() {
  const now = seoulNow();
  const made = [];
  let failed = 0;
  if (process.env.CRUISE_DATA_FILE) {
    // 수동 한 편: 보관함은 건드리지 않는다
    try { made.push({ ...makeOne(process.env.CRUISE_DATA_FILE, process.env.CRUISE_PLAN_FILE || null, true), date: now.date, slot: "manual" }); }
    catch (e) { failed++; console.error(`[run] 실패: ${process.env.CRUISE_DATA_FILE} — ${String(e.message).split("\n")[0]}`); }
  } else {
    // 늦게 들어온 완성 편(12-22 대표 "완성 편 먼저"): 19:40 전, 오늘 칸이 아직 안 올린 자동 편이면 완성 편으로 바꾼다(자동 편은 swapped 로 남김)
    { const day = readDay(now.date); const sw = swapIn({ root: ROOT, queue: QUEUE, today: now.date, time: now.time, day });
      if (sw.skipped?.length) log(`완성 편 건너뜀: ${sw.skipped.map((x) => `${x.file} — ${x.why}`).join(" / ").slice(0, 300)}`);
      if (sw.swapped) { writeDay(now.date, day); log(`늦게 들어온 완성 편으로 바꿈: ${sw.pick.file} → ${sw.pick.data_file}`); } }
    for (const date of [now.date, addDays(now.date, 1)]) {
      const day = readDay(date);
      if (!day) continue;
      // 예약 영상이 바뀐 편(12-19 대장 "예약 9편을 v2 로 교체"): 이미 made 라도 예약의 영상 sha 가 만든 때와 다르면 다시 만든다(게시 전만)
      for (const e of day.filter((x) => x.status === "made")) {
        const pre = prerenderedOf(e.data_file);
        if (!pre) continue;
        let was = e.pre_sha;
        if (!was && e.release) try { was = JSON.parse(execFileSync("curl", ["-fsSL", `https://github.com/${process.env.GITHUB_REPOSITORY || "otongtae-art/cruise-allimi-video"}/releases/download/${e.release}/manifest.json`], { encoding: "utf8" })).prerendered?.sha256; } catch (err) { log(`예약 영상 비교 못 함(${e.data_file}): ${String(err.message).split("\n")[0].slice(0, 120)}`); } // make 단계엔 gh 토큰이 없어 공개 릴리스 주소로 받음(12-19)
        if (was && was !== pre.sha256) { log(`예약 영상이 바뀜 → 다시 만듦: ${e.data_file} (${String(was).slice(0, 8)} → ${pre.sha256.slice(0, 8)})`); Object.assign(e, { status: "planned", note: `예약 영상 바뀜(${String(was).slice(0, 8)}→${pre.sha256.slice(0, 8)}) — 다시 만듦`, old_release: e.release }); writeDay(date, day); }
      }
      for (const e of day.filter((x) => x.status === "planned")) {
        try {
          if (!fs.existsSync(path.join(ROOT, e.data_file)) && fs.existsSync(path.join(QUEUE, e.data_file))) { fs.mkdirSync(path.dirname(path.join(ROOT, e.data_file)), { recursive: true }); fs.copyFileSync(path.join(QUEUE, e.data_file), path.join(ROOT, e.data_file)); }
          const r = makeOne(e.data_file, e.plan_file || null);
          Object.assign(e, { status: "made", made_at: new Date().toISOString(), release: tagOf(date, e.slot, r.ep), episode: r.ep, verifier: r.verdict, ...(prerenderedOf(e.data_file) ? { pre_sha: prerenderedOf(e.data_file).sha256 } : {}) });
          if (r.q4) recordAssets(r.ep, date, e.release, e.data_file);
          made.push({ ...r, date, slot: e.slot });
        } catch (err) {
          failed++;
          Object.assign(e, { status: "held", note: `만들기 실패: ${String(err.message).split("\n")[0].slice(0, 200)}` });
          console.error(`[run] 실패: ${e.data_file} — ${e.note}`);
        }
        writeDay(date, day);
      }
    }
  }
  if (!process.env.CRUISE_DATA_FILE) failed = Math.max(0, failed - fillFromReserve(now, made));
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(made, null, 1));
  fs.writeFileSync(path.join(TMP, "uploads.txt"), made.flatMap((m) => m.files).join("\n"));
  log(`만든 편 ${made.length}, 실패 ${failed}`);
  if (failed) process.exit(1);
}

function release() {
  const made = readJson(STATE, []);
  if (!made.length) return log("올릴 편 없음");
  for (const m of made) {
    const tag = tagOf(m.date, m.slot, m.ep);
    const files = m.files.filter((f) => fs.existsSync(f) && !/\.(wav|m4a|mp3|flac)$/i.test(f));
    // 릴리스 자산은 파일 이름만 남는다: 이름이 겹치면 한쪽이 덮이므로 올리기 전에 실패
    const names = files.map((f) => path.basename(f));
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    if (dup.length) { console.error(`[run] 릴리스 실패 ${tag}: 이름 겹침 ${[...new Set(dup)].join(", ")}`); process.exit(1); }
    // 같은 태그가 이미 있으면(같은 실행 재시도) 지우고 새로 만든다 — 덮어쓰기(--clobber)는 쓰지 않는다
    let exists = true;
    try { execFileSync("gh", ["release", "view", tag], { cwd: ROOT, stdio: "ignore" }); } catch { exists = false; }
    if (exists) { log(`같은 태그가 있어 지우고 다시 만든다: ${tag}`); sh("gh", ["release", "delete", tag, "--yes", "--cleanup-tag"]); }
    sh("gh", ["release", "create", tag, ...files, "--title", `${m.date} ${m.slot} · ${m.id}`, "--notes", `자동 제작(연습 모드). 정보 파일 ${m.id}, 검사기 ${m.verdict}. 커밋 ${RUN_SHA || "?"}, 실행 ${process.env.GITHUB_RUN_ID || "로컬"}.`]);
    // 올린 뒤 검사: 릴리스 자산이 이번 실행에서 만든 파일과 정확히 같아야 한다(남은 옛 자산·빠진 파일 → 실패)
    const got = execFileSync("gh", ["release", "view", tag, "--json", "assets", "--jq", ".assets[].name"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
    const extra = got.filter((n) => !names.includes(n)), missing = names.filter((n) => !got.includes(n));
    if (extra.length || missing.length) { console.error(`[run] 릴리스 검사 실패 ${tag}: 이번 실행이 만들지 않은 자산 [${extra.join(", ")}], 빠진 자산 [${missing.join(", ")}]`); process.exit(1); }
    log(`릴리스 ${tag}: ${files.length}개(자산 목록 일치)`);
  }
}

// 올리기(2026-12-09 대표 승인, 인스타 세션). CRUISE_PUBLISH=1 이면 인스타 릴스 실제 게시, 아니면 기록만(연습 모드).
// 안전장치: 하루 최대 1편 · gate 통과(made, 검사기 pass/skipped)만 · 같은 편 두 번 금지(ledger) · 실패하면 다음 실행에서 다시, 3번째 실패면 publish_failed 로 멈춤.
// ledger 에는 게시물 id(우리 계정 게시물)만 남긴다. 사람 정보는 받지도 남기지도 않는다.
const PUBLISH_MAX_PER_DAY = 1, PUBLISH_MAX_ATTEMPTS = 3;
async function publish() {
  const now = seoulNow();
  const day = readDay(now.date) ?? [];
  // 실제 게시 스위치: 저장소 변수 CRUISE_PUBLISH=1 또는 cloud/autopublish.on(같은 파일이 due.mjs 의 게시 시각 판단도 켬)
  const live = process.env.CRUISE_PUBLISH === "1" || fs.existsSync(path.join(ROOT, "cloud", "autopublish.on"));
  const ledgerF = path.join(QUEUE, "ledger", "posts.json");
  const ledger = readJson(ledgerF, []);
  const save = () => {
    writeDay(now.date, day);
    fs.mkdirSync(path.dirname(ledgerF), { recursive: true });
    fs.writeFileSync(ledgerF, JSON.stringify(ledger, null, 1) + "\n");
  };
  const cu = CATCHUP[now.date], postedToday = day.filter((x) => x.status === "posted" && !x.practice).length; // 하루 몫 보충(12-16)
  const due = day.filter((x) => x.status === "made" && (x.time <= plusMin(now.time, PUBLISH_LEAD_MIN) || (cu && postedToday < 1 && now.time >= cu.from)));
  const MAX_TODAY = cu?.max || PUBLISH_MAX_PER_DAY;
  if (!live) {
    for (const e of due) {
      // 연습 모드: 게시하지 않고 기록만. 게시물 id·사람 정보는 없다
      Object.assign(e, { status: "posted", practice: true, posted_at: new Date().toISOString() });
      ledger.push({ date: now.date, slot: e.slot, data_file: e.data_file, release: e.release, practice: true });
      log(`연습 모드 기록: ${e.data_file}`);
    }
    return save();
  }

  const { buildCaption, publishReel, assetUrls, pickTrendingAudio } = await import("./instagram.mjs");
  const token = process.env.INSTAGRAM_ACCESS_TOKEN, igUserId = process.env.INSTAGRAM_USER_ID;
  if (!token || !igUserId) { console.error("[run] INSTAGRAM_ACCESS_TOKEN·INSTAGRAM_USER_ID 없음 — 게시하지 않음"); process.exit(1); }
  const repo = process.env.GITHUB_REPOSITORY || "otongtae-art/cruise-allimi-video";
  const realPost = (l) => !l.practice && (l.ig_media_id || l.ig_container);
  let failed = 0;
  for (const e of due) {
    const rp = prerenderedOf(e.data_file)?.repost; // 예약 repost: 예전 자동판 게시는 막지 않음(미리 렌더 판을 한 번 더). 미리 렌더 판끼리는 막음
    if (ledger.some((l) => realPost(l) && l.data_file === e.data_file && !(rp && !l.prerendered))) {
      Object.assign(e, { status: "posted", note: "이미 게시한 편(ledger) — 다시 올리지 않음" });
      log(`건너뜀(이미 게시): ${e.data_file}`);
      continue;
    }
    if (ledger.filter((l) => realPost(l) && l.date === now.date).length >= MAX_TODAY && !e.ig_container) {
      Object.assign(e, { status: "held", note: `하루 최대 ${MAX_TODAY}편: 오늘 이미 게시함` });
      log(`보류(하루 ${MAX_TODAY}편): ${e.data_file}`);
      continue;
    }
    if (!["pass", "skipped"].includes(e.verifier ?? "skipped")) {
      Object.assign(e, { status: "held", note: `검사기 판정 ${e.verifier} — 게시 안 함` });
      continue;
    }
    // 자동 쓰기 편의 정보 파일은 보관함(queue/data/)에 함께 둔다(2026-12-14). 저장소에 있으면 그쪽이 먼저
    const data = readJson(path.join(ROOT, e.data_file), null) ?? readJson(path.join(QUEUE, e.data_file), null);
    // 기획안 v2(12-27 게시분부터)는 게시 날짜로 정한다. '아무 댓글' 시험 주(cloud/comment-any.on)면 안내 문구가 바뀌고 장부에 comment_mode 로 남는다
    const commentMode = fs.existsSync(path.join(ROOT, "cloud", "comment-any.on")) ? "any" : "keyword";
    const { caption, problems } = data ? buildCaption(data, { date: now.date, any: commentMode === "any" }) : { problems: ["정보 파일을 읽을 수 없음"] };
    if (problems.length) {
      failed++;
      Object.assign(e, { status: "held", note: `캡션 검사: ${problems.join("; ").slice(0, 200)}` });
      console.error(`[run] 보류(캡션): ${e.data_file} — ${e.note}`);
      save();
      continue;
    }
    let names = [];
    try { names = execFileSync("gh", ["release", "view", e.release, "--json", "assets", "--jq", ".assets[].name"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean); } catch {}
    const { videoUrl, coverUrl } = assetUrls(repo, e.release, names);
    if (!videoUrl) {
      failed++;
      Object.assign(e, { status: "held", note: `릴리스 ${e.release} 에 릴스 영상(-reels.mp4) 없음` });
      save();
      continue;
    }
    // 배경음악은 항상 릴스 음원(대표 2026-12-14). 릴스판 영상에는 코드 음악을 넣지 않았으니(make CRUISE_IG_MUSIC) 못 붙이면 올리지 않는다
    // 미리 렌더한 예약 편도 자동 편과 똑같이 릴스 음원을 붙인다(대표 12-17 "인스타음원 붙여야하는데", 영상엔 목소리·효과음만).
    // 원본 소리는 IG_AUDIO.video_volume 100 으로 그대로, 음원은 audio_volume 30 으로 깔린다. prerendered 는 기록만
    const prerendered = !!(e.prerendered || prerenderedOf(e.data_file));
    if (prerendered) e.prerendered = true;
    let audioId = e.ig_audio_id || null;
    if (!audioId && !e.ig_container && process.env.CRUISE_IG_MUSIC !== "0") {
      let pick;
      try { pick = await pickTrendingAudio({ token, igUserId }); } catch (err) { pick = { audio: null, why: String(err.message).split("\n")[0].slice(0, 160) }; }
      if (!pick.audio) {
        failed++;
        Object.assign(e, { status: "held", note: `릴스 음원을 못 붙여 게시 보류: ${pick.why}` });
        console.error(`[run] ${e.note}`);
        save();
        continue;
      }
      audioId = pick.audio.audio_id;
      Object.assign(e, { ig_audio_id: audioId, ig_audio: `${pick.audio.artist} - ${pick.audio.title}`.slice(0, 120) });
      log(`릴스 음원: ${e.ig_audio}`);
    }
    e.publish_attempts = (e.publish_attempts || 0) + 1;
    try {
      const r = await publishReel({ token, igUserId, videoUrl, coverUrl, caption, audioId, resume: { container: e.ig_container },
        onContainer: (c) => { e.ig_container = c; save(); } });
      const at = new Date().toISOString();
      Object.assign(e, { status: "posted", practice: false, posted_at: at, ig_media_id: r.media_id });
      // 댓글 '정리본' → DM 으로 갈 그 편의 정리본을 보관함에 남겨 둔다(cloud/dm-pack.mjs, 같은 정보 파일). 보낼 때도 같은 함수로 다시 만든다
      try {
        const { buildDmPack } = await import("./dm-pack.mjs");
        const pk = buildDmPack(data);
        const pf = path.join("packs", path.basename(e.data_file, ".json") + ".txt");
        fs.mkdirSync(path.join(QUEUE, "packs"), { recursive: true });
        fs.writeFileSync(path.join(QUEUE, pf), pk.text + "\n");
        Object.assign(e, { dm_pack: pf, ...(pk.problems.length ? { dm_pack_problems: pk.problems.join("; ").slice(0, 200) } : {}) });
      } catch (err) { console.error(`[run] 정리본 못 만듦: ${String(err.message).slice(0, 160)}`); }
      delete e.note;
      ledger.push({ date: now.date, slot: e.slot, data_file: e.data_file, release: e.release, practice: false,
        ig_media_id: r.media_id, ...(r.media_id ? {} : { ig_container: r.container }), ...(prerendered ? { prerendered: true } : {}), comment_mode: commentMode, posted_at: at });
      log(`게시함: ${e.data_file} → 게시물 ${r.media_id || "(지난 실행에서 게시됨)"}`);
    } catch (err) {
      failed++;
      const msg = String(err.message).split("\n")[0].slice(0, 200);
      if (e.publish_attempts >= PUBLISH_MAX_ATTEMPTS) Object.assign(e, { status: "publish_failed", note: `게시 실패 ${e.publish_attempts}번 — 멈춤: ${msg}` });
      else e.note = `게시 실패 ${e.publish_attempts}번째(다음 실행에서 다시): ${msg}`;
      console.error(`[run] ${e.note}`);
    }
    save();
  }
  save();
  if (failed) process.exit(1);
}

const steps = { make, release, publish };
if (!steps[step]) { console.error("사용: node cloud/run.mjs make|release|publish"); process.exit(2); }
await steps[step]();
