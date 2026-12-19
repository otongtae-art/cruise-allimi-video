import { existsSync } from "node:fs";
// 자료화면 목록과 쓸 수 있는 곳(2026-12-14 대장: 배 이름이 나오는 장면에는 그 선사 자료화면만, 없으면 배가 특정되지 않는 바다·항구 화면).
// kind: sea(배가 특정되지 않는 바다·물결) · port(도시·항구, place 와 일정 항구가 맞을 때만) · ship(배 겉모습·갑판·수영장 — line 이 맞을 때만, line 모르면 배 이름이 나오는 편에는 안 씀)
//       food · people(배 이름이 나오는 편에는 안 씀)
// 사진은 sources/pexels-bg 첫 장면을 보고 정함(2026-12-14). 새 클립을 cloud/stock-list.txt 에 넣으면 여기에도 적는다 — 안 적으면 아무 편에도 안 나간다
// see: 화면에 실제로 보이는 것(영어 한 줄) — 말=장면 검사(video-gate scenematch, 대표 12-19)가 이 장면의 말과 화면을 맞춰 본다
export const CLIPS = {
  "deck-horizon.mp4": { kind: "sea", see: "the sea horizon seen over a ship railing" },          // 난간 너머 물결·수평선
  "wake-blue.mp4": { kind: "sea", see: "white wake water behind a ship on blue sea" },             // 물결(배 꼬리만)
  "sunset-sea.mp4": { kind: "sea", see: "the sea at sunset with a small boat" },            // 해 질 녘 바다·작은 배
  "ship-night-calm.mp4": { kind: "sea", see: "a dark night sea with distant lights" },       // 밤바다, 멀리 작은 불빛
  "busan-bridge-aerial.mp4": { kind: "port", see: "aerial view of Busan harbor bridge", place: ["부산"] },
  "jeju-coast.mp4": { kind: "port", see: "Jeju island rocky coast with waves", place: ["제주"] },
  "shanghai-night.mp4": { kind: "port", see: "Shanghai city skyline at night", place: ["상하이"] },
  "tokyo-night-aerial.mp4": { kind: "port", see: "aerial view of Tokyo city at night", place: ["도쿄"] },
  "anthem-docked.mp4": { kind: "ship", see: "a large cruise ship docked at a port", line: "로열캐리비안", ship: "앤썸 오브 더 시즈" },   // 앤섬 오브 더 시즈
  "ship-blue-day.mp4": { kind: "ship", see: "a large cruise ship on blue sea in daytime", line: "로열캐리비안", ship: "유토피아 오브 더 시즈" },   // '…of the Seas' 글자
  "msc-splendida-sea.mp4": { kind: "ship", see: "an MSC cruise ship sailing at sea", line: "MSC", ship: "MSC 스플렌디다" },        // 배에 MSC 글자
  "ship-cloudy.mp4": { kind: "ship", see: "a cruise ship under a cloudy sky" }, "ship-dusk-lit.mp4": { kind: "ship", see: "a cruise ship lit up at dusk" }, "ship-open-sea.mp4": { kind: "ship", see: "a cruise ship sailing on the open sea" }, "ship-sunrise-harbor.mp4": { kind: "ship", see: "a cruise ship in a harbor at sunrise" },
  "ship-aerial-dock.mp4": { kind: "ship", see: "aerial view of a cruise ship at a dock" }, "sea-travel-ship.mp4": { kind: "ship", see: "a cruise ship traveling across the sea" }, "ship-pool-mountain.mp4": { kind: "ship", see: "a pool on a ship deck with mountains behind" }, "ship-night-sea.mp4": { kind: "ship", see: "a cruise ship at night on the sea" },
  "deck-aerial-wake.mp4": { kind: "ship", see: "aerial view of a ship deck and its wake" }, "deck-view-sea.mp4": { kind: "ship", see: "a ship deck with a view of the sea" }, "deck-scenic.mp4": { kind: "ship", see: "a scenic view from a ship deck" }, "man-deck-walk.mp4": { kind: "ship", see: "a man walking on a ship deck" },
  "buffet-plate.mp4": { kind: "food", see: "a plate of buffet food" }, "buffet-serving.mp4": { kind: "food", see: "buffet food being served" }, "buffet-warm.mp4": { kind: "food", see: "warm dishes at a buffet" },
  "couple-happy.mp4": { kind: "people", see: "a happy couple traveling" }, "elderly-wine.mp4": { kind: "people", see: "an older couple drinking wine" }, "elderly-harbor.mp4": { kind: "people", see: "an older couple at a harbor" },
  // 12-19 소재 창고 넓히기(항구 랜드마크, Pexels 세로). 러너가 PEXELS_API_KEY 로 받는다 — 파일이 아직 없으면 allowedClips 가 빼서 편이 깨지지 않는다
  "shanghai-pearl-night.mp4": { kind: "port", see: "the Oriental Pearl Tower in Shanghai at night", place: ["상하이"] },
  "shanghai-pearl-aerial.mp4": { kind: "port", see: "aerial view of the Oriental Pearl Tower in Shanghai by the river", place: ["상하이"] },
  "shanghai-towers-day.mp4": { kind: "port", see: "Shanghai skyscrapers in daytime", place: ["상하이"] },
  "yokohama-marine-tower.mp4": { kind: "port", see: "Yokohama Marine Tower lit up at night", place: ["요코하마"] },
  "taipei-101-day.mp4": { kind: "port", see: "the Taipei 101 tower over Taipei city in Taiwan", place: ["타이베이", "지룽", "기륭"] },
  "taipei-101-dusk.mp4": { kind: "port", see: "the Taipei 101 tower in Taiwan at dusk", place: ["타이베이", "지룽", "기륭"] },
  "tokyo-rainbow-bridge.mp4": { kind: "port", see: "Tokyo Rainbow Bridge over the bay", place: ["도쿄"] },
  "tokyo-rainbow-night.mp4": { kind: "port", see: "Tokyo Rainbow Bridge at night with a boat", place: ["도쿄"] },
  "singapore-mbs-night.mp4": { kind: "port", see: "Marina Bay Sands in Singapore at night", place: ["싱가포르"] },
  "singapore-mbs-day.mp4": { kind: "port", see: "Marina Bay Sands in Singapore in daytime", place: ["싱가포르"] },
  "hongkong-ferry.mp4": { kind: "port", see: "a ferry crossing Victoria Harbour in Hong Kong", place: ["홍콩"] },
  "hongkong-skyline-sea.mp4": { kind: "port", see: "Hong Kong skyline seen from the harbor water", place: ["홍콩"] },
  "osaka-dotonbori.mp4": { kind: "port", see: "Osaka Dotonbori canal with signs", place: ["오사카"] },
};const LINE_KEYS = { "로열캐리비안": /로열|로얄|royal/i, MSC: /MSC/i, "카니발": /카니발|carnival/i, "프린세스": /프린세스|princess/i };
const name = (c) => String(c).split("/").pop();
const lineOk = (clipLine, lines) => (lines || []).some((l) => (LINE_KEYS[clipLine] || new RegExp(clipLine)).test(l));
const placeOk = (places, scopePlaces) => (places || []).some((p) => (scopePlaces || []).some((q) => String(q).includes(p)));
// 이 편에서 써도 되는 클립인가. scope = { lines: 화면·말에 나오는 선사, places: 일정 항구 }
export function clipOk(c, scope) {
  const m = CLIPS[name(c)];
  if (!m) return false;
  if (m.kind === "sea") return true;
  if (m.kind === "port") return placeOk(m.place, scope.places);
  // 12-16: 배 이름이 알아보이는 클립(ship)은 그 배가 나오는 편에서만 — gate 8(SHIP_CLIPS)과 같은 기준. 벨리시마 편에 스플렌디다 클립이 들어가 보류된 일
  if (m.kind === "ship") return !!m.line && lineOk(m.line, scope.lines) && (!m.ship || (scope.lines || []).includes(m.ship));
  return !(scope.lines || []).length; // food·people: 선사·배 이름이 없는 편에서만
}
// 쓸 수 있는 클립 순서: 그 선사 배 → 그 항구 → 바다
// 파일이 있는 클립만(새 클립은 러너가 출처 API 로 받은 뒤에야 생긴다)
const HERE = new URL("../sources/", import.meta.url);
export const clipHere = (c) => ["pexels-graded", "pexels"].some((d) => existsSync(new URL(`${d}/${name(c)}`, HERE)));
export function allowedClips(scope) {
  const all = Object.keys(CLIPS).filter((c) => clipOk(c, scope) && clipHere(c)), rank = { ship: 0, port: 1, sea: 2 };
  return all.sort((a, b) => (rank[CLIPS[a].kind] ?? 3) - (rank[CLIPS[b].kind] ?? 3));
}
// gate 용: 왜 안 되는지 한 줄
export function clipWhy(c, scope) {
  const m = CLIPS[name(c)];
  if (!m) return `목록(kit/clips.mjs)에 없는 클립`;
  if (m.kind === "port") return `항구 화면(${m.place.join("·")})인데 일정 항구에 없음`;
  if (m.kind === "ship" && m.ship && lineOk(m.line, scope.lines)) return `${m.ship}이(가) 알아보이는 화면인데 이 편의 배가 아님`;
  if (m.kind === "ship") return m.line ? `${m.line} 배 화면인데 이 편 선사(${(scope.lines || []).join("·")})와 다름` : `어느 배인지 모르는 배·갑판 화면인데 이 편에 선사·배 이름이 나옴`;
  return `${m.kind} 화면은 선사·배 이름이 나오는 편에 쓰지 않음`;
}
