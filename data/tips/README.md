# data/tips — 크루즈 꿀팁 사실(정보수집 세션이 쌓음, 쓰기 엔진 cloud/write.mjs 가 읽음)

파일 하나가 선사 하나입니다(`carnival.json` · `princess.json` · `msc.json`, 파일의 `id` 로 수집 일정의 선사와 맞춥니다). 입국 규정은 `entry.json` 입니다. `_` 로 시작하는 파일은 읽지 않습니다.
엔진은 `verified: true`(collect/tips.mjs 가 공식 페이지에서 근거 문구를 다시 찾음) 또는 `manual: true` 이고, https `url` 과 `checked_at` 이 있는 칸만 씁니다.
칸 이름은 정보수집의 칸(topic=분류, topic_ko, fact_ko, value, unit, url, quote_en)을 그대로 읽고, 엔진 칸으로는 kit/formats.mjs `normTip` 이 바꿉니다.

| 엔진 칸 | 정보수집 칸에서 이렇게 알아봅니다 | 더 있어야 하는 칸 | 쓰는 포맷 |
|---|---|---|---|
| 비용(cost) | `value` 숫자 + `unit` 이 `USD/인/일` 또는 `USD/일` | 없음. 같은 topic 이 여럿이면 파일에서 앞의 것 하나(일반 방 등 기본) | tip-cost(선사 하나에 3개: 팁·음료·와이파이), tip-compare(같은 topic 이 선사 3곳에) |
| 숫자 사실(check) | `value` 숫자 | `say`: 숫자가 든 ~요체 한 문장(목소리로 나감). 선택 `say2` | tip-checklist(선사 하나에 3개) |
| 입국(entry) | 나라마다 요약 칸 하나 | `need`(예: ESTA, 무비자 90일), `fee`(숫자, 없으면 0)·`fee_currency`(기본 USD), `apply_name`(말로 읽을 신청처, 없으면 "신청 없이"), `ports`(그 나라 항구 한국어 이름 목록), `country`(US·CA 등 또는 한국어) | tip-entry |

- `basis`(카드 '기준' 칸)가 없으면 `fact_ko` 를 씁니다.
- 목소리·화면에 나가는 말(`say`·`need`·`apply_name`·`fact_ko`)에는 업계 용어를 쓰지 않습니다: 항차·기항지·기항·하선·**승선**·**출항**·입항·선적·**객실**·선상 봉사료 등. "배에 타는", "배가 떠나기", "방"처럼 씁니다(kit/lint-ko.mjs 가 막음).
- 한 문장에 숫자 셋 이상, 쉼표 셋 이상은 쓰지 않습니다. "미리 알아 두면 좋아요" 같은 일반론은 gate 12번(정보 없는 장면)에서 보류됩니다.
- tip-entry: 예로 드는 일정의 항구(타는 곳·내리는 곳 포함, 한국 항구 제외)가 모두 어느 나라 `ports` 에 있어야 그 일정을 씁니다. 모르는 항구가 하나라도 있으면 그 일정은 건너뜁니다.
- 금액 계산(1일 단가 × 박수, 합계)은 엔진이 하고, gate 가 tip_items 의 단가로 다시 계산합니다.
- 꿀팁은 콘텐츠_기준.md ⑥이라 주 1편까지만 고릅니다(cloud/write.mjs TIP_PER_WEEK).
