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
| `first_seen` | 처음 본 날(12-23~). 잠깐 빠졌다 돌아와도 처음 날 그대로. 문서 머리 `first_seen_since`(2026-12-19, 목록 시작일)와 같은 날이면 "처음부터 있던 일정"이라 '새로 들어온' 에 넣지 않는다 |
| `is_new` | '새로 들어온 크루즈'에 쓸 칸. 목록 시작 때부터 있던 것과, 프린세스 수집을 되살려 처음 채우는 기간(~2027-01-06)에 들어온 것은 false |
| `stop_count` | 들르는 곳 수: 출발·도착 항구와 지나가며 보기만 하는 곳(해상 관광·빙하·피오르·해협 등) 빼고, 같은 항구 이어서 묵으면 하나. 일정표가 출발 항구뿐이면 null |
| `round_trip` | 출발 항구 = 도착 항구면 true, 다르면 false, 모르면 null |
| `sea_days` | 바다에만 있는 날 수. 날짜별 일정표가 모든 날을 덮는 출처(카니발·프린세스·ICK, 로열캐리비안·셀러브리티는 다시 읽은 일정부터)만, 모르면 null |
| `sellers[].tax_included`, `tip_included`, `flight_included` | 그 판매처 가격에 세금·팁·항공이 들었는지 true/false/null(모름). 선사·트립닷컴의 배만 가격은 항공 false |
| `incl` | `{tax, tip, flight}`: true = 이것이 든 가격이 하나라도 있음, false = 모든 판매처가 불포함, null = 모름. **"포함"으로 거를 때는 true 만** |
| `has_package`, `has_cruise_only` | 패키지(항공·숙박 등 포함) 판매처가 있는지, 배만 판매처가 있는지 |
| `price_history[]` | 이 일정의 가격 기록 파일(저장소 경로). 한 줄 = 값이 바뀐 날의 값(계단식), 언제부터 며칠 봤는지는 같은 폴더 `_seen.json`. 없으면 [] |
| `merged_from` | 같은 배·출발일·박수라 이 일정에 판매처로 합친 트립닷컴·여행사 단독 일정 id |
| `source`, `src_url` | 내부 기록용(화면에 출처로 쓰지 않음) |

## 항구 이름
- 같은 항구의 다른 표기(인천/인천(서울), 치비타베키아(로마)/로마(치비타베키아) 등)는 `collect/lib/ports_ko.mjs` 의 PORT_SAME 으로 한 가지로 맞춘다. 다른 항구일 수 있는 짝(뉴욕/케이프리버티 등)은 합치지 않는다.

## 화면에 쓸 때
- `tax_included:null` 이나 `per:null` 인 요금(로열캐리비안·셀러브리티의 최저가)은 "세금·조건 미표기"처럼 조건을 알 수 없다고 작게 붙인다.
- 통화가 다른 요금끼리(USD·EUR)는 그대로 비교하지 않는다.
- `checked_at` 이 7일 넘은 일정은 "확인일"을 같이 보여 주거나 목록에서 뒤로 보낸다.
