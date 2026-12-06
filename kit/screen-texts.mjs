// 화면에 나가는 글자 전부(그래픽 표·상자·끝 화면 포함)를 모아 말투 검사(2026-12-03 대장 검토 B-4)
// 사용: node kit/screen-texts.mjs data/<편>.json ...   (make.mjs 도 같은 함수를 부른다)
import { plan } from "./templates.mjs";
import { beatTexts } from "./kit.mjs";
import { lintKo } from "./lint-ko.mjs";
export function screenTexts(data, { reels = true } = {}) {
  const p = plan(data);
  const out = [];
  p.beats.forEach((b, i) => beatTexts(b).forEach((t) => out.push({ where: `화면 장면${i + 1}`, text: t, kind: "screen" })));
  out.push({ where: "끝 화면(유튜브)", text: p.endLine, kind: "screen" });
  if (reels) out.push({ where: "끝 화면(릴스)", text: p.lastLine, kind: "screen" });
  for (const c of p.cards || []) for (const t of [c.kicker, c.title]) if (t) out.push({ where: "카드", text: String(t).replace(/\[|\]/g, ""), kind: "screen" });
  return out;
}
if (process.argv[1] && process.argv[1].endsWith("screen-texts.mjs")) {
  const { readFileSync } = await import("node:fs");
  for (const f of process.argv.slice(2)) {
    const t = screenTexts(JSON.parse(readFileSync(f, "utf8")));
    const r = lintKo(t);
    console.log(`\n## ${f} → ${r.hold ? "보류" : "통과"}`);
    if (process.env.ALL) t.forEach((x) => console.log(`  [${x.where}] ${x.text}`));
    for (const h of r.hits.filter((h) => h.level !== "S3")) console.log(`  ${h.level} ${h.rule}: '${h.hit}' ← ${h.where} | ${String(h.text).slice(0, 70)}`);
  }
}
