// 일정마다 사진 자동 채우기(2026-12-19 대장 "일정 사진 77% 없음 → 위키미디어 커먼즈에서 배 이름으로, 라이선스 기록, 없으면 항구 사진").
// robots 지키기: commons·wikipedia 의 /w/api.php·Special:Search 는 금지라 쓰지 않는다.
//   1) en.wikipedia.org/wiki/<배 이름> 문서(배 정보 상자 있을 때만)의 대표 사진 파일 이름
//   2) commons.wikimedia.org/wiki/File:<파일> 화면에서 라이선스(짧은 이름·주소)·저작자·원본 주소
//   3) 배 사진이 없으면 출발 항구: ko.wikipedia.org/wiki/<항구 이름> 대표 사진(같은 방법)
// 자유 라이선스(CC0·퍼블릭 도메인·CC BY·CC BY-SA)만 쓴다. 결과는 data/catalog/_photos.json 에 쌓아 두고 30일마다 다시 본다.
import fs from 'node:fs';
import { get } from './lib/http.mjs';

const GAP = 2000;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const dec = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&#95;/g, '_').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
const FREE = /^(CC0|Public domain|PD|CC BY(-SA)? [\d.]+|KOGL Type 1)/i; // KOGL 1유형 = 공공누리 출처표시(상업 이용 가능)

function titleCase(name) {
  return String(name || '').trim().split(/\s+/).map((w) => (/^msc$/i.test(w) ? 'MSC' : w)).join(' ');
}

async function infoboxFile(wikiHost, title, mustBeShip) {
  let r;
  try { r = await get(`https://${wikiHost}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, { minGapMs: GAP }); } catch { return null; }
  if (r.status !== 200) return null;
  const t = String(r.text);
  const box = t.indexOf('class="infobox');
  if (box < 0) return null;
  const boxText = t.slice(box, box + 20000);
  if (mustBeShip && !/Class and type|Ship name|Tonnage|Gross tonnage/i.test(boxText)) return null;
  // 정보 상자 안 첫 '사진'(jpg·webp). 깃발·문장·지도·로고·위치도는 건너뛴다
  const JUNK = /flag|emblem|coat_of_arms|seal|logo|map|locator|location|symbol|깃발|휘장|문장|지도|위치/i;
  for (const m of boxText.matchAll(/href="(?:https:\/\/[^/]+)?\/wiki\/(?:File|파일):([^"]+)"/g)) {
    const f = decodeURIComponent(m[1]);
    if (/\.(jpe?g|webp)$/i.test(f) && !JUNK.test(f)) return { file: f, article: r.url };
  }
  return null;
}

async function commonsInfo(file) {
  let r;
  try { r = await get(`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`, { minGapMs: GAP }); } catch { return null; }
  if (r.status !== 200) return null; // 위키백과에만 있는 파일(대개 비자유)은 쓰지 않는다
  const t = String(r.text);
  const short = dec((t.match(/class="licensetpl&#95;short"[^>]*>([^<]*)/) || [])[1]);
  const link = dec((t.match(/class="licensetpl&#95;link"[^>]*>([^<]*)/) || [])[1]) || (t.match(/<link rel="license" href="([^"]+)"/) || [])[1] || null;
  const author = dec((t.match(/id="fileinfotpl&#95;aut"[^>]*>[\s\S]*?<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/) || [])[1]).slice(0, 120) || null;
  const orig = (t.match(/class="fullImageLink" id="file"><a href="(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^"?]+))/) || []);
  if (!orig[1] || !short || !FREE.test(short)) return null;
  const name = orig[4];
  const thumb = /\.(jpe?g|png|webp)$/i.test(name) ? `https://upload.wikimedia.org/wikipedia/commons/thumb/${orig[2]}/${orig[3]}/${name}/1280px-${name}` : orig[1];
  return { url: thumb, original_url: orig[1], page_url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`, license: short, license_url: link, author };
}

export async function fillPhotos(sailings, { stateFile, today, budget = Number(process.env.PHOTO_BUDGET || 60), offline = false }) {
  const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { ships: {}, ports: {} };
  const fails = [];
  let used = 0, newShip = 0, newPort = 0;
  const stale = (e) => !e || days(e.checked_at, today) > (e.none ? 14 : 30);
  if (!offline) {
    const ships = [...new Set(sailings.map((s) => s.ship_en || s.ship).filter((n) => n && /^[A-Za-z]/.test(n)))];
    for (const n of ships) {
      if (used >= budget) break;
      if (!stale(st.ships[n])) continue;
      used++;
      try {
        let hit = null;
        for (const title of [titleCase(n), `${titleCase(n)} (ship)`]) {
          const f = await infoboxFile('en.wikipedia.org', title, true);
          if (f) { const c = await commonsInfo(f.file); if (c) { hit = { ...c, article_url: f.article }; break; } }
        }
        st.ships[n] = hit ? { ...hit, checked_at: today } : { none: true, checked_at: today };
        if (hit) newShip++;
      } catch (e) { fails.push(`사진 ${n}: ${e.message}`); }
    }
    const ports = [...new Set(sailings.filter((s) => !st.ships[s.ship_en || s.ship]?.url).map((s) => s.embark_port).filter(Boolean))];
    for (const p of ports) {
      if (used >= budget) break;
      if (!stale(st.ports[p])) continue;
      used++;
      try {
        const f = await infoboxFile('ko.wikipedia.org', p, false);
        const c = f && (await commonsInfo(f.file));
        st.ports[p] = c ? { ...c, article_url: f.article, checked_at: today } : { none: true, checked_at: today };
        if (c) newPort++;
      } catch (e) { fails.push(`항구 사진 ${p}: ${e.message}`); }
    }
    fs.writeFileSync(stateFile, JSON.stringify(st) + '\n');
  }
  let withPhoto = 0;
  for (const s of sailings) {
    const sh = st.ships[s.ship_en || s.ship], po = st.ports[s.embark_port];
    const pick = sh?.url ? { ...sh, kind: 'ship', subject: s.ship_en || s.ship } : po?.url ? { ...po, kind: 'port', subject: s.embark_port } : null;
    if (pick) {
      const { checked_at, none, ...rest } = pick;
      s.photo = rest; withPhoto++;
    } else if (!s.photo) s.photo = null;
  }
  return { notes: [`사진: 오늘 찾아본 것 ${used}(배 새로 ${newShip}, 항구 새로 ${newPort}), 사진 있는 일정 ${withPhoto}/${sailings.length}`], fails };
}
