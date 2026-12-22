// 항구 사진 찾기(2026-12-19 대장: "항구 줄이면 그 항구 사진 전체 화면 + 큰 글자").
// cloud/write.mjs 가 항구 장면에 place {ko, en} 를 남기면 kit/make.mjs 가 이 파일로 위키미디어 공용 사진을 찾는다(키 없음).
//   그 항구 도시의 위키데이터 대표 사진(P18) → 영어 위키백과 문서 대표 사진 순서.
//   동음이의 문서(예: Cartagena)는 그 문서가 가리키는 "<이름>, ○○" 문서들 가운데 같은 일정의 다른 항구(near)와 가장 가까운 곳으로 고른다.
//   공용 전체 검색은 쓰지 않는다(시험해 보니 고래·개구리·옛 지도가 나옴).
// 쓸 수 있는 사진: jpg, 가로 사진, 가로 1600px 이상, CC BY·CC BY-SA·CC0·퍼블릭 도메인(NC·ND 는 뺌), 지도·깃발·문장·몽타주·그림은 뺌.
// 결과는 kit/photos.mjs 와 같은 모양({file, place, kind:"port", see, w, h, author, license, license_url, page, title, url}).
// 화면에는 출처를 적지 않는다(대표 12-17). 작가·라이선스는 manifest.photos·유튜브 설명에 남는다(make.mjs).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "sources", "photos", "_ports.json"); // 저장소에 안 올라감(.gitignore 허용 목록 밖)
const UA = { "User-Agent": "cruise-allimi-video/1.0" };
const LIC_OK = /^(CC BY(-SA)? \d(\.\d)?( [a-z]{2})?|CC0( 1\.0)?|Public domain)$/i;
const BAD_NAME = /map|flag|coat|seal|logo|locator|montage|collage|plan of|engraving|survey|drawing|painting|btv1b|\.svg|\.png|\.gif|\.tif/i;

// 위키미디어는 빠르게 여러 번 부르면 "too many requests"·"too busy" 를 돌려준다 — 하나씩, 사이를 띄우고, 막히면 기다렸다 다시
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (url) => {
  for (let k = 0; ; k++) {
    await sleep(500);
    let r, t; try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) }); t = await r.text(); } catch (e) { if (k >= 3) throw e; await sleep(4000 * (k + 1)); continue; } // 응답이 멈추면 30초 뒤 다시
    let j = null; try { j = JSON.parse(t); } catch {}
    if (r.ok && j && !j.error) return j;
    if (k >= 3) throw new Error(`위키미디어 ${r.status} ${t.slice(0, 80)}`);
    await sleep(4000 * (k + 1));
  }
};
const wp = (q) => get(`https://en.wikipedia.org/w/api.php?format=json&action=query&redirects=1&${q}`);
const strip = (s) => String(s || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

// 위키백과 문서: 대표 사진·위키데이터 번호(동음이의·없는 문서면 null)
export async function page(title) {
  const j = await wp(`prop=pageimages|pageprops&piprop=name&ppprop=disambiguation|wikibase_item&titles=${encodeURIComponent(title)}`);
  const pg = Object.values(j.query?.pages || {})[0];
  if (!pg || pg.missing !== undefined || pg.pageprops?.disambiguation !== undefined) return null;
  return { title: pg.title, lead: pg.pageimage || null, qid: pg.pageprops?.wikibase_item || null };
}

// 파일들의 크기·라이선스를 읽어 쓸 수 있는 것만(넣은 순서 그대로)
export async function infos(files) {
  if (!files.length) return [];
  const j = await get(`https://commons.wikimedia.org/w/api.php?format=json&action=query&prop=imageinfo&iiprop=url|size|extmetadata&titles=${files.map((f) => encodeURIComponent(`File:${f}`)).join("|")}`);
  const out = [];
  for (const pg of Object.values(j.query?.pages || {})) {
    const ii = pg.imageinfo?.[0]; if (!ii) continue;
    const md = ii.extmetadata || {}, lic = strip(md.LicenseShortName?.value), name = pg.title.replace(/^File:/, "");
    if (!/\.jpe?g$/i.test(name) || BAD_NAME.test(name)) continue;
    if (!(ii.width >= 1600 && ii.width >= ii.height * 1.2)) continue;
    if (!LIC_OK.test(lic) || /NC|ND/.test(lic)) continue;
    out.push({ name, url: ii.url, w: ii.width, h: ii.height, page: ii.descriptionurl, license: /public domain/i.test(lic) ? "Public domain" : lic.replace(/ 1\.0$/, ""), license_url: md.LicenseUrl?.value || "", author: strip(md.Artist?.value).slice(0, 80) || "위키미디어 공용" });
  }
  const norm = (s) => s.replace(/_/g, " ");
  return files.map((f) => out.find((o) => norm(o.name) === norm(f))).filter(Boolean);
}

const coords = async (titles) => {
  const j = await wp(`prop=coordinates&titles=${titles.map(encodeURIComponent).join("|")}`);
  const m = {}; for (const p of Object.values(j.query?.pages || {})) if (p.coordinates?.[0]) m[p.title] = p.coordinates[0]; return m;
};
const dist = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

// 동음이의 문서 → 같은 일정의 다른 항구와 가장 가까운 "<이름>, ○○"
async function resolveAmbiguous(en, near) {
  const j = await wp(`prop=links&pllimit=100&plnamespace=0&titles=${encodeURIComponent(en)}`);
  const cands = Object.values(j.query?.pages || {}).flatMap((p) => p.links || []).map((l) => l.title).filter((t) => t.toLowerCase().startsWith(`${en.toLowerCase()}, `)).slice(0, 30);
  if (!cands.length || !near.length) return null;
  const c = await coords(cands), n = await coords(near.slice(0, 10)), ref = Object.values(n);
  if (!ref.length) return null;
  const best = Object.entries(c).map(([t, xy]) => [t, Math.min(...ref.map((r) => dist(xy, r)))]).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] < 25 ? page(best[0]) : null; // 25도(약 2,500km) 넘게 떨어지면 엉뚱한 곳 — 안 씀
}

// 항구 하나의 후보 사진들(앞이 더 좋은 것). 못 찾으면 [] — 그 장면은 다른 볼거리(배 사진·클립)로
//   near: 같은 일정의 다른 항구 영어 이름들(동음이의 풀기용)
export async function portPhotos(en, ko, near = [], max = 3) {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  if (cache[en] && (cache[en].length >= max || (cache[`${en}#max`] || cache[en].length) >= max)) return cache[en].slice(0, max); // #max: 몇 장까지 찾아봤는지(예전엔 1장만 찾던 것도 있음)
  let pg = await page(en).catch(() => null);
  if (!pg) pg = await resolveAmbiguous(en, near.filter((x) => x && x !== en)).catch(() => null);
  if (!pg) return [];
  const files = [];
  if (pg.qid) {
    const w = await get(`https://www.wikidata.org/w/api.php?format=json&action=wbgetclaims&property=P18&entity=${pg.qid}`).catch(() => null);
    for (const c of w?.claims?.P18 || []) if (c.mainsnak?.datavalue?.value) files.push(c.mainsnak.datavalue.value);
  }
  if (pg.lead) files.push(pg.lead);
  const ok = await infos([...new Set(files.map((f) => f.replace(/_/g, " ")))]).catch(() => []);
  const res = ok.slice(0, max).map((o, k) => ({
    file: `port-${slug(en)}-${String(k + 1).padStart(2, "0")}.jpg`, place: [ko], kind: "port", see: `${pg.title} port city view`,
    w: Math.round(o.w * 2200 / o.h), h: 2200, author: o.author, license: o.license, license_url: o.license_url, page: o.page, title: o.name, url: o.url,
  }));
  if (res.length) { mkdirSync(dirname(CACHE), { recursive: true }); cache[en] = res; cache[`${en}#max`] = max; writeFileSync(CACHE, JSON.stringify(cache, null, 1)); } // 못 찾은 것은 남기지 않음(다음에 다시)
  return res;
}

export { get, slug };
