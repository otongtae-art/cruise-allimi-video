// 영상 컷 출처 목록(2026-12-23 대장): 저작자 표시가 조건인 영상 컷(CC BY 등)을 쓴 편의 출처를 한 파일에 모은다.
//   data/credits/video-clips.json — 원본 영상마다 한 줄. 홈페이지 /credits 는 이 목록만 읽는다(사진은 kit/photos.mjs).
//   편별 정보 파일의 video.credits 칸이 원본이고, 이 목록은 그것을 모은 것(build 로 다시 만든다).
//   화면·게시글·편 페이지에는 출처를 적지 않는다(대표 12-17). 표시가 필요 없는 것(Pexels·CC0·퍼블릭 도메인)은 넣지 않는다.
// 사용: node kit/clipcredits.mjs build        — data/*.json 의 video.credits 로 목록을 다시 씀
//       node kit/clipcredits.mjs check <data>  — 그 편의 출처가 목록에 다 있는지(없으면 경고 줄, 종료 코드 0)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIST = path.join(ROOT, "data", "credits", "video-clips.json");
const FREE = /pexels|cc0|public domain|퍼블릭 도메인/i;
export const needsCredit = (c) => !!c && !FREE.test(String(c.license || ""));
const key = (u) => String(u || "").trim().replace(/[?&](si|feature)=[^&]*/g, "");

export function load(file = LIST) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { clips: [] }; }
}

// 그 편이 쓴 표시 필요 출처 중 목록에 없는 것(없거나 used_in 에 이 편 slug 가 없음). 반환: 경고 문장 배열
export function missingFor(data, list = load()) {
  const out = [];
  for (const c of (data?.video?.credits || []).filter(needsCredit)) {
    const it = (list.clips || list.items || []).find((x) => key(x.url) === key(c.url));
    if (!it) out.push(`영상 출처가 목록(data/credits/video-clips.json)에 없음: ${c.author || "?"} ${c.url || ""}`);
    else if (data.slug && !(it.used_in || []).includes(data.slug)) out.push(`영상 출처 목록의 used_in 에 이 편(${data.slug})이 없음: ${c.author || "?"} ${c.url || ""}`);
  }
  return out;
}

// data/*.json 의 video.credits 를 모아 목록을 만든다(같은 원본은 한 줄, 쓴 편 slug 를 모음). 손으로 넣은 줄(manual: true)은 남긴다.
export function build({ root = ROOT, file = LIST } = {}) {
  const prev = load(file), byUrl = new Map();
  for (const it of prev.clips || prev.items || []) if (it.manual) byUrl.set(key(it.url), { ...it, used_in: [...(it.used_in || [])] });
  const dir = path.join(root, "data");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json") && !x.startsWith("zz-")).sort()) {
    let d; try { d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
    for (const c of (d?.video?.credits || []).filter(needsCredit)) {
      const k = key(c.url); if (!k) continue;
      const it = byUrl.get(k) || { title: c.title, author: c.author, url: c.url, license: c.license, license_url: c.license_url, changes: c.changes || "잘라서 색 보정·글자 얹음", used_in: [] };
      if (d.slug && !it.used_in.includes(d.slug)) it.used_in.push(d.slug);
      byUrl.set(k, it);
    }
  }
  const items = [...byUrl.values()].sort((a, b) => String(a.author).localeCompare(String(b.author)) || String(a.title).localeCompare(String(b.title)));
  const out = { schema: 1, note: "저작자 표시가 조건인 영상 컷의 원본(원본 영상마다 한 줄). 홈페이지 /credits 가 읽는다. 원본은 각 편 정보 파일의 video.credits — kit/clipcredits.mjs build 로 다시 만든다.", clips: items };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, f] = process.argv.slice(2);
  if (cmd === "build") { const o = build(); console.log(`영상 출처 목록: ${o.clips.length}줄 → ${path.relative(ROOT, LIST)}`); }
  else if (cmd === "check" && f) {
    const d = JSON.parse(fs.readFileSync(f, "utf8")), w = missingFor(d);
    console.log(w.length ? w.map((x) => `경고: ${x}`).join("\n") : `영상 출처: ${(d.video?.credits || []).filter(needsCredit).length}개, 목록에 다 있음`);
  } else { console.log("사용: node kit/clipcredits.mjs build | check <data.json>"); process.exit(2); }
}
