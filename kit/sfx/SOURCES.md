# 효과음 출처 (2026-12-02)

모두 이 PC 에서 **earshot 1.0.0**(https://github.com/Leonxlnx/earshot, MIT 라이선스)의 `earshot make` 로 만든 소리다.
earshot make 는 인터넷·외부 음원을 쓰지 않고, 공개 도메인 녹음에서 배운 수치 모델 또는 코드로 소리를 그 자리에서 계산한다. 상업적 사용 가능(MIT).

| 파일 | 만든 명령 |
|---|---|
| whoosh_1.wav | `earshot make "a wide breathy whoosh of air for a video cut" --seed 1 --mono` |
| whoosh_2.wav | `earshot make "a wide breathy whoosh of air for a video cut" --seed 11 --mono` |
| pop_3.wav / pop_21.wav / pop_22.wav | `earshot make "a small soft pop when a title lands" --seed 3 / 21 / 22 --mono` |
| thump.wav | `earshot make "a soft low boom for the final title card" --seed 31 --dur 0.7 --mono` |
| sea60.wav | `earshot make "calm ocean waves washing on a beach, ambience" --dur 60 --seed 6` (스테레오) |
| ding.wav | `earshot make "a bright two-tone phone notification chime, ding" --seed 1 --mono` (2026-12-07, 알림 도착 장치. earshot rank z +3.6 "notification chime") |

배경 음악은 파일이 아니라 편마다 `kit/bgm.mjs` 가 코드로 합성한다(저작권 없음).

예전 효과음은 `archive/sfx-old-source-unrecorded/` 로 옮겨 두고 쓰지 않는다. 예전 README 에는 "earshot make 로 만든 것"이라고 적혀 있지만 만든 명령이 남아 있지 않았고, earshot 채점에서 thump 가 "휙 소리"로 들렸다(맞는 소리 아님). 그래서 명령을 남기며 새로 만들었다.
