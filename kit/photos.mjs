// 위키미디어 공용 사진(배 이름이 확인되는 CC BY·CC BY-SA·CC0·퍼블릭 도메인만). 2026-12-16 대장·대표: 사진은 켄번스(천천히 확대·이동)로 쓰고 화면 아래 작게 출처를 적는다.
// 파일: sources/photos/<file> (높이 2200으로 줄인 판). 러너에는 비공개 저장소 cruise-allimi-assets 의 stock tar 안 photos/ 로 들어간다.
// credit: 화면에 적는 한 줄(CC 조건: 작가·라이선스·출처, 잘라 쓴 것을 밝힘). BY-SA 는 라이선스 이름을 꼭 함께 적는다.
export const PHOTOS = [
  {"file": "msc-bellissima-01.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "onboard", "w": 3300, "h": 2200, "author": "Gasmaskforthebetter", "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "page": "https://commons.wikimedia.org/wiki/File:Poolatdawn.jpg", "title": "Poolatdawn.jpg"},
  {"file": "msc-bellissima-02.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "exterior", "w": 2933, "h": 2200, "author": "Hashar", "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "page": "https://commons.wikimedia.org/wiki/File:MSC_Bellissima_20190226_185438.jpg", "title": "MSC Bellissima 20190226 185438.jpg"},
  {"file": "msc-bellissima-03.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "exterior", "w": 2933, "h": 2200, "author": "Hashar", "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "page": "https://commons.wikimedia.org/wiki/File:MSC_Bellissima_20190226_190137.jpg", "title": "MSC Bellissima 20190226 190137.jpg"},
  {"file": "msc-bellissima-04.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "exterior", "w": 2933, "h": 2200, "author": "Hashar", "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "page": "https://commons.wikimedia.org/wiki/File:MSC_Bellissima_20190226_190829.jpg", "title": "MSC Bellissima 20190226 190829.jpg"},
  {"file": "msc-bellissima-05.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "exterior", "w": 2933, "h": 2200, "author": "Hashar", "license": "CC BY-SA 4.0", "license_url": "https://creativecommons.org/licenses/by-sa/4.0/", "page": "https://commons.wikimedia.org/wiki/File:MSC_Bellissima_20190226_191245.jpg", "title": "MSC Bellissima 20190226 191245.jpg"},
  {"file": "msc-bellissima-06.jpg", "ship": "MSC 벨리시마", "line": "MSC", "kind": "exterior", "w": 3840, "h": 1867, "author": "Gérard", "license": "CC0", "license_url": "https://creativecommons.org/publicdomain/zero/1.0/", "page": "https://commons.wikimedia.org/wiki/File:MSC_Bellissima_docked.jpg", "title": "MSC Bellissima docked.jpg"},
];
const lic = (p) => (p.license === "Public domain" ? "퍼블릭 도메인" : p.license);
export const photoCredit = (p) => `사진 ${p.author} · ${lic(p)} · 위키미디어 공용${p.license === "CC0" || p.license === "Public domain" ? "" : " · 잘라 씀"}`;
// 이 편에서 쓸 수 있는 사진: 화면·말에 나오는 배 이름(scope.lines)과 사진의 배 이름이 같을 때만
export const photosFor = (scope) => PHOTOS.filter((p) => (scope?.lines || []).includes(p.ship));
export const photoOf = (file) => PHOTOS.find((p) => p.file === String(file).split("/").pop());
