# 크루즈알리미 영상

크루즈 공식 자료(선사 발표·항만 공지)를 정리해 릴스·쇼츠 영상과 정리 카드를 만드는 코드입니다.

- `data/` 편마다 정보 파일(값마다 공식 출처·확인일)
- `kit/` 정보 파일 하나 → 영상(HyperFrames) + 카드 + 표지. `node kit/make.mjs data/<파일>.json <에피소드>`
- `cloud/` GitHub Actions 자동 제작(점검 `due.mjs`, 새는 것 검사 `leakcheck.mjs`, 목소리 견본 잠금 `seal-voice.mjs`), 설계는 `cloud/클라우드_이전_설계.md`
- `cloud/youtube.mjs`·`cloud/threads.mjs` 인스타에 올라간 편을 유튜브 쇼츠·스레드에도(스위치 파일이 있을 때만). 시험은 `node --test cloud/social.test.mjs cloud/youtube.test.mjs cloud/threads.test.mjs`
- `cloud/score.mjs` 매일 18:30 에 팔로워·좋아요·댓글 수를 `cruise-queue` 의 `ledger/score.json` 에 쌓는다(편끼리 견주기용). 시험은 `node --test cloud/score.test.mjs`
- 자료화면은 Pexels 영상(색 보정본, 저장소 밖 릴리스), 효과음은 earshot 으로 코드 합성(`kit/sfx/SOURCES.md`), 배경 음악은 코드 합성

이 저장소에는 비밀값·목소리 원본·사람 정보를 넣지 않습니다. 목소리 견본은 암호로 잠근 파일만 둡니다(비공개 저장소, 2026-12-26).
도구 위치는 환경변수나 저장소 밖 `local-paths.json` 으로 줍니다(`kit/paths.mjs`).

## 작업 규칙(2026-12-09 대표 지시)
- **로컬 GPU 빌드 금지, 클라우드만.** 목소리 합성·받아 적기·렌더·검사는 GitHub Actions 러너에서만 돌린다(`gh workflow run cruise-video`). 이 PC 에서는 코드와 data 만 고치고, 결과는 릴리스나 artifact 로 받아 확인한다. 컴퓨터가 꺼져 있어도 돌아가야 한다.
- 목소리는 대표 목소리 CosyVoice 를 2~3줄씩 묶어 한 번에 합성하고, 배속 없이 1.0 으로 쓴다(2026-12-09 비교 A안). 길이는 배속이 아니라 대본을 줄여(약 170~240자) 30~40초에 맞춘다. 말 속도 기준은 5.5~7.0자/초(gate 6).
