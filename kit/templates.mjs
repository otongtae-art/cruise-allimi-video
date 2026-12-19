// 정보 한 건(JSON, DATA_FORMAT.md 형식) → 영상 장면 목록 + 정리 카드 목록
// 다섯 틀: schedule(일정 정리) · ship(배 소개) · compare(둘 비교) · question(질문 하나) · steps(순서 안내)
// data.video.scenes 가 있으면 그 순서대로, 없으면 틀의 기본 순서로 만든다.
// 장면의 내용은 되도록 데이터 칸에서 끌어온다(from). 그래야 화면 글자가 검증된 데이터와 어긋나지 않는다.
import { readFileSync } from "node:fs";
import { allowedClips, clipOk, CLIPS } from "./clips.mjs";
import { photosFor, portPhotosFor } from "./photos.mjs";
import { applyConcept } from "./allimi.mjs";
import { isMood, recentNames } from "./assetledger.mjs";
const clipKind = (c) => CLIPS[String(c).split("/").pop()]?.kind || "";
const ymd = (s) => String(s || "").replace(/-/g, ".");
const md = (s) => { const [, m, d] = String(s).split("-"); return `${+m}/${+d}`; };
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const wd = (s) => WD[new Date(s + "T00:00:00+09:00").getDay()];
// 릴스 끝 화면 글자와 목소리를 같은 한 줄로(2026-12-03 대장 지시). 장치 설명형, '정리본' 필수
// 2026-12-14: DM 에 링크 대신 그 편의 정리본(일정·요금)이 간다. 화면용은 쉼표에서 두 줄(한 줄 14자 이하)
export const DM_LINE = "댓글에 '크루즈' 남기면, 일정·요금 정리가 메시지로 가요"; // 2026-12-14 대표: 키워드 '크루즈'
// 끝 안내를 목소리로도 읽는다(2026-12-03 대장 지시). 매 편 같은 문장. 화면 글자와 뜻만 같으면 된다.
// 정리본 안내는 인스타 DM 장치와 같은 '장치 설명형'(약속형 "DM으로 보내드려요" 금지), '정리본' 낱말 필수
export const END_SAY = "자세한 내용은 설명란에 정리해 뒀어요.";
export const DM_SAY = "댓글에 '크루즈'라고 남기면 일정과 요금 정리가 메시지로 자동으로 가요";
export const PROFILE_SAY = "자세한 내용은 프로필 링크에 정리해 뒀어요";
// 화면용: 쉼표에서 두 줄로 나뉜다(한 줄 14자 이하, 릴스 UI 자리 안 침범). 읽는 말은 PROFILE_SAY
export const PROFILE_LINE = "자세한 내용은, 프로필 링크에 정리해 뒀어요";
export const TEMPLATE_OF ={ schedule: "schedule", ship: "ship", line: "compare", guide: "question", prep: "steps" };

// 화면에는 출처를 적지 않는다(2026-12-02 대표 지시). 출처는 데이터(sources[], src)에 남고 사이트·유튜브 설명란에만 나간다.
// 그래픽 장면마다 어느 출처에 기대는지는 srcId 로 들고 다닌다(최종 검사: 데이터에 출처가 있는가)
export function sourceId(data, srcId) {
  const s = (data.sources || []).find((x) => x.id === srcId) || (data.sources || [])[0];
  if (!s) throw new Error("출처(sources)가 하나도 없습니다");
  return s.id;
}
// 배경 자료화면 묶음(Pexels, 저작자 표시 의무 없음 — sources/pexels/list.txt 에 Pexels 번호).
// 특정 배 이름이 보이거나 배 겉모습이 또렷한 화면은 넣지 않는다: 다른 배 화면을 그 배인 것처럼 보이게 하지 않기 위해서.
// (anthem-docked, msc-splendida-sea, ship-aerial-dock, ship-blue-day, ship-cloudy 등은 그 배를 다루는 편에서만 직접 지정)
export const BROLL = {
  sea: ["deck-aerial-wake.mp4", "deck-horizon.mp4", "wake-blue.mp4", "deck-view-sea.mp4", "sunset-sea.mp4", "sea-travel-ship.mp4", "deck-scenic.mp4", "ship-pool-mountain.mp4", "ship-night-sea.mp4"],
  food: ["buffet-plate.mp4", "buffet-serving.mp4", "buffet-warm.mp4", "elderly-wine.mp4"],
  people: ["couple-happy.mp4", "elderly-wine.mp4", "elderly-harbor.mp4"],
  ports: ["busan-bridge-aerial.mp4", "jeju-coast.mp4", "shanghai-night.mp4", "tokyo-night-aerial.mp4"],
};
const pick = (arr, range) => (range ? arr.slice(range[0], range[1]) : arr);
const fareText = (f) => {
  const cur = { USD: "US$", KRW: "", EUR: "€" }[f.currency] ?? f.currency + " ";
  const amt = f.currency === "KRW" ? `${Number(f.amount).toLocaleString("en-US")}원` : `${cur}${Number(f.amount).toLocaleString("en-US")}`;
  return amt + (f.price_kind === "from" ? "부터" : "");
};
// 방 등급이 안 적힌 요금(2026-12-07 대장 결정): cabin 에 "최저가 선실(등급 미표기)" 같은 값이 오면 조건은 찬 것으로 보되,
// 화면에는 방 칸을 찍지 않고 "~부터 · 2인 1실 1인 · 세금·팁 별도" 꼬리표로 낸다("최저가"는 금지어라 화면에 나가면 안 됨)
// 릴스 표지 3줄(대장 12-12): card.cover_lines 가 있으면 그것, 없으면 배·일정·요금 칸에서 만든다. 만들 수 없으면 null(예전 표지)
export function coverLines(data) {
  const c = data.card || {};
  if (Array.isArray(c.cover_lines) && c.cover_lines.filter(Boolean).length === 3) return c.cover_lines;
  const f = (data.fares || [])[0];
  if (!data.ship || !data.depart_date || !data.nights || !data.embark_port || !f) return null;
  const [y, m, d] = data.depart_date.split("-").map(Number);
  return [data.ship, `${y}.${m}.${d} ${data.embark_port} 출발 ${data.nights}박`, `${f.per || "1인"} ${f.currency === "USD" ? "US$" : ""}${Number(f.amount).toLocaleString("en-US")}${f.price_kind === "from" ? "부터" : ""}`];
}
export const cabinLabeled = (f) => !!f.cabin && !/미표기|최저가/.test(f.cabin);
const taxTip = (f) => {
  const t = !!f.tax_included, p = !!f.tip_included;
  if (t === p) return `세금·팁 ${t ? "포함" : "별도"}`;
  return `세금 ${t ? "포함" : "별도"} · 팁 ${p ? "포함" : "별도"}`;
};
// 한 줄 꼬리표: US$369부터 · 2인 1실 1인 · 세금·팁 별도
export const fareTag = (f) => [fareText(f), `${f.occupancy} ${f.per}`, ...(cabinLabeled(f) ? [f.cabin] : []), taxTip(f)].join(" · ");
// 가격은 조건이 다 있어야 화면에 나간다(14-4의 2번). 하나라도 비면 금액을 숨긴다.
export function fareOk(f) {
  return f && f.amount != null && f.currency && f.per && f.occupancy && f.cabin && f.tax_included != null && f.checked_at && f.source;
}

// 장면 하나를 그래픽 내용으로 바꾼다
function resolve(sc, data) {
  if (sc.gfx) return sc.gfx;
  const t = sc.use;
  switch (t) {
    case "route": {
      const stops = sc.stops || data.itinerary.filter((d) => d.port && !/해상/.test(d.port)).map((d) => ({ name: d.map_name || d.port }));
      return { type: "route", stops: stops.map((s) => (typeof s === "string" ? { name: s } : s)), ratio: sc.ratio, chain: sc.chain, note: sc.note };
    }
    case "days":
      return { type: "days", dw: sc.dw, rows: pick(data.itinerary, sc.range).map((d, i) => ({ d: d.date ? `${md(d.date)} ${wd(d.date)}` : `${i + 1}일차`, t: d.port, s: [d.arrive && `도착 ${d.arrive}`, d.depart && `출발 ${d.depart}`, d.note].filter(Boolean).join(" · ") })), note: sc.note };
    case "fare": {
      const f = (data.fares || [])[sc.index || 0];
      // 콘텐츠 기준(2026-12-07): 요금 칸이 비면 '예약할 때 확인' 같은 대체 장면을 만들지 않고 장면을 뺀다(null)
      if (!fareOk(f)) return null;
      return { type: "fare", amount: fareText(f), per: `${f.occupancy} ${f.per}`, conds: [...(cabinLabeled(f) ? [f.cabin] : []), taxTip(f)] /* 12-19: 확인 날짜(출처 줄)는 화면에 안 씀 */, note: sc.note };
    }
    case "incl":
      return { type: "incl", yes: { title: sc.yes_title || "요금에 포함", items: (sc.yes || data.included || []).map((x) => x.text || x), one: sc.one }, no: { title: sc.no_title || "따로 내는 것", items: (sc.no || data.not_included || []).map((x) => x.text || x), one: sc.one }, note: sc.note };
    case "table": {
      const tb = data[sc.from || (data.compare_table ? "compare_table" : "table")];
      return { type: "table", columns: sc.columns === false ? undefined : tb.columns, rows: pick(tb.rows, sc.range).map((r) => r.map((c) => c.text ?? c)), widths: sc.widths || tb.widths, note: sc.note, fs: sc.fs };
    }
    case "steps":
      return { type: "steps", start: (sc.range ? sc.range[0] : 0) + 1, rows: pick(data.steps, sc.range).map((s) => ({ t: s.title, s: [s.when, s.detail].filter(Boolean).join(" · ") })), note: sc.note };
    case "facts":
      return { type: "facts", items: sc.ids.map((id) => { const f = data.facts.find((x) => x.id === id); if (!f) throw new Error(`facts 에 ${id} 가 없습니다`); return { v: f.text, l: dropRepeat(f.label, `${sc.kicker || ""} ${sc.title || ""}`) }; }), note: sc.note };
    case "size":
      return { type: "size", rank: sc.rank, items: (sc.items || data.size_compare).map((x) => ({ l: x.label, v: x.value, text: x.text, me: x.me })), note: sc.note };
    case "vs":
      return { type: "vs", a: sc.a, b: sc.b, note: sc.note };
    case "qa":
      return { type: "qa", q: sc.q ?? data.question, a: sc.a ?? data.answer_short, sub: sc.sub, note: sc.note };
    case "list": {
      const items = sc.items || (data[sc.from] || []).map((x) => x.text || (x.who ? `${x.who} → [${x.pick}]` : x));
      // 제목에 '확인'이 들어간 목록은 체크리스트로(2026-12-05 A-5)
      return { type: "list", items: pick(items, sc.range), numbered: sc.numbered, check: sc.check ?? (!sc.numbered && /확인/.test(`${sc.title || ""}`)), note: sc.note };
    }
    case "allimi": {
      // 알리미 카드: data.allimi = { kind, rows:[{k,v,s?,who?}] }(없으면 장면을 뺀다 — 콘텐츠 기준 1장)
      const a = data.allimi;
      if (!a?.rows?.length) return null;
      return { type: "allimi", kind: a.kind || data.video?.badge, head: a.head, rows: a.rows, foot: [] /* 12-19 대장: 카드 아래 "선사 · 날짜 확인" 같은 출처 줄은 화면에 안 씀(템플릿 공통, 출처는 데이터에만) */ /* 12-17 대표: 화면에 출처 금지 — 확인 날짜만 남김 */, note: sc.note };
    }
    default:
      throw new Error(`모르는 장면 종류: ${t}`);
  }
}

// 틀의 기본 장면 순서(대본이 없을 때). 읽을 문장도 데이터에서 기계적으로 만든다.
function defaults(tpl, d) {
  const hook = { use: "hook", strip: d.video?.hook?.strip || d.scope_note || "크루즈알리미", key: d.video?.hook?.key || d.title, say: d.video?.hook?.say || d.title + "." };
  switch (tpl) {
    case "schedule": return [hook,
      { use: "route", kicker: `${d.line} · ${d.ship}`, title: `${d.embark_port} 출발 ${d.nights}박`, say: `${d.embark_port}에서 타서 ${d.disembark_port}에서 내리는 ${d.nights}박 일정입니다.` },
      { use: "days", kicker: "날짜별 일정", title: `${ymd(d.depart_date)} 출발`, say: d.itinerary.map((x) => x.port).join(", ") + " 순서입니다." },
      ...(fareOk((d.fares || [])[0]) ? [{ use: "fare", kicker: "요금", title: "요금과 조건", say: `요금은 ${d.fares[0].occupancy} ${d.fares[0].per} ${fareText(d.fares[0])}, ${taxTip(d.fares[0])}입니다.` }] : []),
      ...(d.included?.length || d.not_included?.length ? [{ use: "incl", kicker: "요금에 들어 있는 것", title: "포함과 별도", say: "요금에 포함되는 것과 따로 내는 것입니다." }] : [])];
    case "ship": return [hook,
      ...(d.size_compare ? [{ use: "size", kicker: d.name_ko, title: "얼마나 큰 배인가", say: d.size_compare.map((x) => `${x.label} ${x.text}`).join(", ") + "." }] : []),
      { use: "facts", ids: (d.facts || []).slice(0, 4).map((f) => f.id), kicker: d.name_ko, title: "숫자로 보는 배", say: (d.facts || []).slice(0, 4).map((f) => `${f.label} ${f.text}`).join(", ") + "." },
      ...(d.cabin_table ? [{ use: "table", from: "cabin_table", kicker: "방 종류", title: "방은 이렇게 나뉘어요", say: "방 종류예요." }] : []),
      ...(d.korea_calls?.length ? [{ use: "list", items: d.korea_calls.map((k) => k.text), kicker: "한국에 오는 날", title: "한국에 들르는 날", say: "한국에 오는 일정입니다." }] : [])];
    case "compare": return [hook,
      { use: "table", kicker: d.subject, title: d.title, say: d.summary },
      ...(d.fits?.length ? [{ use: "list", from: "fits", kicker: "고르는 기준", title: "이런 분께 맞아요", say: d.fits.map((f) => `${f.who}은 ${f.pick}`).join(", ") + "." }] : [])];
    case "question": return [hook,
      { use: "qa", kicker: "질문", title: "답부터", say: d.answer_short },
      ...(d.table ? [{ use: "table", kicker: "한눈에", title: "정리하면", say: d.summary }] : []),
      ...(d.exceptions?.length ? [{ use: "list", from: "exceptions", kicker: "예외", title: "이럴 땐 달라요", say: d.exceptions.map((x) => x.text || x).join(" ") }] : [])];
    case "steps": return [hook,
      { use: "steps", kicker: "순서", title: d.title, say: d.steps.map((s, i) => `${i + 1}번, ${s.title}.`).join(" ") },
      ...(d.easy_to_miss ? [{ use: "qa", q: "놓치기 쉬운 것", a: d.easy_to_miss, kicker: "주의", title: "놓치기 쉬운 것", say: d.easy_to_miss }] : [])];
  }
  throw new Error(`모르는 틀: ${tpl}`);
}

// 숫자 상자 이름표에서 제목·머리글에 이미 나온 앞 낱말(배 이름 등)을 뺀다: 'MSC 월드 유로파 승객' → '승객'(2026-12-03 대장 검토 B-5)
export function dropRepeat(label, head) {
  const w = String(label || "").split(" ");
  while (w.length > 1 && head.includes(w[0])) w.shift();
  return w.join(" ");
}
// 대사 낱말 → 화면 낱말(말=장면 검사와 같은 표). 대사에 나오는 낱말이 있고, 그 낱말이 클립 see 에 보이면 true
const GLOSSARY = (() => { try { return JSON.parse(readFileSync(new URL("./videogate/rules.json", import.meta.url), "utf8")).scene_match?.glossary || {}; } catch { return {}; } })();
export function sayShows(say, clip) { return seeShows(say, CLIPS[String(clip).split("/").pop()]?.see || ""); }
export function seeShows(say, see) {
  return Object.entries(GLOSSARY).some(([k, v]) => new RegExp(k).test(say || "") && new RegExp(v, "i").test(see));
}

// 12-19 대장: 자동 편은 장면 9개 이하(목표 30초 안팎). data.video.max_scenes 가 있으면 그 수(자동 고치기가 길이 초과 때 줄임).
//   첫 장면(훅)·마지막 장면(안내)·요금·날짜 줄은 남기고, 뒤에서부터 나머지 정보 줄을 뺀다
export function capScenes(scenes, data) {
  const max = data.video?.max_scenes ?? (data.auto ? 9 : Infinity);
  if (scenes.length <= max) return scenes;
  const keep = (sc, i) => i === 0 || i === scenes.length - 1 || /요금|달러|만 원|원부터|떠나|출발/.test(sc.say || "");
  const out = [...scenes];
  for (let i = out.length - 2; i > 0 && out.length > max; i--) if (!keep(out[i], scenes.indexOf(out[i]))) out.splice(i, 1);
  return out;
}

export function plan(data) {
  const tpl = data.video?.template || TEMPLATE_OF[data.kind];
  const scenes = capScenes(data.video?.scenes?.length ? data.video.scenes : defaults(tpl, data), data);
  // 12-19 대장: 자동 고치기(cloud/run.mjs → kit/autofix.mjs)가 뺄 소재를 적는다(말=장면 불일치·같은 컷). 최근 30일에 쓴 소재는 뒤로 미룬다(새 소재 먼저)
  const avoid = new Set(data.video?.avoid_assets || []), recent = recentNames();
  const fresh = (arr, key = (x) => x) => arr.filter((x) => !avoid.has(key(x))).sort((a, b) => recent.has(key(a)) - recent.has(key(b)));
  // 자료화면: 저작자 표시가 필요 없는 것만(Pexels). 화면에 '자료화면 · Pexels' 같은 표기는 하지 않는다
  const { credit: _c, ...stock } = data.video?.stock || { clip: "sea-travel-ship.mp4" };
  if (stock.img && /wikimedia|commons/i.test(stock.img)) throw new Error(`저작자 표시 의무가 있는 사진은 쓸 수 없습니다(화면에 출처를 적지 않음): ${stock.img}`);
  // 그래픽 장면 뒤에 깔 자료화면 묶음: data.video.broll(파일 이름 목록) 또는 틀별 기본값
  const pool = data.video?.broll || { schedule: [...BROLL.ports, ...BROLL.sea], question: [...BROLL.sea, ...BROLL.food], ship: BROLL.sea, compare: BROLL.sea, steps: [...BROLL.sea, ...BROLL.people] }[tpl] || BROLL.sea;
  let k = 0;
  // 2026-12-14 대장: video.clip_scope(선사·항구)가 있으면 그 편에서 써도 되는 클립만, 한 편 안에서 같은 클립은 한 번만(아래에서 나눠 줌)
  const scope = data.video?.clip_scope;
  const nextClips = (n, own) => (scope ? [] : own?.length ? own : Array.from({ length: n }, () => pool[k++ % pool.length]));
  const beats = [], cards = [], dropped = [], hookPhotos = new Set();
  scenes.forEach((sc, i) => {
    if (sc.use === "v3") { beats.push({ dur: sc.dur || 3, say: sc.say, v3: sc, ...(sc.photo ? { photo: sc.photo, broll: [] } : { broll: nextClips(3, sc.broll).map((c) => `clips/${c}`) }) }); return; } // 12-19 항구 장면: 그 항구 사진(make.mjs 가 붙임)
    if (sc.use === "hook" || sc.use === "media") {
      const m = { ...stock, ...sc };
      if (scope && !m.img && (!clipOk(m.clip, scope) || avoid.has(m.clip) || (recent.has(m.clip) && fresh(allowedClips(scope)).some((c) => !recent.has(c))))) m.clip = fresh(allowedClips(scope)).find((c) => !isMood(c) && !recent.has(c)) || fresh(allowedClips(scope)).find((c) => !isMood(c)) || fresh(allowedClips(scope))[0] || m.clip; // 훅 클립도 같은 규칙. 12-19: 30일 안에 쓴 클립이면 안 쓴 클립으로
      // 12-19: 써도 되는 클립이 모두 30일 안에 쓴 것이면(예: 미주 카니발 = 바다 클립 4개뿐) 그 배의 안 쓴 사진(겉모습 먼저)으로 훅을 연다
      if (scope && !m.img && (recent.has(m.clip) || avoid.has(m.clip))) { const q = fresh(photosFor(scope), (p) => p.file).filter((p) => !recent.has(p.file)).sort((a, b) => (a.kind === "onboard") - (b.kind === "onboard"))[0]; if (q) { m.img = `photos/${q.file}`; hookPhotos.add(q.file); } }
      beats.push({ dur: sc.dur || 2.4, say: sc.say, num: sc.num, numLabel: sc.num_label, numSub: sc.num_sub, numTitle: sc.num_title, numBadge: sc.num_badge, numArrow: sc.num_arrow, clip: m.img ? undefined : `clips/${m.clip}`, img: m.img, pos: m.pos, zoom: m.zoom || [1.15, 1.02], strip: sc.strip, key: sc.key, keyMax: sc.keyMax, keyColor: sc.keyColor, lines: sc.lines, log: sc.log, alert: sc.alert, _src: m });
      return;
    }
    const gfx = resolve(sc, data);
    if (gfx === null) { dropped.push(`scenes[${i}] ${sc.use} — 칸이 비어 뺌`); return; }
    // big: 장면 첫머리에 크게 띄울 핵심 숫자·말 하나(분양통식 '숫자 한 방'). 데이터에 있는 글자만 쓴다
    beats.push({ dur: sc.dur || 3, say: sc.say, gfx, kicker: sc.kicker, title: sc.title, srcId: sourceId(data, sc.src), big: sc.big, bigSub: sc.big_sub, broll: nextClips(3, sc.broll).map((c) => `clips/${c}`) });
    if (sc.card !== false) cards.push({ kicker: sc.kicker, title: sc.card_title || sc.title, gfx: sc.card_gfx ? resolve(sc.card_gfx, data) : gfx });
  });
  if (scope) {
    // 배경 클립 나누기: 훅 클립은 빼고, 장면마다 먼저 하나씩, 남으면 긴 장면부터 1.6초에 하나꼴로 더. 모자라면 그 장면은 남색 바탕(반복·다른 배 화면 대신)
    const used = new Set(beats.map((b) => b.clip && b.clip.split("/").pop()).filter(Boolean));
    // 12-19 대장: 분위기 컷(물살·난간·하늘)은 한 편에 1개까지(훅 포함). 남는 장면은 이 편 일정의 항구·배 사진으로
    let moodLeft = [...used].some(isMood) ? 0 : 1;
    const cand = fresh(allowedClips(scope)).filter((c) => !used.has(c)).filter((c) => !isMood(c) || moodLeft-- > 0);
    // 12-19: 30일 안에 쓴 클립(old)은 사진(배·항구)으로도 못 채운 장면에만
    const left = cand.filter((c) => !recent.has(c)), old = cand.filter((c) => recent.has(c)), bg = beats.filter((b) => Array.isArray(b.broll) && !b.photo); // 항구 사진이 이미 붙은 장면은 그대로
    const want = (b) => Math.max(1, Math.ceil((b.dur || 3) / 1.6));
    // 12-19 말=장면: 대사에 나오는 것(항구·배·바다·음식…)이 보이는 클립을 그 장면에 먼저 준다(낱말표는 video-gate rules.json scene_match.glossary 와 같은 것)
    //   두 항구를 말하는 줄이면 둘 다(장면 길이만큼). 배를 말하는데 보일 배 클립이 없으면 그 배의 위키미디어 사진(겉모습 먼저)을 그 장면에 먼저 준다
    const pp = fresh(portPhotosFor(scope), (p) => p.file);
    const ph = fresh(photosFor(scope), (p) => p.file).filter((p) => !hookPhotos.has(p.file)).sort((a, b) => (a.kind === "onboard") - (b.kind === "onboard") || recent.has(a.file) - recent.has(b.file));
    for (const b of bg) {
      if (/배|크루즈/.test(b.say || "") && ph.length) { b.photo = `photos/${ph.shift().file}`; continue; } // 그 배 사진이 갑판·바다 클립보다 '배'를 더 잘 보여 준다
      for (const c of left.filter((x) => sayShows(b.say, x)).slice(0, want(b))) { b.broll.push(`clips/${c}`); left.splice(left.indexOf(c), 1); }
      // 12-19 대장: 실제 장소 클립을 뒤집거나 다시 쓰지 않는다 — 같은 항구는 다른 사진(위키미디어 항구 사진)으로, 없으면 그 줄은 다른 볼거리
      if (!b.broll.length) { const q = pp.find((x) => seeShows(b.say, x.see)); if (q) { b.photo = `photos/${q.file}`; pp.splice(pp.indexOf(q), 1); } } // 항구 사진(위키미디어)
    }
    for (const b of bg) if (left.length && !b.broll.length && !b.photo && !b.reuse) b.broll.push(`clips/${left.shift()}`);
    for (let more = true; more && left.length; ) { more = false; for (const b of [...bg].sort((x, y) => (y.dur || 3) - (x.dur || 3))) if (left.length && !b.photo && !b.reuse && b.broll.length < want(b)) { b.broll.push(`clips/${left.shift()}`); more = true; } }
    // 12-16 대장: 남색 단색 장면을 남기지 않는다 — 클립이 모자란 장면은 이 편이 쓴 바다 클립을 다른 구간(뒤쪽 시작)·좌우 반전·반대 확대로 다시 쓴다.
    //   b.reuse 로 따로 적어 gate 18(같은 클립 반복)의 '그대로 반복'과 구분하고, manifest 에는 reuse 로 남긴다. 바다(sea) 클립만(항구·배 화면은 다시 안 씀)
    // 12-16 대표("2번과 3번으로"): 클립이 모자란 장면에는 먼저 그 배의 위키미디어 사진(kit/photos.mjs)을 켄번스로. 사진마다 한 번만, 배 안 사진은 뒤쪽 장면에
    for (const b of bg) if (!b.broll.length && !b.photo && !b.reuse && ph.length) b.photo = `photos/${ph.shift().file}`;
    const sea = allowedClips(scope).filter((c) => /sea/.test(clipKind(c)) && !avoid.has(c));
    let r = 0;
    // 12-19 대장: 남은 빈 장면에는 이 편 항구 사진을 먼저, 바다 클립 다시 쓰기는 한 편에 한 번만(한 구간). 30일 장부는 같은 원본 파일로 센다(assetledger 는 파일 이름·해시로 셈)
    for (const b of bg) if (!b.broll.length && !b.photo && pp.length) b.photo = `photos/${pp.shift().file}`;
    for (const b of bg) if (!b.broll.length && !b.photo && !b.reuse && old.length) b.broll.push(`clips/${old.shift()}`);
    let reused = 0;
    for (const b of bg) if (!b.broll.length && !b.photo && !b.reuse && sea.length && reused++ < 1) {
      const prev = new Set((beats[beats.indexOf(b) - 1]?.broll || []).map((c) => c.split("/").pop()));
      b.reuse = Array.from({ length: 1 }, (_, k) => { let c = sea[r++ % sea.length]; if (prev.has(c) && sea.length > 1) c = sea[r++ % sea.length]; return { clip: `clips/${c}`, at: 1.6, flip: (r + k) % 2 === 0 }; });
    }
  }
  // 12-19 대표 확정 컨셉 B "알리미 언니": 알림 카드·종류 딱지·첫 문장·말버릇(kit/allimi.mjs)
  const conceptBadge = applyConcept(data, tpl, beats);
  const c = data.card || {};
  // 제휴 칸이 채워지면 카드 표지에 광고 표시를 찍는다(문구는 affiliate.disclosure, 없으면 기본 문구)
  const aff = data.affiliate && (data.affiliate.partner || data.affiliate.url) ? data.affiliate : null;
  const ad = aff ? (aff.disclosure || `광고 · ${aff.partner || "제휴"} 제휴 링크 포함`) : "";
  return {
    template: tpl,
    beats,
    clipScope: scope || null,
    // 위쪽에 줄곧 떠 있는 제목(크달식 고정 제목의 형식만 가져옴). 두 줄, [ ] 안은 강조
    headline: data.video?.headline || [c.cover_kicker || data.scope_note || "", data.title].filter(Boolean).slice(-2),
    endLine: data.video?.end_line || "자세한 내용은 설명란 링크",
    endSay: data.video?.end_say || END_SAY,
    cover: { kicker: c.cover_kicker || data.scope_note || "", title: c.cover_title || data.title, sub: c.cover_sub || data.summary || "", ad, lines: coverLines(data) },
    cards,
    dropped, // 칸이 비어 뺀 장면(콘텐츠 기준 1장). 핵심 칸이면 brief 검사에서 보류
    // DM 을 켠 편(card.dm: true)은 확정 안내 문구를 기본으로 쓴다. 직접 쓰더라도 '정리본'이 들어가야 한다(make.mjs 사전 검사)
    // 릴스 기본은 정리본 편(card.dm 생략 = 켜짐, 2026-12-02 대장 결정). dm: false 로 끈 편만 프로필 링크
    lastLine: c.last_line || (c.dm === false ? PROFILE_LINE : DM_LINE),
    lastSay: c.last_say || c.last_line || (c.dm === false ? PROFILE_SAY : DM_SAY), // 따로 안 주면 화면 글자를 그대로 읽는다
    scope: data.scope_note || "",
    badge: conceptBadge || data.video?.badge || "",
    design: data.video?.design || "", font: data.video?.font || "", bodyFont: data.video?.body_font || "", layout: data.video?.layout || "", // 알림 종류 딱지(추천·가격·새 배·출발·궁금증 알림) — 위 고정 띠 첫 줄
  };
}
