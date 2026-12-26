# 예약함 (2026-12-16 대표 결정)

클로드 세션이 직접 기획·대본·장면을 쓰고, 클라우드에서 렌더한 화면까지 확인한 편을 여기에 넣는다.
게시 칸이 오면 `cloud/write.mjs` 가 예약함을 먼저 본다. 그날 예약이 없을 때만 자동 제작이 대신 돈다.

## 파일

`reserve/<YYYY-MM-DD>.json` 하나 = 그날 저녁 칸(19:50 게시) 한 편.

날짜 없는 완성 편 보관함(2026-12-22 대표 "완성 편 먼저"): `reserve/ready/<번호>-<slug>.json`(예 `010-busan-bellissima.json`)에 위와 같은 모양({ready, data_file, video, cover…})으로 넣고 커밋하면, 그날 날짜 예약이 없을 때 번호 순으로 아직 안 올린 편부터 쓴다. 출발일이 지났거나 요금이 현재 자료와 다르면 건너뛰고 알림(`cloud/reserve.mjs`). 영상·게시글에 적힌 출발일이 정보 파일 칸에 없으면 `"use_until": "YYYY-MM-DD"`(마지막으로 쓸 수 있는 날)를 넣는다. 19:40 전에 넣으면 그날 아직 안 올린 자동 편과 바꾼다.

```json
{
  "ready": true,
  "data_file": "data/hand-busan-msc-bellissima-2027-01-26.json",
  "by": "제작 세션",
  "note": "부산 출발 벨리시마, 손으로 쓴 편",
  "checked": { "run_id": "<클라우드 렌더 실행 번호>", "frames": "확인한 프레임 설명" }
}
```

- `ready` 가 `true` 일 때만 쓴다. 화면 확인 전이면 `false` 로 둔다.
- `data_file` 은 저장소 `data/` 안 정보 파일. **`slug` 칸이 꼭 있어야 한다**(사이트 `/v/<slug>` 정리 페이지와 댓글 '크루즈' DM 버튼 링크가 이 값을 쓴다).
- 정보 파일은 자동 편과 같은 모양이다(사실·출처 `facts`/`sources`, `posts` 캡션, `video.scenes`). 장면은 세션이 직접 쓴다.

## 흐름 (자동 편과 같은 길)

1. 쓰기 칸: `write.mjs` 가 예약을 brief·말투·캡션(`buildCaption`, 게시 때와 같은 함수)으로 다시 검사 → 통과하면 그 파일을 `CRUISE_WRITTEN` 으로 넘기고 `ledger/written.json` 에 `reserved: true` 로 적는다.
2. 워크플로가 정보 파일을 보관함 `data/` 에 복사하고 오늘 저녁 칸에 `planned` 로 넣는다.
3. 만들기(`kit/make.mjs`, 목소리·받아 적기 대조·최소 검사) → 릴리스 → 19:50 게시 → `ledger/posts.json`, DM 정리본(`packs/`).
4. 예약이 검사에 걸리거나, 이미 게시했거나, 오늘 보관함에 이미 있으면 로그만 남기고 평소처럼 자동으로 쓴다(그날이 비지 않게).

## 넣기 전에

- 클라우드 수동 실행(`cruise-video`, step=make, data_file=…)으로 한 번 렌더해 프레임을 직접 본다. 수동 실행은 보관함을 건드리지 않는다.
- 같은 날 파일이 두 개일 수 없다. 날짜를 바꾸려면 파일 이름을 바꾼다.
- 게시는 예약 날짜의 저녁 칸에서 자동으로 된다. 올리지 않을 편(예시·시험)은 예약함에 넣지 않는다.

## 미리 렌더한 영상(2026-12-16 대장·대표 "예약함 넣고 시스템 전부 가동")

이 PC 에서 HyperFrames 로 렌더하고 video-gate 를 통과한 mp4 를 그대로 올리려면 `video` 칸을 더한다.

```json
{
  "ready": true,
  "data_file": "data/hand-busan-msc-bellissima-2027-01-30.json",
  "by": "대장",
  "video": {
    "url": "https://github.com/otongtae-art/cruise-allimi-video/releases/download/prerendered/<slug>-<판>.mp4",
    "sha256": "<mp4 의 sha256>",
    "gate": "video-gate PASS <검사 시각> FAIL 0 WARN 0"
  }
}
```

- 올리는 곳: 이 저장소 릴리스 `prerendered`(미리 보기 표시) 자산. `gh release upload prerendered <파일>` — 자산 이름은 `<slug>-<판>.mp4`(예 `busan-msc-bellissima-2027-01-30-ab.mp4`). 저장소에 mp4 를 커밋하지 않는다.
- 만들기 단계(`cloud/run.mjs`)가 `data_file` 이 같은 예약에서 `video` 를 찾으면 렌더를 건너뛴다: brief·말투 → `make --no-render`(표지·카드·manifest 만) → mp4 받기·sha256 대조 → `gate` 에 PASS 확인 → 최종 검사의 파일·문구 부분(세로 1080x1920·소리·검은 화면·첫 0.6초 움직임·첫 1초 소리·LUFS -16~-9·금지 문구). 하나라도 걸리면 보류.
- 그 뒤(릴리스 → 게시 → ledger → 댓글 '크루즈' DM·`/v/<slug>`)는 자동 편과 같다. 캡션은 정보 파일의 `posts` 로 만든다.
- `video` 를 찾을 때는 `ready` 를 보지 않는다(수동 시험 실행용). 게시 여부는 여전히 `ready` 와 날짜가 정한다.
- 인스타 게시 때 릴스 음원을 붙인다(`cloud/run.mjs` publish, CRUISE_IG_MUSIC). 영상에 이미 음악이 있으면 겹칠 수 있다 — 인스타 세션과 맞출 것.

### 표지(2026-12-17 대표 "썸네일들도 다 중요한거 알지? 후킹 개쩌는 섬네일로")

대장이 만들고 표지 검사(video-gate thumb.py)를 통과한 표지를 쓰려면 `cover` 칸을 더한다. 같은 `prerendered` 릴리스에 `<slug>-reels-cover.jpg`(1080x1920), `<slug>-thumb.jpg`(1280x720)로 올린다.

```json
"cover": {
  "reels": { "url": "https://github.com/otongtae-art/cruise-allimi-video/releases/download/prerendered/<slug>-reels-cover.jpg", "sha256": "…" },
  "thumb": { "url": "https://github.com/otongtae-art/cruise-allimi-video/releases/download/prerendered/<slug>-thumb.jpg", "sha256": "…" }
}
```

- 받아서 sha256·크기를 확인하고 `covers/reels-cover.jpg`(인스타 cover_url)·`covers/thumb.jpg`(유튜브 썸네일)로 릴리스에 올린다. 하나라도 틀리면 보류.
- `cover` 가 없으면 자동 v5 표지(`kit/cover.mjs`)를 쓰고, 그 표지 검사(`out/vgate-covers.json`)가 PASS 여야 한다.

### 다시 올리기(repost, 2026-12-19)

예전에 자동판으로 이미 게시한 정보 파일을 새 미리 렌더 영상으로 한 번 더 올리려면 예약 json 에 `"repost": true` 를 넣는다(video 칸 필수). 미리 렌더 판끼리는 두 번 올리지 않는다.

## 유튜브·스레드로도 나갈 때(2026-12-26, 스위치가 켜졌을 때만)

예약한 편은 인스타에 올라간 뒤 그 정보 파일 그대로 유튜브 쇼츠(`cloud/youtube.mjs`)와 스레드(`cloud/threads.mjs`)에도 쓰인다. 따로 넣을 것은 없고, 아래만 지킨다.

- `posts.youtube_title` 100자, `posts.youtube_description` 에 `<` `>` 를 쓰지 않는다. 편 주소와 영상 출처(CC BY)는 올릴 때 저절로 붙는다.
- `video.credits` 의 저작자(`author`)와 원본 주소(`url`)가 비어 있으면 유튜브에 올리지 않는다.
- 실제 사진·영상처럼 보이는 AI 장면이 한 컷이라도 있으면 `"video": { "synthetic": true }` 를 적는다(유튜브가 알리라고 하는 칸. 3D 만화·단면도·본인 목소리 합성은 해당 없음).
- 스레드 글은 게시글(`instagram_caption`)에서 "팔로우하고 댓글에 '크루즈'"만 빼고 질문을 남겨 쓴다. 다르게 쓰고 싶으면 `posts.threads_text`(500자)를 넣는다.
- 켜는 법: `cloud/youtube.on` = `{"since":"YYYY-MM-DD","channel":"UC…","privacy":"public","per_day":1}`(channel 은 우리 채널 번호. 없거나 다른 채널에 연결돼 있으면 올리지 않고 알린다), `cloud/threads.on` = `{}`. 지우면 꺼진다.
