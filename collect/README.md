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
| `requests-날짜.json` | 이번 실행에서 보낸 요청 목록. 인증키는 `***`로 지운다 |

## 상태 (`COLLECT_STATE`, 기본 `collect/state/`, 클라우드에서는 `cruise-collect` 브랜치)
- `sailings.json`, `deals.json`, `news-seen.json`: 어제 본 목록이다. 비교 기준으로 쓴다.
- `auto-*.json`: 마지막으로 자동 수집에 성공한 결과다. 사이트가 막힌 날에도 일정이 "사라짐"으로 잘못 뜨지 않게 남겨 둔다.
- `manual/*.json`: 사람이 확인한 저장 페이지다. 항목마다 `checked_by`와 `checked_at`이 붙는다.

## 규칙 (지키는 것)
- **수집기임을 숨기지 않는다.** 브라우저인 척하는 User-Agent는 쓰지 않는다. 방화벽이 이 수집기를 막는 사이트는 자동 수집에서 빼고, 사람이 확인한 저장 페이지만 넣는다.
- robots.txt를 지킨다. robots.txt를 받을 때 401이나 403이 오면 전체 금지로 본다. 같은 사이트에는 1.5초 넘게 간격을 둔다. Crawl-delay가 더 길면 그 값을 따른다.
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
| princess | 켬(브라우저 있을 때) | Princess 공식 미국판. 헤드리스 브라우저로 읽음(수집기 UA·robots·간격 3초). 일본·아시아 목록에서 한국 항구 들르는 일정과 방 종류별 요금(1인·2인 1실·세금 포함). 봇 확인·차단이 나오면 우회 없이 뺌. `playwright-core`가 없으면 건너뜀 |
| ncl | 끔 | NCL 인천 출발 일정은 있으나 날짜·요금이 robots.txt 가 막는 /vacation-builder 페이지에만 있음 → 사람이 확인 |
| news | 켬 | 여행신문·Cruise Industry News·Seatrade·Cruise Hive RSS (제목·링크만) |
| busan-berth | 켬(키 있을 때) | 부산시 크루즈 선석스케줄 공식 API. 키가 없으면 건너뜀 |
| repo | 켬 | 저장소 `data/*.json`의 공식 확인값 |
| ctt | 끔 | CruiseTimetables 방화벽이 수집기 UA를 403으로 막음 → 사람이 저장한 페이지만 |
| tmk | 끔 | CruiseTMK가 수집기 UA에 robots.txt부터 403을 줌. 약관 24조도 있음 → 제휴·서면 동의 후 |
| wiki | 끔 | 위키미디어 robots.txt가 API 경로를 막음 |

## 파일
`run.mjs`(전체 흐름), `import-saved.mjs`(사람 확인 페이지), `lib/http.mjs`(robots·간격·해시), `lib/html.mjs`, `lib/names.mjs`(영문 → 한국어 이름. 지도 항구 이름과 같은 글자), `lib/build.mjs`(주제별 정보 파일), `lib/check.mjs`(콘텐츠_기준 2장 검사), `adapters/*.mjs`(출처별 해석기)
