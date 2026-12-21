// 새 형식 견본(kit/q3.mjs) 편의 표지 — 기존 표지 틀(kit/cover.mjs v5)을 그대로 쓰고, 재료만 견본 명세에서 채운다.
//   node kit/q3cover.mjs <spec.json> <편 폴더 이름>
//   → episodes/<편>/out/covers/{reels-cover,thumb,card-cover}.jpg + out/cover-src/*.html (thumb.py 검사용)
import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCovers } from "./cover.mjs";
import { registerPhotos, PHOTOS } from "./photos.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [specPath, ep] = process.argv.slice(2);
const S = JSON.parse(readFileSync(specPath, "utf8"));
const C = S.cover; // { ship, depart, num, say, title, photo, compare:[출발일…] }
const ALL = JSON.parse(readFileSync(join(ROOT, "data/catalog/sailings.json"), "utf8")).sailings;
const sail = ALL.find((x) => x.ship === C.ship && x.depart_date === C.depart && (!C.nights || x.nights === C.nights)); // 같은 날 다른 박수 일정이 있음(12-21: 다이아몬드 프린세스 07-02 9박·19박)
if (!sail) { console.error("일정을 못 찾음:", C.ship, C.depart); process.exit(2); }
// 견본 배 사진(위키미디어 공용, 작가·라이선스는 sources/photos/q3/_ships.json)을 표지 사진 목록에 잠시 올린다
const ships = (() => { try { return JSON.parse(readFileSync(join(ROOT, "sources/photos/q3/_ships.json"), "utf8")); } catch { return {}; } })();
if (C.photo) {
  const b = C.photo.split("/").pop(), m = ships[b] || {};
  registerPhotos([{ file: C.photo, ship: C.ship, kind: "exterior", author: m.author, license: m.license, page: m.page }]);
  // 고른 사진을 맨 앞으로(표지는 그 배의 첫 외관 사진을 쓴다) — 편 배경과 다른 곳이 드러나는 사진을 피하려고 명세에서 직접 고름
  const i = PHOTOS.findIndex((q) => q.file === C.photo); if (i > 0) PHOTOS.unshift(...PHOTOS.splice(i, 1));
}
const fare = sail.fares.find((f) => f.amount === sail.lowest.amount) || sail.fares[0];
// 도장(빨간 딱지)은 근거가 있을 때만(12-21 대장): 명세 compare 에 든 같은 배·같은 일정 출발일들 중 이 날이 가장 쌀 때 "N 날짜 중 최저".
//   근거가 없으면 딱지 없음. price_kind 를 "from" 으로 넘기지 않는다(cover.mjs 가 그걸 보고 무조건 "최저가"를 붙임)
const KO = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
let badge = "";
if (C.compare?.length > 1) {
  const sib = C.compare.map((d) => ALL.find((x) => x.ship === C.ship && x.depart_date === d)).filter(Boolean);
  if (sib.length === C.compare.length && sib.every((x) => x.lowest?.currency === sail.lowest.currency) && sib.every((x) => sail.lowest.amount <= x.lowest.amount))
    badge = `${KO[sib.length] || sib.length} 날짜 중 최저`;
}
const data = {
  title: C.title, ship: C.ship, sailings: [sail], fares: [{ ...fare, price_kind: "" }],
  video: { scenes: [{ num: C.num, say: C.say, num_title: C.title, num_badge: badge }], clip_scope: { lines: [C.ship] } },
};
const out = buildCovers({ beats: [], clipScope: null }, join(ROOT, "episodes", ep, "out"), data);
console.log(out.map((o) => o.file || o.out || JSON.stringify(o).slice(0, 80)).join("\n"));
