# 크루즈 정보 자동 수집기 (collect/)

한국 사람이 타거나 살 수 있는 크루즈 정보(새 일정, 출발 항구·날짜·기간·기항지, 금액과 조건, 특가, 새 배·새 항로 소식)를 하루 1번 모은다. 모은 것으로 정보 파일(`DATA_FORMAT.md` schema_version 1)과 "오늘의 새 소식"을 만든다.
출처 조사 결과와 각 출처를 쓰거나 빼는 이유는 `크루즈봇/정보수집_출처목록.md`에 있다. 만든 날은 2026-12-07이다.

## 실행
```
node collect/run.mjs                 # 수집 → 비교 → 정보 파일 → 콘텐츠 기준 검사
node collect/run.mjs --offline       # 받지 않고 지난 상태로 다시 만들기만
node collect/run.mjs --ship "MSC 벨리시마"   # ⑤ 배 편의 배를 직접 고름
node collect/import-saved.mjs <저장한.html> <원래 주소> ["확인한 사람"]   # 사람이 확인한 페이지 넣기
```
Node 22 이상이면 된다. 따로 설치할 패키지는 없다. Princess 출처만 헤드리스 브라우저가 필요하다: 저장소에 넣지 않고 클라우드에서는 워크플로가 임시로 깐다. 이 PC에서는 `COLLECT_PLAYWRIGHT`(playwright-core 폴더)와 `COLLECT_CHROMIUM`(크롬 실행 파일)을 주면 쓴다. 클라우드에서는 `.github/workflows/cruise-collect.yml`이 돈다. 지금은 손으로 실행하는 것만 켜 두었고, 예약 실행은 대장이 확인한 뒤 켠다.

## 결과 (`COLLECT_OUT`, 기본 `collect/out/`)
| 파일 | 내용 |
|---|---|
| `info/*.json` | 정보 파일. 주제 종류는 `brief.type`(1~6)에 있다. 콘텐츠_기준 2장 검사 결과는 `collect_check`에 있다. `video.scenes`는 데이터 칸으로만 만든 장면 초안(`draft: true`)이다. `node kit/brief.mjs`와 `node kit/lint-ko.mjs`를 통과하게 만든다 |
| `today-날짜.md` / `.json` | 오늘의 새 소식: 새 일정, 가격 변동, 새 특가, 사라진 일정, 뉴스, 만든 파일과 통과 여부 |
| `ledger.csv` | 정보 파일에 들어간 값 하나가 한 줄이다(설계 초안 3장 칸). 출처 주소, 원문 인용, 해시, 확인일을 함께 적는다 |
| `recs-날짜.json` / `.md` | 추천 후보: 지역별로 14~180일 안에 출발하는 일정 중 공식 출처의 조건 8칸이 다 찬 것만, 박당 가격이 낮은 순으로 3개씩. 알림 한 줄, 알리미 카드 칸(배·언제·어디서·며칠·얼마부터·이런 분께), 직항·시차·원화 대략값이 붙는다 |
| `requests-날짜.json` | 이번 실행에서 보낸 요청 목록. 인증키는 `***`로 지운다 |

## 사람이 확인하는 절차 (자동 수집이 막힌 곳)
약관이 자동 수집을 막거나 방화벽·봇 확인 화면이 나오는 곳에서 쓴다. 지금 대상은 CruiseTimetables, CruiseTMK, NCL, CruiseDirect·CruiseSheet 같은 비교 사이트다. 사람이 브라우저로 직접 본 페이지만 넣는다.
1. 평소 쓰는 브라우저로 **공식 페이지**를 연다. 로그인하지 않은 상태로 연다. 일정이나 요금이 화면에 다 뜰 때까지 기다린다.
2. Ctrl+S를 누르고 형식에서 **"웹페이지, 전체"**를 고른다. 이 형식이어야 화면에 그려진 글자까지 저장된다. 파일 이름은 그대로 둬도 된다.
3. 주소창의 주소를 복사한다.
4. `node collect/import-saved.mjs <저장한.html> <복사한 주소> "확인한 사람"`을 실행한다. 결과는 `state/manual/`에 해석한 값과 확인한 사람·날짜로 남는다.
5. `node collect/run.mjs --offline`을 실행해 정보 파일에 반영한다.

지켜야 할 것:
- 저장한 html 원본은 개인 PC에만 둔다. 저장소에 올리지 않는다.
- 공개로 나가는 파일에는 주소와 sha256만 남는다(`lib/scrub.mjs`).
- 지금 해석기가 있는 페이지는 CruiseTimetables 날짜·연도 페이지와 CruiseTMK 특가 상세뿐이다. 다른 사이트는 정보수집 세션에 해석기 추가를 요청한다.

## 가격 기록 (`data/price-history/`, 2026-12-09)

센 훅("지난주보다 N 내림", "기록 시작 이후 최저", "○○ 매진")의 근거입니다. 콘텐츠_기준.md 4-1장.

- 일정 하나(같은 배·같은 출항일)마다 `<판매처>-<항차 또는 배>-<출항일>.jsonl` 파일 하나. 한 줄 = 하루·판매처·방 종류 하나의 시작가.
- 칸: `observed`(본 날), `seller`, `currency`, `cabin`, `amount`, `url`, `sha256`(본 화면 글자의 해시), `tax_included`, `price_kind`, `sold_out`, `promo`, `promo_ends`(공식 화면에 날짜가 있을 때만).
- **덧붙이기만** 합니다. 2026-12-09부터는 값(금액·매진·마감일)이 **바뀐 날에만** 줄을 씁니다(일정이 수백 개라 날마다 쓰면 너무 커짐). 어느 날의 가격 = 그날 이전 마지막 줄. 처음 본 날·마지막 본 날·본 날 수는 `_seen.json`(날마다 덮어씀)에 있습니다. 클라우드는 `_seen.json` 말고 지운 줄이 있으면 올리지 않고 멈춥니다.
- 기록 출처는 약관이 막지 않는 공식 출처만: Princess 공식, Carnival 공식, ICK(MSC 공식 파트너). CruiseTMK·CruiseTimetables·여행사 화면은 기록하지 않고, 원문 인용도 넣지 않습니다.
- 한 번 기록된 Princess 일정은 지역 목록에서 빠져도 날마다 다시 봅니다.
- 추천 후보(`recs-*.json`)마다 `price_history`(기록 시작일·기록한 날 수)와 `hook_evidence`가 붙습니다. `hook_evidence`는 참일 때만 생깁니다.
  - `price_drop_day`: 바로 전 기록일보다 내림
  - `price_drop_week`: 5~9일 전 기록보다 내림 → "지난주보다 US$70 내림"
  - `record_low`: 기록한 날 7일 이상, 기간 14일 이상이고 지금이 가장 쌀 때만 → "기록 시작(날짜) 이후 가장 싸요" + 작은 글씨 `small_print`
  - `sold_out`: 마지막 기록일 공식 화면의 매진 표시
  - `promo_ends`: 공식 화면에 적힌 프로모션 마감일
- 환율도 고시일마다 `_fx.jsonl`에 남깁니다(ECB, 키가 있으면 수출입은행 매매기준율 `exim-usd`). 추천 후보의 원화 환산은 수출입은행 값이 있으면 그것을 씁니다. 수출입은행 홈페이지 환율 화면은 봇 확인(쿠키 되돌림)이 있어 열지 않고, 오픈 API 인증키(`EXIM_KEY`, 무료 가입)가 있을 때만 받습니다.
- 요청 간격은 모든 사이트 2초 이상(Princess 3초)입니다. 하루 1회 실행은 워크플로 cron 을 켜야 합니다(지금은 주석, 대표 확인 뒤 켬).

## 상태 (`COLLECT_STATE`, 기본 `collect/state/`, 클라우드에서는 `cruise-collect` 브랜치)
- `sailings.json`, `deals.json`, `news-seen.json`: 어제 본 목록이다. 비교 기준으로 쓴다.
- `auto-*.json`: 마지막으로 자동 수집에 성공한 결과다. 사이트가 막힌 날에도 일정이 "사라짐"으로 잘못 뜨지 않게 남겨 둔다.
- `manual/*.json`: 사람이 확인한 저장 페이지다. 항목마다 `checked_by`와 `checked_at`이 붙는다.

## 규칙 (지키는 것)
- **수집기임을 숨기지 않는다.** 브라우저인 척하는 User-Agent는 쓰지 않는다. 방화벽이 이 수집기를 막는 사이트는 자동 수집에서 빼고, 사람이 확인한 저장 페이지만 넣는다.
- robots.txt를 지킨다. robots.txt를 받을 때 401이나 403이 오면 전체 금지로 본다. 같은 사이트에는 2초 넘게 간격을 둔다. Crawl-delay가 더 길면 그 값을 따른다.
- 약관이 자동 수집을 금지한 곳은 넣지 않는다. Royal Caribbean, Celebrity, Silversea, CruiseMapper가 여기에 해당한다.
- 로그인, 회원 페이지, 예약 조회 페이지는 쓰지 않는다. 사람 개인정보는 모으지 않는다. 뉴스는 제목과 링크만 가져온다.
- 약관이 "승낙 없는 복제·제공 금지"인 출처(CruiseTMK·롯데관광·노랑풍선)와 답을 기다리는 CruiseTimetables는 공개로 나가는 파일에 원문 인용을 남기지 않는다. 주소와 sha256만 남긴다. 클라우드는 `COLLECT_PUBLIC=1`로 돌고 `lib/scrub.mjs`가 state와 결과물을 정리한다(대장 결정 2026-12-07). ICK처럼 복제 금지가 없는 출처는 요금 조건 한 문장을 근거로 남긴다.
- 비밀값은 환경변수로만 받는다(`DATA_GO_KR_KEY`). 출력이나 기록에 남기지 않는다.
- ICK처럼 선실 등급을 안 적고 "2인 1실 기준 1인 최저 비용"만 적은 요금은 `cabin: "최저가 선실(등급 미표기)"`로 채우고 원래 문구를 `basis`에 남긴다(대장 결정 2026-12-07).
- 금액은 조건 8칸(amount·currency·per·occupancy·cabin·tax_included·checked_at·source)이 다 차야 `fare`로 쓴다. 다 안 차면 `ref_price`(참고가)로만 남긴다. 영상에는 쓰지 않는다.
- 공식 출처(official_kind)가 아닌 값이 하나라도 들어간 파일은 `status: "재확인 필요"`로 둔다. `data/`로 옮기는 일은 검사기와 대장 확인을 거친 뒤에 한다.

## 출처별 상태 (`sources.json`의 `auto`)
| id | 자동 | 이유 |
|---|---|---|
| carnival | 켬 | Carnival 공식 미국판. 사이트가 쓰는 일정 검색 응답(JSON, robots 허용)에서 3~12개월 출항, 일정마다 1박 값이 가장 싼 출항 하나(4박 이상). 시작가 from·1인(2인 1실 평균)·세금·항구 비용 별도. 사실만 저장(제목·문구·사진 안 씀). 간격 3초, 하루 최대 10쪽 |
| princess | 켬(브라우저 있을 때) | Princess 공식 미국판. 헤드리스 브라우저로 읽음(수집기 UA·robots·간격 3초). 지역 목록(일본·아시아·지중해·북유럽·알래스카·카리브·호주)의 일정과 방 종류별 요금(1인·2인 1실·세금 포함). 봇 확인·차단이 나오면 우회 없이 뺌. `playwright-core`가 없으면 건너뜀 |
| ncl | 끔 | NCL 인천 출발 일정은 있으나 날짜·요금이 robots.txt 가 막는 /vacation-builder 페이지에만 있음 → 사람이 확인 |
| news | 켬 | 여행신문·Cruise Industry News·Seatrade·Cruise Hive RSS (제목·링크만) |
| busan-berth | 켬(키 있을 때) | 부산시 크루즈 선석스케줄 공식 API. 키가 없으면 건너뜀 |
| repo | 켬 | 저장소 `data/*.json`의 공식 확인값 |
| ctt | 끔 | CruiseTimetables 방화벽이 수집기 UA를 403으로 막음 → 사람이 저장한 페이지만 |
| tmk | 끔 | CruiseTMK가 수집기 UA에 robots.txt부터 403을 줌. 약관 24조도 있음 → 제휴·서면 동의 후 |
| wiki | 끔 | 위키미디어 robots.txt가 API 경로를 막음 |

## 파일
`run.mjs`(전체 흐름), `import-saved.mjs`(사람 확인 페이지), `lib/http.mjs`(robots·간격·해시), `lib/html.mjs`, `lib/names.mjs`(영문 → 한국어 이름. 지도 항구 이름과 같은 글자), `lib/build.mjs`(주제별 정보 파일), `lib/check.mjs`(콘텐츠_기준 2장 검사), `adapters/*.mjs`(출처별 해석기)

## 꿀팁 사실(data/tips/, 2026-12-10)
- `data/tips/<선사>.json`: 선사 공식 FAQ·정책 페이지에서 뽑은 숫자·규칙만. 항목마다 url·checked_at·sha256·15단어 이하 인용(quote_en)·verified.
- `entry.json`: 한국 여권 입국 규정(미국 ESTA·일본·캐나다 eTA·유럽 ETIAS/EES·호주 ETA), 정부 사이트만.
- `msc.json`: msccruises.com 은 robots.txt 401 → 자동 수집 안 함, 사람이 채울 목록만.
- 확인: `node collect/tips.mjs` — 페이지를 robots 지키며 3초 간격으로 받아 인용 문구가 지금도 있는지 본다. 없으면 verified=false, 페이지가 바뀌면 page_changed_at.
- **제작은 verified=true 인 항목만 쓴다.** why_manual 이 붙은 항목은 사람이 공식 페이지를 보고 확인한 뒤에 쓴다.
- 주 1회(월 06:40 KST) `.github/workflows/cruise-tips.yml` 이 클라우드에서 헤드리스 브라우저까지 써서 다시 확인한다. 인용이 사라지면 verified=false + changed_at, 목록은 `data/tips/_changes.jsonl`(실행 요약에도 표시). 페이지를 못 받거나 쿠키 창만 보이면 지난 결과를 유지한다.
- `conflict`: 같은 값을 공식 페이지 두 곳이 다르게 적으면(예: CHEERS! 59.99/59.95) 둘 다 보류, 같아지면 자동으로 풀림.
- `topic: "summary"`(입국 요약): `from` 근거가 모두 verified·manual 일 때만 verified. `ports` 는 수집 일정 항구 이름에서 나라별로 나눈 것.
- 사람이 볼 목록: 바탕화면 `크루즈봇/대표_직접확인.md`. 대표가 확인하면 그 칸에 `manual: true`·값·checked_at 을 넣는다.
