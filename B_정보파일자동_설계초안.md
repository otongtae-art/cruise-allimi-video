# B. 정보 파일 자동 생성 — 설계 초안 (2026-12-05, 짧게)

목표: 대표 없이 "찾기 → 쓰기 → 검사" 가 돌아 `data/*.json`(DATA_FORMAT.md 형식)이 나오고, 기존 `make.mjs` 와 검사기(연습 모드)가 그대로 받는다. 게시·업로드 없음.

## 1. 읽을 공식 페이지 (official_kind 별)
| 종류 | 어디 | 무엇을 뽑나 |
|---|---|---|
| cruise_line | 선사 공식 일정 검색·배 소개·FAQ·포함 안내 페이지 (MSC, 로얄캐리비안, 실버시, 바이킹, 쿼크 등) | 출항일·항구 순서·박수, 배 크기·승객 수·방 넓이, 포함/별도 항목, 봉사료 |
| cruise_line_kr_agent | 선사가 지정한 한국 판매사 페이지 (partner_basis 근거 필수) | 한국 출발 일정, 한국어 상품명 |
| port | 부산항만공사·인천항만공사 크루즈 일정·통계 | 기항 횟수, 입항 예정 |
| government | 관광공사·해수부 보도자료 | 연도별 크루즈 입항 수 |

블로그·여행사 광고·커뮤니티 글은 읽지 않는다(출처로 못 씀).

## 2. 읽는 방법
1. **주소 목록 고정**: `sources/registry.json` 에 선사·항만별 시작 주소만 사람이 한 번 넣는다. 봇은 그 도메인 안에서만 따라간다(다른 도메인 링크는 버림).
2. **가져오기**: 정적 페이지는 HTTP + HTML 텍스트, 자바스크립트로 그리는 일정 검색은 헤드리스 크롬(Playwright, 로그인·쿠키 없이). robots.txt 지키고 요청 사이 간격 둠. 받은 원문은 `raw/<날짜>/<id>.html` + sha256 으로 보관.
3. **뽑기(Gemini 무료 등급)**: 원문 텍스트 조각을 주고 "이 글에 그대로 있는 값만, 각 값마다 원문 인용(quote) 한 줄" 형식의 JSON 으로 받는다. 값마다 quote 가 원문 텍스트에 **글자 그대로** 있는지 코드로 다시 찾고, 없으면 버린다(지어낸 값 차단). 무료 등급 호출 수 한도 안에서 하루 몇 페이지씩 나눠 돈다.
4. **쓰기**: 뽑은 값 → DATA_FORMAT.md 칸에 넣고, 화면용 문장(say, 해요체)은 정해진 틀 + `lint-ko.mjs`·`screen-texts.mjs` 통과분만.
5. **검사**: 사전 검사(make.mjs 0단계) → 검사기 연습 모드 → 통과한 것만 `data/` 로. 숫자가 지난번과 달라졌으면 "바뀜" 표시로 보류해 사람이 본다.

## 3. 장부(ledger) 칸 — `data/ledger.csv` 한 줄 = 뽑은 값 하나
| 칸 | 예 |
|---|---|
| fact_id | bel-gt |
| data_file | ship-msc-bellissima.json |
| field | facts[0].text |
| value | 171,598톤 |
| unit | 톤 |
| source_id | msc-bellissima |
| url | (공식 페이지 주소) |
| official_kind | cruise_line |
| quote | 원문 그대로 한 줄 |
| raw_sha256 | 받은 원문 해시 |
| fetched_at | 2026-12-05T09:00 |
| checked_at | 2026-12-05 |
| extractor | gemini-flash(무료) / 규칙 |
| quote_found | true/false (코드로 원문에서 다시 찾았는지) |
| prev_value | 지난번 값(바뀌었으면) |
| status | 확인됨 / 바뀜-보류 / 버림 |
| verifier | PASS/FAIL + 날짜 |

## 4. 전체 흐름(2026-12-05 대표 확정) — 찾기 → 선별 → 자료 → 올리기 → DM
```
[찾기] 허용 목록 공식 페이지를 하루 1번 읽음 → 지난번 원문과 비교(sha256·값 비교) → 새 소식·바뀐 값 = 후보
       후보는 주제 대기열 queue/topics.json 에 쌓임(같은 주제 중복은 합침)
[선별] 후보마다 점수 → 위에서 하루 1~2건
[자료] 한 건마다: 정보 파일(data/*.json) → 영상 2판(유튜브·릴스) + 표지 3장 + 정리본(사이트 정보 페이지 + 카드 1080×1350 몇 장)
[올리기] (지금은 연습 모드) 릴스·쇼츠 게시
[DM]    인스타 세션 코드가 장부의 '게시물 ↔ 자료' 연결을 읽어, 댓글 '정리본' → 그 편 정리본 주소를 DM
```

### 선별 점수(0~100, 규칙으로 계산 → 동점이면 Gemini 가 한 줄 이유를 붙임)
| 항목 | 배점 | 계산 |
|---|---|---|
| 새로움 | 30 | 처음 보는 일정·배 30 / 값이 바뀜(요금 제외 날짜·항구) 20 / 지난 편 보강 5 |
| 한국 출발 관련 | 25 | 부산·인천·제주 출발·도착 25 / 한국 기항 15 / 아시아 일정 8 / 그 밖 0 |
| 숫자 하나로 후킹 | 20 | 훅에 쓸 숫자(박수·톤·승객 수·기항 횟수)가 원문에 그대로 있음 20 / 없음 0 |
| 출처 확실 | 25 | cruise_line·port·government 공식 25 / 지정 한국 판매사(partner_basis 있음) 18 / quote 를 원문에서 못 찾음 → 후보 탈락 |
| 감점 | − | 최근 14일 안에 같은 배·같은 주제 −30, 요금만 있는 소식(조건 8칸 불완전) −40 |

### 장부: 게시물 ↔ 자료 연결 — `ledger/posts.json` (인스타 DM 이 읽는 파일)
| 칸 | 예 |
|---|---|
| post_key | 2026-12-06-morning |
| data_file / data_id | ship-msc-bellissima.json / shp-msc-bellissima |
| video_reels / video_youtube | 릴리스 cruise-2026-12-06-morning 의 파일 이름 + sha256 |
| covers | reels-cover.jpg · thumb.jpg · card-cover.jpg |
| summary_page | 사이트 정보 페이지 주소(예: /info/msc-bellissima) |
| cards | cards/01~0N.jpg (릴리스) |
| dm_keyword | 정리본 |
| dm_text | 정리본 링크 + 확인일 문장(make.mjs 의 정리본 안내와 같은 문장) |
| ig_media_id / yt_video_id | 게시 뒤에 채움(연습 모드에서는 비움) |
| status | made / posted / held |
| verifier | #번호 PASS |

## 5. 안 하는 것
게시·업로드·스케줄러 등록, 로그인 필요한 페이지, 요금 조건 8칸이 다 안 찬 요금 표시, 원문에 없는 값 채우기.
