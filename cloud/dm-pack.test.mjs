import test from "node:test";
import assert from "node:assert/strict";
import { buildDmPack, DM_MAX } from "./dm-pack.mjs";
const data = { title: "6월 출발 TOP3", checked_at: "2026-12-13", line: "카니발 크루즈",
  sailings: [{ line: "카니발 크루즈", ship: "카니발 선샤인", depart_date: "2027-06-09", nights: 10, embark_port: "바르셀로나", route: ["바르셀로나", "몰타"], src: "a" }],
  fares: [{ amount: 891, currency: "USD", per: "1인", occupancy: "2인 1실", cabin: "인테리어", tax_included: false, tip_included: false, price_kind: "from", source: "a", valid_for: "2027-06-09" }],
  sources: [{ id: "a", url: "https://example.com/x?y=1" }] };
test("정리본: 같은 정보 파일의 배·날짜·요금·공식 주소", () => {
  const r = buildDmPack(data);
  assert.deepEqual(r.problems, []);
  for (const s of ["카니발 선샤인", "2027.6.9 바르셀로나 출발 10박", "US$891부터", "세금 별도", "https://example.com/x", "2026.12.13"]) assert.ok(r.text.includes(s), s);
  assert.ok(!r.text.includes("?y=1"));
  assert.ok(r.text.length <= DM_MAX);
});
test("정리본: 요금 없으면 문제로 잡는다", () => {
  assert.ok(buildDmPack({ ...data, fares: [] }).problems.length > 0);
});
