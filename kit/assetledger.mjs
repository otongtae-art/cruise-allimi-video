// 소재 장부(대표 2026-12-19 "계속 똑같은 영상을 반복하고 글만 바뀌는 느낌"):
// 영상에 쓴 사진·영상 파일을 sha256 으로 적어 두고, 최근 30일 안에 쓴 컷은 다시 못 쓰게 한다.
// 한 편 안에서 같은 컷 두 번 금지, 공용 분위기 컷(물살·난간·하늘·수평선)은 한 편에 최대 1개.
//   node kit/assetledger.mjs check <편 폴더(index.html)> [--date 2026-12-19] [--json out.json]
//   node kit/assetledger.mjs record <편 폴더> --date 2026-12-19 --release <릴리스> --data <정보 파일>
//   node kit/assetledger.mjs backfill   (cruise-queue 의 실게시 기록 → 릴리스 manifest 의 클립·사진으로 장부 채움)
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "fs";
import { join, dirname, basename, resolve } from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";
import { execFileSync } from "child_process";
import { CLIPS } from "./clips.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LEDGER = process.env.CRUISE_ASSET_LEDGER || join(ROOT, "data", "asset-ledger.json");
const DAYS = 30, MOOD_MAX = 1;
export const MOOD_RE = /wake|deck-|horizon|sunset-sea|ship-night-calm|sky|railing|seaday/i; // 배·장소가 안 보이는 공용 분위기 컷
// 분위기 컷이 그 편의 주제일 때만 여는 예외(대장이 편마다 직접 적음). 여기 맞는 컷만 개수에서 빼고, 같은 컷 두 번·30일 검사는 그대로.
const MOOD_TOPIC = [{ ep: "cruise-live/epF", re: /wake/i, why: "2027-01-03 배 뒤 하얀 물길 편 — 물길이 주제(대장 2026-12-23)" }];
export const isMood = (name) => MOOD_RE.test(String(name)) || CLIPS[String(name).split("/").pop()]?.kind === "sea";
// 최근 30일 안에 쓴 소재 이름(템플릿이 새 소재를 먼저 고르게, 12-19 대장)
export function recentNames(date = today()) { try { return new Set(load().entries.filter((e) => daysBetween(e.date, date) < DAYS && daysBetween(e.date, date) >= 0).map((e) => e.name)); } catch { return new Set(); } }
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const load = () => (existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { note: "소재 장부 — kit/assetledger.mjs", entries: [] });
const save = (l) => writeFileSync(LEDGER, JSON.stringify(l, null, 1) + "\n");
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);

// 편 폴더에서 화면에 쓰인 소재(img·video src). 배경 블러판 같은 파생 파일도 원본과 같은 컷으로 본다(-v·-bg 꼬리 제거).
export function assetsOf(ep) {
  const htmls = [join(ep, "index.html"), ...(existsSync(join(ep, "compositions")) ? readdirSync(join(ep, "compositions")).filter((f) => f.endsWith(".html")).map((f) => join(ep, "compositions", f)) : [])];
  const out = [];
  for (const h of htmls) {
    if (!existsSync(h)) continue;
    for (const m of readFileSync(h, "utf8").matchAll(/<(?:img|video)[^>]*\bsrc="([^"]+)"/g)) {
      const f = join(ep, m[1]);
      if (!existsSync(f) || /fonts?\//.test(m[1])) continue;
      out.push({ name: basename(m[1]), file: f, sha256: sha(f), mood: MOOD_RE.test(m[1]) || CLIPS[basename(m[1])]?.kind === "sea" });
    }
  }
  return out;
}

export function check(ep, date = today(), ledger = load()) {
  const A = assetsOf(ep), fails = [], warns = [];
  const recent = ledger.entries.filter((e) => daysBetween(e.date, date) < DAYS && daysBetween(e.date, date) >= 0 && resolve(e.ep || "") !== resolve(ep));
  const seen = new Map();
  for (const a of A) {
    const key = a.sha256;
    if (seen.has(key)) fails.push(`한 편 안에서 같은 컷 두 번: ${a.name} (= ${seen.get(key)})`);
    seen.set(key, a.name);
    const hit = recent.find((e) => e.sha256 === a.sha256 || (!e.sha256 && e.name === a.name));
    if (hit) fails.push(`최근 ${DAYS}일 안에 쓴 컷: ${a.name} — ${hit.date} ${hit.release || hit.ep || ""}`);
  }
  const topic = MOOD_TOPIC.find((t) => resolve(ep).replace(/\\/g, "/").endsWith("/" + t.ep));
  const mood = A.filter((a) => a.mood && !topic?.re.test(a.name));
  if (mood.length > MOOD_MAX) fails.push(`분위기 컷(물살·난간·하늘) ${mood.length}개 > ${MOOD_MAX}: ${mood.map((a) => a.name).join(", ")}`);
  return { pass: !fails.length, fails, warns, assets: A.map(({ file, ...x }) => x), checked_against: recent.length };
}

function record(ep, date, release, dataFile) {
  const l = load();
  for (const a of assetsOf(ep)) l.entries.push({ date, name: a.name, sha256: a.sha256, ep: ep.replace(/\\/g, "/"), release, data_file: dataFile });
  save(l);
  console.log(`장부에 ${assetsOf(ep).length}개 적음 → ${LEDGER}`);
}

// 실게시 기록(cruise-queue ledger/posts.json) → 릴리스 manifest 의 클립·사진 이름 → 로컬 sources 에서 sha
function backfill() {
  const posts = JSON.parse(execFileSync("git", ["show", "origin/cruise-queue:ledger/posts.json"], { cwd: ROOT, encoding: "utf8" })).filter((p) => !p.practice && p.release);
  const dirs = ["sources/pexels-graded", "sources/pexels", "sources/photos"].map((d) => join(ROOT, d));
  const find = (n) => dirs.map((d) => join(d, n)).find((f) => existsSync(f) && statSync(f).isFile());
  const l = load();
  for (const p of posts) {
    let m;
    try { m = JSON.parse(execFileSync("curl", ["-fsSL", `https://github.com/otongtae-art/cruise-allimi-video/releases/download/${p.release}/manifest.json`], { encoding: "utf8" })); } catch { console.log("manifest 못 받음:", p.release); continue; }
    const names = new Set([...(m.stock?.clips || []), ...(m.photos || []).map((x) => x.file || x), ...(m.covers || []).map((c) => c.photo).filter(Boolean), ...(m.beats || []).map((b) => b.photo || b.clip).filter(Boolean)]);
    for (const n of names) {
      if (typeof n !== "string" || l.entries.some((e) => e.release === p.release && e.name === n)) continue;
      const f = find(n);
      l.entries.push({ date: p.date, name: n, sha256: f ? sha(f) : null, release: p.release, data_file: p.data_file, from: "backfill" });
    }
    if (m.prerendered?.sha256 && !l.entries.some((e) => e.sha256 === m.prerendered.sha256)) l.entries.push({ date: p.date, name: basename(m.prerendered.url || "prerendered.mp4"), sha256: m.prerendered.sha256, release: p.release, data_file: p.data_file, from: "backfill-prerendered" });
  }
  save(l);
  console.log(`장부 ${l.entries.length}줄 (${LEDGER})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ep] = process.argv.slice(2);
  if (cmd === "backfill") backfill();
  else if (cmd === "record") record(ep, arg("--date", today()), arg("--release"), arg("--data"));
  else if (cmd === "check") {
    const r = check(ep, arg("--date", today()));
    console.log(`== 소재 장부: ${r.pass ? "PASS" : "FAIL"} (컷 ${r.assets.length}개, 최근 ${DAYS}일 기록 ${r.checked_against}줄과 비교)`);
    for (const f of r.fails) console.log(" FAIL " + f);
    if (arg("--json")) writeFileSync(arg("--json"), JSON.stringify(r, null, 1));
    process.exit(r.pass ? 0 : 1);
  } else { console.error("사용: node kit/assetledger.mjs check|record|backfill <편 폴더>"); process.exit(2); }
}
