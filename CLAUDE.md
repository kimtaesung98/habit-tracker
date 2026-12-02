# 습관 트래커 — Claude Code 작업 안내

@AGENTS.md

## 이 PC에서 작업할 때 (AGENTS.md보다 우선)

- 여기는 사용자의 PC(맥북 또는 윈도우 노트북)다. AGENTS.md에 나오는 `/mnt/user-data/...`, `scratchpad/...` 경로와
  "npm이 막혀 있다"는 내용은 이전 클라우드 작업 환경 얘기라 여기엔 해당 없음. 이 PC에서는 npm·wrangler를 정상적으로 쓸 수 있음.
- Cloudflare 리소스(Worker, D1)는 계정에 있으므로 어느 PC에서 배포해도 같은 서비스가 갱신된다. 마지막 배포가 최종본.
- 실제 서비스 주소: https://habit-tracker.taesong-dev.workers.dev/ (Cloudflare **Workers**, Pages 아님)
- 사용자는 한국어 사용자. 설명은 한국어로, 쉽게, 단계별로.
- 운영(원격) 작업 — `wrangler deploy`, `wrangler d1 ... --remote` — 은 실행 전에 무엇을 하는지 한 줄로 알리고 진행.
  `DELETE`·`DROP` 같은 데이터 삭제 SQL은 사용자 확인 없이 실행하지 말 것.

## 지금 할 일: 로그인·동기화(1단계) + 관리자(2단계) 배포

1. `npm install` (wrangler 설치)
2. `npx wrangler whoami` → 로그인 안 되어 있으면 `npx wrangler login` (브라우저 승인은 사용자가 함)
3. `wrangler.toml`의 `database_id` 채우기
   - `npx wrangler d1 list`에서 `habit-tracker-db`의 ID를 찾아 넣는다
   - 없으면 `npx wrangler d1 create habit-tracker-db` 후 `npm run db:init` (이때는 4번 생략)
4. 기존 DB 업그레이드: `npm run db:migrate:admin` (한 번만. "duplicate column" 오류면 이미 적용된 것이므로 통과)
5. 배포: `npm run deploy`
6. 확인:
   - `curl -s https://habit-tracker.taesong-dev.workers.dev/api/auth/me` → `{"user":null}` (윈도우는 `curl.exe`)
   - `curl -s https://habit-tracker.taesong-dev.workers.dev/sw.js` 에 `habit-tracker-v10`
7. 사용자가 앱(설정 → 계정)에서 회원가입하면, 그 이메일로 관리자 지정:
   `npx wrangler d1 execute habit-tracker-db --remote --command "UPDATE users SET role='admin' WHERE email='<이메일>'"`
8. `/admin` 접속 확인 후 결과를 사용자에게 보고

문제가 생기면 README.md의 "배포 확인"과 오류 메시지(`no_db` = database_id 문제)를 참고.
