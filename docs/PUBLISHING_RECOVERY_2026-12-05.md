# 발행 복구 — 2026-12-05 KST

## 저장소와 배포 역할
사용자 확인 요청에 따라 두 저장소를 GitHub API로 조회했다. 기본 London Project 저장소는 이 저장소 `huh0303-cmyk/london-web-publisher`이며 AGENTS.md의 2026-12-03 결정을 유지한다. 다만 control.korea365.org의 실제 GitHub Pages 원본은 `huh0303-cmyk/-WP-QWEN-autobot`, main:/docs이다. WordPress/Blogger/YouTube/Meta 정기 Actions 및 기존 Secrets도 그 운영 저장소에 있다. 프로젝트 명칭을 바꾼 것과 실행 코드/인증 이전을 혼동하지 않는다.

## 웹 발행기 수정
- Blogger 예약이 미래 published 필드와 isDraft=false만 보내 즉시 LIVE가 될 수 있던 오류를 수정했다. 초안 생성 후 공식 posts.publish의 publishDate를 호출한다.
- 잘못된 예약일은 등록 전에 차단한다. 생성 후 게시 ID·정확한 blog ID·DRAFT/LIVE/SCHEDULED 상태를 API 재조회로 검증한다.
- WordPress도 생성 후 같은 게시 ID를 context=edit로 재조회하고 요청한 status와 비교한다.
- 생성 이후 검증 실패 시 기존 게시 ID와 편집 URL을 유지해 재등록 전 해당 글을 확인하게 한다. 앱은 실패 기록에 편집 링크를 보존한다.
- npm test의 허위 성공 placeholder를 실제 Node 회귀 테스트로 교체했다. 6/6 통과, app.js 구문 및 git diff --check 통과.
- 초기 테스트에서 WordPress 재조회 코드의 CRLF 적용 누락이 검출되어 수정 후 6개 전부 다시 통과했다. 실패를 숨기지 않는다.

공식 Blogger API 근거: https://developers.google.com/blogger/docs/3.0/reference/posts/publish

## 운영 저장소의 동시 복구
- 상세 실행 기록과 원인별 상태는 -WP-QWEN-autobot의 docs/PUBLISHING_RECOVERY_2026-12-05.md 및 activity ledger에 저장한다.
- 기존 발행기 실행 47466774466의 Blogger 두 자식 실행이 새 글을 공개했다. 이는 이 웹 UI에서 새 글을 직접 등록했다는 증거가 아니다.
- Instagram 6개는 현재 API 인증 거부/키 누락 상태. Threads 일부와 Facebook, YouTube NASA/쇼핑은 개별 인증 복구가 남아 있다. 코드 배포를 전체 계정 인증 완료로 보고하지 않는다.
- 유료 생성 모델 호출, 신규 계정 생성, 계정 ID/팔로워 변경은 수행하지 않았다.

## 다음 검증
GitHub Pages 배포 후 공개 lib/blogger.js와 lib/wp.js에서 수정 코드를 다시 읽는다. 브라우저별 OAuth와 WordPress CORS/응용 비밀번호 및 개별 계정 발행 검증은 실제 연결에 따라 별도 수행한다. 테스트는 API 응답 모형을 사용하며 실제 공개 발행 증거와 구분한다.
