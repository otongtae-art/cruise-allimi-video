# data/catalog — 홈페이지 검색·비교용 일정 목록

만드는 곳: `collect/catalog.mjs` (`.github/workflows/cruise-catalog.yml`: 매일 09:10·21:10 KST + 매일 수집이 끝날 때마다). 사람 손 없이 돈다.

자동 규칙: 지난 출발일·3주 넘게 확인 못 한 일정·공식 사이트맵에서 빠진(판매 끝난) 일정은 저절로 빠지고, 새 일정은 저절로 들어오고, 가격이 바뀌면 그날 값으로 바뀐다(내리면 price_drop·price-drops.jsonl). 한 소스가 실패하면 그 소스만 지난 목록을 유지하고 나머지는 갱신, 실패는 저장소 이슈로 알림.

## 파일
| 파일 | 내용 |
|---|---|
| `sailings.json` | 홈페이지가 읽는 일정 전체(아래 스키마). 한 줄 JSON |
| `price-drops.jsonl` | 최저가가 지난번보다 내려간 날마다 한 줄씩 덧붙임(지우지 않음) |
| `find-sailings.json` | 홈페이지 /find 받는 모양 그대로(notes 홈페이지_일정데이터_받는모양_2026-12-19.md). fares[].seller·price_kind, book_url 포함 |
| `health.json` | 소스별 실패 목록(fails). 실패한 소스는 지난 목록 유지, 이슈로 알림 |
| `_seen.json` | 수집기 내부용(주소별 마지막 확인일). 홈페이지는 안 읽음 |

## sailings.json
```
{
  kind: "catalog", generated_at: ISO시각, today: "YYYY-MM-DD",
  count: 편수, by_line: {선사: 편수}, by_region: {지역: 편수}, korea_departures: 한국 출발 편수,
  notes: [수집 메모],
  sailings: [ 일정 ]
}
```
일정 하나:
| 칸 | 뜻 |
|---|---|
| `id` | 고유 키(선사-항차-출발일). 날마다 같은 일정은 같은 id |
| `line`, `ship`, `ship_en` | 선사·배(한국어 이름, 없으면 영문) |
| `depart_date`, `arrive_date`, `nights` | 출발일·도착일·박수 |
| `embark_port`, `disembark_port` | 타는 항구·내리는 항구(한국어, 사전에 없으면 영문) |
| `ports` | 중간에 들르는 항구(순서대로, 바다 위 날 제외) · `route` 는 처음~끝 전부 |
| `region` | 지역: 한국 출발 · 일본 · 동남아·아시아 · 알래스카 · 지중해 · 북유럽 · 카리브 · 멕시코 · 하와이 · 호주·뉴질랜드 · 기타 등 |
| `korea_departure`, `korea_ports` | 한국 항구에서 출발하는지, 들르는 한국 항구 |
| `fares[]` | 방 종류별 요금: `cabin`(null=등급 미표기), `amount`, `currency`(USD·EUR), `per`("1인" 또는 null=미표기), `occupancy`("2인 1실" 또는 null), `tax_included`(true/false/null=미표기), `tip_included`, `kind`("from"=부터) |
| `lowest` | 가장 싼 요금 하나(위와 같은 칸) |
| `per_night` | 최저가 ÷ 박수(같은 통화) |
| `tip_per_day` | 선사 팁 1인 1일 `{amount, currency, basis}` 또는 null(미확인). 0 이면 요금에 포함 |
| `sellers[]` | 판매처 줄 = 사이트 "최저가 판매처로 이동" 버튼. 칸: id, name, seller_type(cruise_line·cruise_line_kr_agent·travel_agency·ota), kind(cruise_only=배만 / package=항공·숙박 등 포함), amount, currency(USD·KRW), per, price_kind, url(그 판매처 상품 페이지), checked_at. 여행사 줄은 + product_name, agency_depart_date, agency_nights, includes{flight,hotel,tips,guide,tax,shore_tour}, status. ota(트립닷컴) 줄은 kind cruise_only·KRW·tax_included true(항구 이용료 포함)·같은 배·같은 출발일·같은 박수일 때만 붙음. 링크 없는 줄·4일 넘게 다시 확인 못 한 여행사 줄은 매일 갱신 때 빠짐 |
| `seller_count` | sellers 줄 수 |
| `agency_only` | 선사 일정과 짝 없는 여행사 단독 한국 출발 상품(fares 비고 sellers 만 있음) |
| `price_drop` | 값이 내려간 일정만: `{from, to, currency, from_date, to_date}` |
| `checked_at` | 마지막 확인일 |
| `source`, `src_url` | 내부 기록용(화면에 출처로 쓰지 않음) |

## 화면에 쓸 때
- `tax_included:null` 이나 `per:null` 인 요금(로열캐리비안·셀러브리티의 최저가)은 "세금·조건 미표기"처럼 조건을 알 수 없다고 작게 붙인다.
- 통화가 다른 요금끼리(USD·EUR)는 그대로 비교하지 않는다.
- `checked_at` 이 7일 넘은 일정은 "확인일"을 같이 보여 주거나 목록에서 뒤로 보낸다.
