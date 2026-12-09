// 새 포맷 후보 만들기(포맷실험_자동화.md 4장) — 주 1회
//  Gemini 가 이번 성적 + 포맷 창고 + 콘텐츠 기준 요약을 읽고 후보 3개를 낸다 → formats/<id>.json(상태 "후보")
//  → kit/formats.mjs checkCandidate(필요한 사실 칸이 지금 데이터에 있나·금지 문구·센 말 근거 종류·길이·알리미 카드) 통과하면 "시험중"
//  키: GEMINI_API_KEY(환경변수, 값은 출력하지 않음). 모델: GEMINI_MODEL(기본 gemini-3.5-flash-lite — 2.5-flash 는 새 사용자에게 막힘, 2026-12-09). 키가 없으면 아무것도 안 쓰고 끝낸다
//  다른 채널 화면은 베끼지 않는다(구조만: 훅 위치·장면 수·비교 방식)
//  node kit/format-gen.mjs [--date YYYY-MM-DD] [--metrics DIR] [--dry]
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadFormats, loadMetrics, percentiles, statsBy, factPool, checkCandidate, FORMATS_DIR, RULES } from "./formats.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const date = opt("--date") || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const dry = a.includes("--dry");

// 콘텐츠 기준(요약). 원문 파일이 있으면 앞부분을 더 붙인다(CRUISE_CONTENT_RULES)
const RULES_TEXT = `- 한 편마다 어떤 배가, 언제, 어디서, 얼마에 같은 실제 사실을 준다. 정보가 없다고 알리는 장면은 만들지 않는다.
- 숫자·날짜·가격은 데이터에 출처가 있는 것만. 가격은 날짜·1인·세금 포함 여부를 함께.
- 센 훅(역대급·최저가·다시 없는·내렸어요·마감 임박·남은 자리)은 그 근거 칸(가격 기록 2개 이상·마감일·남은 자리 확인)이 있을 때만.
- 우리는 배에 타지 않는다(탄 것처럼 쓰지 않음). 촬영 없음: 자료화면·지도·숫자 그래픽.
- 모든 포맷에 '알림이 온다' 장치(첫 장면 알림 카드)와 끝 앞 '알리미 카드'를 남긴다.
- 30~40초, 세로 1080×1920, 한 장면 정보 덩어리 2개까지, 한 줄 14자까지.`;
const rulesFile = process.env.CRUISE_CONTENT_RULES;
const rulesText = RULES_TEXT + (rulesFile && existsSync(rulesFile) ? "\n\n[콘텐츠_기준.md 앞부분]\n" + readFileSync(rulesFile, "utf8").slice(0, 6000) : "");

const NEEDS_HELP = `needs 에 쓸 수 있는 값(이 밖의 값은 검사에서 떨어짐):
schedule(일정+요금+기항지 있는 편), fare_nights(요금과 박수), itinerary_ports:N(항구 N곳 이상), price_history:N(가격 기록 N일 이상),
price_drop(같은 방 종류 가격이 내림), compare_budget:N(1박 가격 ±20% 안의 배 N척), month_departures:N(한 달 안 출발 N개),
compare_source(호텔·제주 여행 같은 비교 금액 출처), faq(처음 타는 사람 질문 정리본), new_ship(새 배 첫 출항 정보)
hook_kinds 값: 가격 기록, 마감, 남은 자리, 비교 충격, 숫자 충격, 반전
scenes 의 줄은 자동 쓰기 엔진이 그릴 줄 아는 말로만 쓰세요(이 밖의 말을 쓰면 검사에서 떨어짐):
첫 줄 "훅: …" — 훅 말에 다음 중 하나가 들어가야 함: "−N만 원"(가격 내림), "같은 돈"(1박 가격 비슷한 배 비교), "1박 최저"(한 달 출발 중 최저), "항구 N곳", "질문", "가장 센 숫자"
가운데 줄: "배·출발일", "항구 경로" 또는 "경로 그리기(항구마다 도착·출발 시각)", "가격(굴러 올라가기)", "가는 길", "배 1"~"배 5", "1위"~"5위", "고르는 기준 한 줄", "짧은 답(숫자)", "실제 일정 예시"
끝 줄 "알리미 카드"`;

export async function generate({ formats, stats, key, model }) {
  const table = formats.map((f) => `- ${f.id} | ${f.name} | ${f.status} | ${stats[f.id]?.n || 0}편 | 평균 순위 ${stats[f.id] ? Math.round(stats[f.id].pctMean * 100) + "%" : "-"} | ${f.summary}`).join("\n");
  const prompt = `당신은 한국어 크루즈 정보 쇼츠 채널 '크루즈알리미'의 포맷 기획자입니다.
지금 포맷 창고와 성적:
${table}

콘텐츠 기준:
${rulesText}

${NEEDS_HELP}

창고에 없는 새 포맷 후보 3개를 JSON 배열로만 답하세요. 성적이 좋은 포맷의 구조(훅 위치·장면 수·비교 방식)는 참고하되, 다른 채널 화면을 베끼지 마세요.
각 원소: {"id":"영문-소문자-하이픈","name":"한국어 이름","summary":"한 줄","needs":[...],"hook_kinds":[...],"hook_example":"첫 1.5초 화면 글자 예(실제 데이터로 채울 자리는 N·○○)","scenes":["훅: ...", "...", "알리미 카드"],"duration_s":{"min":30,"max":40},"why":"이 포맷을 시험할 이유 한 줄"}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j = await res.json();
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "[]";
  const arr = JSON.parse(text);
  return (Array.isArray(arr) ? arr : arr.formats || []).slice(0, 3);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) { console.log("GEMINI_API_KEY 없음 — 새 후보를 만들지 않고 끝냄"); process.exit(0); }
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const formats = loadFormats(), pool = factPool();
  const metricsDir = opt("--metrics") || process.env.CRUISE_METRICS_DIR || join(ROOT, "metrics");
  const stats = statsBy(percentiles(loadMetrics(metricsDir, { until: date })), (p) => p.format);
  let cands;
  try { cands = await generate({ formats, stats, key, model }); } catch (e) { console.error(`후보 만들기 실패: ${e.message}`); process.exit(1); }
  for (const c of cands) {
    const file = join(FORMATS_DIR, `${String(c.id || "").replace(/[^a-z0-9-]/g, "") || "x"}.json`);
    if (existsSync(file)) { console.log(`이미 있음, 건너뜀: ${c.id}`); continue; }
    const f = { ...c, status: "후보", created: date, origin: `gemini ${model} ${date}`, style: { design: "v3" }, keeps: ["알림이 온다 장치(첫 장면 알림 카드)", "알리미 카드(끝 앞)"], _file: file };
    const chk = checkCandidate(f, pool, formats);
    if (chk.pass) { f.status = "시험중"; f.checked_at = date; }
    f.check = chk;
    console.log(`${c.id}: ${chk.pass ? "검사 통과 → 시험중" : "검사 실패 → 후보로 둠: " + chk.fails.join(", ")}`);
    if (!dry) { const { _file, ...o } = f; writeFileSync(file, JSON.stringify(o, null, 2) + "\n"); }
  }
  console.log(`새 포맷은 시험중이 되면 ${RULES.minTrial}편까지 먼저 뽑힘(kit/formats.mjs pick)`);
}
