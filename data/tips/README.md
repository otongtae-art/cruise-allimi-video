# data/tips — 크루즈 꿀팁 사실(정보수집 세션이 쌓음, 쓰기 엔진 cloud/write.mjs 가 읽음)

파일 하나가 선사 하나입니다(`carnival.json`, `princess.json`, `msc.json` …). 입국 규정처럼 선사와 상관없는 사실은 `entry.json` 처럼 따로 둡니다. `_` 로 시작하는 파일은 읽지 않습니다.

```json
{ "line": "Carnival", "line_ko": "카니발", "items": [ { ... }, { ... } ] }
```

## 항목(items) 공통 칸
- `id`: 선사 안에서 같은 항목은 같은 id(선사 비교는 id 로 맞춥니다). 예: `gratuity`, `drinks`, `wifi`, `boarding`, `luggage`, `dress`
- `topic`: `cost` · `check` · `entry` 중 하나
- `url`(https 공식 페이지), `checked_at`(YYYY-MM-DD), `quote_en`(15단어 이하 근거 문구)
- `verified: true`(collect/tips.mjs 가 페이지에서 근거 문구를 다시 찾음) 또는 `manual: true`(사람이 확인). 둘 다 아니면 쓰지 않습니다
- `basis`: 기준 한 줄(카드의 '기준' 칸). 예: "일반 객실 1인 1박", "7박 일정 기준"
- 선택: `source_name`, `source_short`(출처 이름 바꿀 때), `official_kind`

## topic 별 칸
| topic | 꼭 있어야 하는 칸 | 쓰는 포맷 |
|---|---|---|
| `cost` | `label`(예: 선상팁), `amount`(숫자), `currency: "USD"`, `per: "person_night"` | tip-cost(선사 하나에 3개), tip-compare(같은 id 가 선사 3곳에) |
| `check` | `label`, `value`(숫자), `unit`(분·개·번·kg…), `say`(숫자가 든 한 문장, ~요체), 선택 `say2`(한 문장 더) | tip-checklist(선사 하나에 3개) |
| `entry` | `country`, `need`(예: ESTA, 무비자 90일), `amount`(숫자, 없으면 0), `currency`, `apply_name`(말로 읽을 신청처, 신청이 없으면 "신청 없이"), `ports`(그 나라 항구 한국어 이름 목록), 선택 `apply_url` | tip-entry |

## 글 규칙(쓰기 검사 kit/lint-ko.mjs 가 막는 것)
- `label`·`say`·`need`·`apply_name` 은 화면과 목소리에 그대로 나갑니다. 업계 용어를 쓰지 않습니다: 항차·총톤수·기항지·기항·하선·**승선**·**출항**·입항·선적·**객실**·선상 봉사료 등 → "배에 타는", "배가 떠나기", "방"처럼.
- `check.say` 는 숫자가 들어간 사실 한 문장입니다. 예: "배가 떠나기 90분 전까지 타야 해요." 일반론("미리 알아 두면 좋아요")은 gate 12번(정보 없는 장면)에서 보류됩니다.
- 한 문장에 숫자 셋 이상, 쉼표 셋 이상은 쓰지 않습니다.

## 엔진이 하는 일
- tip-entry: 예로 드는 일정의 항구(타는 곳·내리는 곳 포함, 한국 항구 제외)가 **모두** 어느 나라 `ports` 에 있어야 그 일정을 씁니다. 모르는 항구가 하나라도 있으면 그 일정은 건너뜁니다(빠진 나라를 숨기지 않기).
- 금액 계산(1박 단가 × 박수, 합계)은 엔진이 하고, gate 가 tip_items 의 단가로 다시 계산합니다.
- 꿀팁은 콘텐츠_기준.md ⑥(처음 타는 사람 질문)이라 주 1편까지만 고릅니다(cloud/write.mjs TIP_PER_WEEK).
