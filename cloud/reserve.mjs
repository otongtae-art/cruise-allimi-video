// 게시 우선순위(대표 12-22 "클로드가 만든 완성 편 먼저, 하나도 없을 때만 클라우드 자동 편").
//   오늘 저녁 칸을 고르는 순서:
//     ① 오늘 날짜 예약 reserve/<오늘>.json (ready)
//     ② 날짜 없는 완성 편 보관함 reserve/ready/*.json — 아직 안 올린 편을 파일 이름(앞 번호) 순으로
//     ③ 바뀌어 남아 있던 자동 편(swapped, 이미 만든 릴리스가 있음) → 그래도 없으면 새 자동 편(write.mjs)
//   예약 편이라도 출발일이 지났거나 요금이 현재 자료(data/catalog/sailings.json)와 다르면 올리지 않고 다음 편으로, 알림을 남긴다.
//   요금이 없는 편은 요금 검사를 건너뛴다. 같은 편 두 번 금지(ledger/posts.json·보관함 made/posted), sha256·gate 확인은 run.mjs 그대로.
//   저녁 게시 준비(19:40) 전에 완성 편이 들어왔고 오늘 칸이 아직 안 올린 자동 편이면 완성 편으로 바꾼다(swapIn). 자동 편은 swapped 로 남긴다.
// 이 파일은 예약 파일을 읽기만 한다(reserve/*.json 은 대장 담당).
import fs from "node:fs";
import path from "node:path";

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const SWAP_BEFORE = "19:40"; // 저녁 게시 준비 시작(19:50 칸 - 10분)

// ①② 후보 목록(순서대로). 오늘 날짜 파일 → 보관함(이름 순)
export function candidates({ root, today }) {
  const out = [];
  const df = path.join(root, "reserve", `${today}.json`);
  if (fs.existsSync(df)) out.push({ src: "date", file: `reserve/${today}.json`, rv: readJson(df, null) });
  const box = path.join(root, "reserve", "ready");
  if (fs.existsSync(box)) for (const f of fs.readdirSync(box).filter((x) => /\.json$/i.test(x)).sort()) out.push({ src: "box", file: `reserve/ready/${f}`, rv: readJson(path.join(box, f), null) });
  return out;
}

// 이미 쓴 편: 게시 기록 + 보관함 앞뒤 날짜의 made/posted(오늘 칸은 exceptDay 로 따로)
export function usedFiles({ queue, today, back = 30, ahead = 14 }) {
  const s = new Set();
  for (const l of readJson(path.join(queue, "ledger", "posts.json"), [])) if (!l.practice && l.data_file) s.add(l.data_file);
  for (let k = -back; k <= ahead; k++) {
    const d = addDays(today, k);
    for (const e of readJson(path.join(queue, `${d}.json`), []) || []) if (["made", "posted"].includes(e.status) && d !== today) s.add(e.data_file);
  }
  return s;
}

// 현재 요금: data/catalog/sailings.json(매일 수집이 갱신)에서 같은 배·같은 출발일
export function currentFares({ root }) {
  const c = readJson(path.join(root, "data", "catalog", "sailings.json"), null);
  const m = new Map();
  for (const s of c?.sailings || []) {
    const k = `${s.ship}|${s.depart_date}`;
    const a = [...(s.fares || []).filter((f) => f && f.currency === "USD" && f.amount != null).map((f) => +f.amount), ...(s.lowest?.currency === "USD" && s.lowest.amount != null ? [+s.lowest.amount] : [])];
    m.set(k, [...(m.get(k) || []), ...a]);
  }
  return { map: m, date: c?.today || c?.generated_at?.slice(0, 10) || null };
}

// 예약 한 편 검사 → 못 쓰는 이유(없으면 null)
export function whyNot(c, { root, today, used, fares, dayFiles = new Set() }) {
  const rv = c.rv;
  if (!rv) return "예약 파일을 못 읽음";
  if (rv.ready !== true) return "ready 가 아님";
  if (rv.use_until && today > rv.use_until) return `쓸 수 있는 날이 지남(${rv.use_until}까지)`; // 영상·게시글에 적힌 출발일이 정보 파일 칸에 없는 편(12-23)
  const df = String(rv.data_file || "");
  if (!/^data\/[\w.-]+\.json$/.test(df) || !fs.existsSync(path.join(root, df))) return `정보 파일 없음(${df})`;
  if (used.has(df) && !(rv.repost === true && rv.video?.url)) return "이미 쓴 편(게시했거나 다른 날 만듦)";
  if (dayFiles.has(df)) return "오늘 보관함에 이미 있음(만들었거나 보류됨)";
  const d = readJson(path.join(root, df), {});
  const deps = [d.depart_date, ...(d.sailings || []).map((s) => s.depart_date)].filter(Boolean);
  if (deps.length && deps.every((x) => x <= today)) return `출발일이 지남(${deps.sort().at(-1)})`;
  // 요금: 정보 파일의 '…부터' 달러 요금이 현재 자료와 다르면(1달러 넘게) 안 올림. 정보 파일에 요금이 없거나 현재 자료에 그 일정이 없으면 건너뜀
  const mine = (d.fares || []).filter((f) => f && f.currency === "USD" && f.amount != null && (f.price_kind ?? "from") === "from").map((f) => +f.amount);
  const now = fares.map.get(`${d.ship}|${d.depart_date}`);
  if (mine.length && now?.length && !mine.some((a) => now.some((b) => Math.abs(a - b) <= 1))) return `요금이 현재 자료와 다름(편 ${mine.join("·")}달러 · 현재 ${[...new Set(now.map((x) => Math.round(x)))].slice(0, 3).join("·")}달러, ${fares.date || "?"} 수집)`;
  return null;
}

// 오늘 쓸 완성 편 하나 고르기 → { pick: {src, file, rv, data_file} | null, skipped: [{file, why}] }
export function pick({ root, queue, today, dayFiles = new Set(), exclude = new Set() }) {
  const used = usedFiles({ queue, today }), fares = currentFares({ root }), skipped = [];
  for (const c of candidates({ root, today })) {
    if (exclude.has(c.file)) continue;
    const why = whyNot(c, { root, today, used, fares, dayFiles });
    if (!why) return { pick: { ...c, data_file: c.rv.data_file }, skipped };
    if (!(c.src === "box" && /^(이미 쓴 편|쓸 수 있는 날이 지남)/.test(why))) skipped.push({ file: c.file, why }); // 다 쓴·기한 지난 보관함 편은 조용히 넘김(알림 쌓이지 않게)
  }
  return { pick: null, skipped };
}

// 미리 렌더한 영상 찾기: 날짜 예약(늦은 날짜 먼저) → 보관함 reserve/ready/(이름 순). ready 와 상관없이 찾는다 → { url, sha256, gate, cover, repost, reserve } | null
export function findPrerendered({ root, dataFile }) {
  const list = (dir, re) => { try { return fs.readdirSync(path.join(root, "reserve", dir)).filter((x) => re.test(x)).sort().map((x) => path.posix.join(dir, x)); } catch { return []; } };
  for (const f of [...list("", /^\d{4}-\d{2}-\d{2}\.json$/).reverse(), ...list("ready", /\.json$/i)]) {
    const rv = readJson(path.join(root, "reserve", f), null);
    if (rv?.data_file === dataFile && rv.video?.url && rv.video?.sha256) return { ...rv.video, cover: rv.cover || null, repost: rv.repost === true, reserve: f };
  }
  return null;
}

// ③ 바뀌어 남은 자동 편(최근 7일, 릴리스 있음, 안 올림, 출발일 안 지남) — 이미 만든 영상을 다시 씀
export function reusable({ root, queue, today, used = usedFiles({ queue, today }) }) {
  for (let k = 1; k <= 7; k++) {
    const d = addDays(today, -k), day = readJson(path.join(queue, `${d}.json`), []) || [];
    for (const [i, e] of day.entries()) {
      if (e.status !== "swapped" || !e.release || used.has(e.data_file)) continue;
      const data = readJson(path.join(root, e.data_file), null) ?? readJson(path.join(queue, e.data_file), null);
      if (!data || (data.depart_date && data.depart_date <= today)) continue;
      return { date: d, index: i, entry: e };
    }
  }
  return null;
}

// 알림 기록(queue/alerts/<날짜>.json) — cloud/alert.mjs 가 이슈로 알린다. 같은 파일·같은 이유는 한 번만
export function noteSkipped({ queue, today, skipped }) {
  const f = path.join(queue, "alerts", `${today}.json`), all = readJson(f, []);
  for (const s of skipped.filter((x) => !/^오늘 보관함에 이미 있음/.test(x.why))) if (!all.some((a) => a.file === s.file && a.why === s.why)) all.push({ kind: "reserve_skipped", ...s, at: new Date().toISOString() });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(all, null, 1) + "\n");
}
export const alertedFiles = ({ queue, today }) => new Set(readJson(path.join(queue, "alerts", `${today}.json`), []).map((a) => a.file));

// 늦게 들어온 완성 편으로 바꾸기: 오늘 저녁 칸이 아직 안 올린 자동 편이면 → 자동 편 swapped, 완성 편 planned. 바꾸면 day 를 고쳐 돌려줌
export function swapIn({ root, queue, today, time, day }) {
  if (time >= SWAP_BEFORE || !Array.isArray(day)) return { swapped: false };
  if (day.some((e) => e.status === "posted" && !e.practice)) return { swapped: false };
  const rsvFiles = new Set(candidates({ root, today }).map((c) => c.rv?.data_file).filter(Boolean)); // reserved 칸이 없던 예전 기록(12-22 전)도 예약 편이면 자동 편으로 보지 않음
  const auto = day.find((e) => e.slot === "evening" && ["planned", "made"].includes(e.status) && !e.reserved && !rsvFiles.has(e.data_file));
  if (!auto) return { swapped: false };
  const r = pick({ root, queue, today, dayFiles: new Set(day.map((e) => e.data_file)), exclude: alertedFiles({ queue, today }) });
  noteSkipped({ queue, today, skipped: r.skipped });
  if (!r.pick) return { swapped: false, skipped: r.skipped };
  Object.assign(auto, { status: "swapped", note: `완성 편이 들어와 바꿈(${r.pick.file}) — 이 자동 편은 뒤에 다시 쓸 수 있게 남김${auto.note ? " · " + auto.note : ""}`, swapped_at: new Date().toISOString() });
  day.push({ slot: "evening", time: auto.time || "19:50", data_file: r.pick.data_file, format: "reserve", status: "planned", reserved: true, reserve_src: r.pick.file, note: `완성 편(${r.pick.file}) — 늦게 들어와 자동 편과 바꿈` });
  return { swapped: true, pick: r.pick, skipped: r.skipped };
}

// 가벼운 점검(due.mjs)용: 바꿀 후보가 있을 것 같은가(요금·정보 파일 검사는 run.mjs 에서)
export function swapLikely({ root, queue, today, time, day }) {
  if (time >= SWAP_BEFORE || !Array.isArray(day) || day.some((e) => e.status === "posted" && !e.practice)) return false;
  const rsvFiles = new Set(candidates({ root, today }).map((c) => c.rv?.data_file).filter(Boolean));
  if (!day.some((e) => e.slot === "evening" && ["planned", "made"].includes(e.status) && !e.reserved && !rsvFiles.has(e.data_file))) return false;
  const used = usedFiles({ queue, today }), al = alertedFiles({ queue, today }), here = new Set(day.map((e) => e.data_file));
  return candidates({ root, today }).some((c) => c.rv?.ready === true && !al.has(c.file) && !here.has(c.rv.data_file) && !used.has(c.rv.data_file));
}
