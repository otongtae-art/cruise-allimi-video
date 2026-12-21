// 새 형식 견본(kit/q3.mjs) 편의 표지 — 기존 표지 틀(kit/cover.mjs v5)을 그대로 쓰고, 재료만 견본 명세에서 채운다.
//   node kit/q3cover.mjs <spec.json> <편 폴더 이름>
//   → episodes/<편>/out/covers/{reels-cover,thumb,card-cover}.jpg + out/cover-src/*.html (thumb.py 검사용)
import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCovers } from "./cover.mjs";
import { registerPhotos } from "./photos.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [specPath, ep] = process.argv.slice(2);
const S = JSON.parse(readFileSync(specPath, "utf8"));
const C = S.cover; // { ship, depart, nights, num, say, title, photo:{file,...} }
const sail = JSON.parse(readFileSync(join(ROOT, "data/catalog/sailings.json"), "utf8")).sailings.find((x) => x.ship === C.ship && x.depart_date === C.depart);
if (!sail) { console.error("일정을 못 찾음:", C.ship, C.depart); process.exit(2); }
// 견본 배 사진(위키미디어 공용, 작가·라이선스는 sources/photos/q3/_ships.json)을 표지 사진 목록에 잠시 올린다
const ships = (() => { try { return JSON.parse(readFileSync(join(ROOT, "sources/photos/q3/_ships.json"), "utf8")); } catch { return {}; } })();
if (C.photo) { const b = C.photo.split("/").pop(), m = ships[b] || {}; registerPhotos([{ file: C.photo, ship: C.ship, kind: "exterior", author: m.author, license: m.license, page: m.page }]); }
const fare = sail.fares.find((f) => f.amount === sail.lowest.amount) || sail.fares[0];
const data = {
  title: C.title, ship: C.ship, sailings: [sail], fares: [{ ...fare, price_kind: "from" }],
  video: { scenes: [{ num: C.num, say: C.say, num_title: C.title, num_badge: C.badge || "" }], clip_scope: { lines: [C.ship] } },
};
const out = buildCovers({ beats: [], clipScope: null }, join(ROOT, "episodes", ep, "out"), data);
console.log(out.map((o) => o.file || o.out || JSON.stringify(o).slice(0, 80)).join("\n"));
