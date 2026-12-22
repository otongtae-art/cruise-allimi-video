// 배 사진 더 찾기(12-21 대장: "같은 실제 영상 컷 반복 — 창고가 작아서 못 채우면 그 배·그 항구 사진(커먼즈)으로").
// 그 배의 위키백과 문서 → 위키데이터 P373(공용 분류 이름) → 그 분류 안 사진 파일들(그 배 한 척만 찍힌 분류라 다른 배가 섞이지 않음).
// 쓸 수 있는 사진 조건은 kit/portphoto.mjs 와 같음(jpg·가로·1600px 이상·CC BY/BY-SA/CC0/PD, 지도·로고 등 제외).
// 결과 캐시: sources/photos/_shipcat.json (저장소에 안 올라감). 파일: sources/photos/ships/<slug>-cNN.jpg (세로 2200px 로 줄여 받음)
//   node kit/shipphoto.mjs "MSC Bellissima" [최대 개수]
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { page, infos, get, slug } from "./portphoto.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "sources", "photos", "_shipcat.json");
// 파일 이름으로 무엇이 보이는지(장면 설명 see·고르기용)
const KIND = [[/cabin|stateroom|suite|balcony cabin/i, "cabin"], [/restaurant|dining|buffet|bar\b|lounge|caf[eé]/i, "dining"], [/pool|deck|waterslide|aqua|sun ?deck|jogging/i, "deck"], [/atrium|promenade|galleria|theat(er|re)|lobby|shop|casino|interior/i, "onboard"]];
const kindOf = (name) => (KIND.find(([re]) => re.test(name)) || [null, "exterior"])[1];
export async function shipPhotos(en, max = 24) {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  if (cache[en]) return cache[en];
  let pg = await page(en).catch(() => null); if (!pg?.qid && !/\(ship/.test(en)) pg = await page(`${en} (ship)`).catch(() => null); // "Diamond Princess" 는 동음이의 문서
  if (!pg?.qid) return [];
  const w = await get(`https://www.wikidata.org/w/api.php?format=json&action=wbgetclaims&property=P373&entity=${pg.qid}`).catch(() => null);
  const cat = w?.claims?.P373?.[0]?.mainsnak?.datavalue?.value; if (!cat) return [];
  // 분류(예: "IMO 9760524") 안 사진 + 한 단계 아래 하위 분류(연도별·실내 등, 15개까지)
  const members = async (c, type) => ((await get(`https://commons.wikimedia.org/w/api.php?format=json&action=query&list=categorymembers&cmtype=${type}&cmlimit=200&cmtitle=${encodeURIComponent(c)}`).catch(() => null))?.query?.categorymembers || []).map((m) => m.title);
  const cats = [`Category:${cat}`, ...(await members(`Category:${cat}`, "subcat")).filter((c) => !/maps|logos|models|postcards|drawings|videos|covid|coronavirus|quarantine|accident|fire|wreck/i.test(c)).slice(0, 15)];
  const files = [];
  for (const c of cats) for (const t of await members(c, "file")) { const n = t.replace(/^File:/, ""); if (/\.jpe?g$/i.test(n) && !files.includes(n)) files.push(n); }
  const ok = [];
  for (let i = 0; i < files.length && ok.length < max; i += 15) ok.push(...(await infos(files.slice(i, i + 15)).catch(() => [])));
  // 같은 사진의 잘라 낸 판은 하나만, 배 이름도 갑판·실내 낱말도 없는 사진(조선소 전경 등)은 뺌
  const base = (n) => n.replace(/\s*\(cropped\)/i, "").replace(/\.jpe?g$/i, "").toLowerCase(), toks = en.replace(/\(.*\)/, "").trim().toLowerCase().split(/\s+/), seen = new Set();
  const good = ok.filter((o) => { const b = base(o.name); if (seen.has(b)) return false; seen.add(b); return toks.some((t) => b.includes(t)) || kindOf(o.name) !== "exterior"; });
  const res = good.slice(0, max).map((o, k) => ({ file: `${slug(en)}-c${String(k + 1).padStart(2, "0")}.jpg`, kind: kindOf(o.name), see: `${en} cruise ship${kindOf(o.name) === "exterior" ? "" : " " + kindOf(o.name)}: ${o.name.replace(/\.jpe?g$/i, "").replace(/[_()]/g, " ").replace(/\s+/g, " ").slice(0, 70)}`, w: Math.round(o.w * 2200 / o.h), h: 2200, author: o.author, license: o.license, license_url: o.license_url, page: o.page, title: o.name, url: o.url, category: cat }));
  if (res.length) { mkdirSync(dirname(CACHE), { recursive: true }); cache[en] = res; writeFileSync(CACHE, JSON.stringify(cache, null, 1)); }
  return res;
}
// 받기(없을 때만). 실패하면 null
export function fetchPhoto(p, dir = join(ROOT, "sources", "photos", "ships")) {
  const dst = join(dir, p.file); if (existsSync(dst)) return dst;
  mkdirSync(dir, { recursive: true }); const raw = dst + ".raw";
  try { execFileSync("curl", ["-sfL", "--max-time", "120", "--retry", "3", "-A", "cruise-allimi-video/1.0", "-o", raw, p.url]); execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-vf", "scale=-2:'min(2200,ih)'", "-q:v", "3", dst]); return dst; } catch { return null; } finally { try { unlinkSync(raw); } catch {} }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await shipPhotos(process.argv[2], +(process.argv[3] || 24));
  for (const p of r) console.log(p.kind.padEnd(9), p.file, p.license, "|", p.title);
}
