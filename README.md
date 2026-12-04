# 챗시의 펠소는 친구 · persona club.

`persona-shop-v3.html` 디자인을 바탕으로 만든 페르소나 공유 사이트입니다.

- 공개 페이지: https://vatip13-spec.github.io/chatssi-friend/
- 관리자: https://persona-admin.chatssi-friend.workers.dev/
- 비밀번호 전용 전체공개 테스트: https://persona-admin.chatssi-friend.workers.dev/preview (기존 관리자 비밀번호)
- 공개 파일: `docs/` (GitHub Pages 게시 원본: `main` 브랜치의 `/docs`)
- 관리자 화면: `admin/`
- 관리자 API: `worker/`

## 평소 사용법

1. 관리자에 로그인합니다.
2. 카테고리에서 세계관 및 그 아래 소분류를 추가합니다. 세계관 순서는 위로/아래로 변경할 수 있습니다.
3. 페르소나에서 새 페르소나를 등록합니다. 이름, 분류, 설명, 시트, 이미지, 선택적인 토큰 수와 로어북 키워드를 입력합니다.
4. ‘목록에 저장’을 누릅니다. 이 단계는 현재 관리자 화면의 편집 내용입니다.
5. 상단 ‘전체공개’를 누르면 검색·분류와 관계없이 등록된 모든 페르소나의 소개글·원문·번역본이 한 번에 공개됩니다. 소분류별 공개 버튼은 없습니다. 일반 편집 내용은 상단 ‘게시하기’를 누르면 데이터와 이미지가 GitHub에 하나의 커밋으로 저장됩니다. Pages 배포가 끝나면 공개 페이지에 반영됩니다.

게시 전 편집 내용은 브라우저 메모리에만 있습니다. 창을 닫기 전에 게시하거나 데이터 백업을 내려받으세요. 게시 후의 데이터 및 이미지는 GitHub에 저장됩니다.

## 최초 GitHub 연결

ChatGPT에서 연결한 GitHub 권한은 Cloudflare Worker로 이전되지 않습니다. 관리자 ‘연결 및 설정’에 안내된 링크에서 **fine-grained personal access token**을 생성합니다.

- Resource owner: `vatip13-spec`
- Repository access: **Only select repositories → chatssi-friend**
- Repository permissions: **Contents → Read and write**
- 계정 전체 권한이나 Actions/Workflows 쓰기 권한은 필요하지 않습니다.
- 토큰 만료일을 확인하세요. 만료 후 관리자에서 새 토큰으로 교체할 수 있습니다.

생성한 토큰을 관리자의 연결 입력칸에 붙여넣습니다. 토큰은 서버에서 해당 저장소 접근을 확인한 뒤 AES-GCM으로 암호화하여 관리자 전용 KV에 저장합니다. 암호화 키는 Worker Secret에서만 관리됩니다. 공개 데이터 및 이미지 저장에는 D1/R2를 사용하지 않습니다.

## 이미지

- JPG/PNG/WebP/AVIF, 원본 20MB 이하, 8천만 화소 이하
- 기본 긴 변 1,200px (관리자에서 800/1,200/1,600px 선택)
- 비율 유지, 작은 이미지는 확대하지 않음, 움직이는 파일은 정지 이미지로 변환
- 브라우저에서 WebP로 변환 후 최대 350KB로 축소
- 원본 파일은 서버나 GitHub에 올리지 않음
- 이미지 내용의 SHA-256을 파일 이름으로 사용
- 한 번에 새 이미지 최대 8개 게시
- 삭제한 이미지도 과거 Git 이력에는 남을 수 있음

## 공개 페이지

세계관/소분류 필터, 이름/키워드 검색, 정렬, 상세 시트 보기, 복사 및 장바구니 로어북 JSON 내보내기를 지원합니다. 로어북은 실리태번 `entries` 형식으로 생성하며 실제 실리태번 앱에서 가져오기 동작은 별도로 확인해야 합니다. 토큰 수는 관리자용 입력으로만 유지하며 공개 목록·상세·장바구니와 정렬 메뉴에는 표시하지 않습니다.

## 무료 운영

Cloudflare Workers Free와 표준 Workers KV 무료 제공량, 공개 저장소의 GitHub Pages를 사용합니다. 유료 R2·Images·사용자 도메인·AI API는 필요하지 않습니다. 무료 한도 내 운영을 전제로 하며 Workers 요금제를 유료로 전환하지 않습니다. GitHub Pages 게시 사이트 크기는 1GB 이하여야 합니다.

## 개발 및 배포

Node.js 22 이상. npm 외부 의존성은 없습니다.

```sh
npm test
npm run build:worker
```

빌드된 `.build/worker.mjs`를 Cloudflare Workers 모듈로 업로드합니다. 바인딩은 `worker/metadata.json`을 참고하세요. 기존 Worker를 갱신할 때 **ADMIN_PASSWORD, SESSION_SECRET, GITHUB_TOKEN(설정한 경우)** Secret 바인딩을 유지해야 합니다. `SESSION_SECRET`이 바뀌면 세션 및 저장한 GitHub 토큰을 다시 연결해야 합니다. Secret 값은 저장소에 넣지 않습니다.

관리자 비밀번호는 `ADMIN_PASSWORD` Worker Secret에서 변경합니다. `SESSION_SECRET`에는 별도의 임의 32바이트 이상의 비밀값을 사용합니다.

GitHub Pages는 저장소 Settings → Pages → Deploy from a branch → `main` / `/docs`로 설정합니다. 공개 페이지는 코드 변경이나 카탈로그 게시 커밋 후 자동 배포됩니다.

## 검증 범위

테스트는 인증·세션·CSRF·요청 크기 제한·데이터 검증·파일 검사·GitHub 원자적 게시·동시 수정 충돌을 확인합니다. 실제 외부 서비스 연결 상태는 구축 결과 안내를 참고하세요.

## 전체공개 전 테스트

관리자 상단의 전체공개 테스트에서 저장된 전체 내용을 확인합니다. 비밀번호로 인증한 요청만 비공개 원문·번역본·키워드를 받을 수 있습니다. 테스트 API는 공개 상태를 저장하거나 GitHub에 게시하지 않습니다. 원하는 페르소나를 장바구니에 담아 로어북 JSON을 내려받으세요. 테스트 로어북은 캐릭터 정의 전·초록불·대소문자 구분 아니오·Whole word 아니오·재귀 활성화 및 추가 재귀 금지로 생성합니다.
