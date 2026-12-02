# 습관 트래커 · 클라우드 버전 (1단계 로그인·동기화 + 2단계 관리자)

**Cloudflare Workers**(정적 앱 + API) + **D1**(SQLite DB)으로 동작해요.
로그인하지 않으면 예전처럼 이 기기에만 저장되고, 로그인하면 여러 기기에서 기록이 동기화돼요.

```
public/              앱 화면 (index.html, admin.html, sw.js, manifest, icons, _headers)
src/worker.js        Worker 진입점: /api/* 라우팅, 나머지는 정적 파일
src/api/             API — auth/* · data · account · admin/*
src/lib/auth.js      비밀번호 해시(PBKDF2), 세션, 관리자 확인, 로그인 시도 제한
schema.sql           DB 구조 (새로 만들 때)
migrations/          기존 DB 업그레이드 (0002_admin.sql = 관리자 기능)
wrangler.toml        배포 설정 (Worker 이름, 정적 파일 폴더, DB 연결)
```

## 처음 배포 (Windows PowerShell)

1. Node.js LTS 설치 → 폴더에서 `npm install` → `npx wrangler login`
2. `npx wrangler d1 create habit-tracker-db` → 출력된 `database_id` 를 `wrangler.toml` 에 붙여넣기
3. `npm run db:init` (테이블 생성)
4. `npm run deploy` → `https://habit-tracker.<계정>.workers.dev`

## 1단계 DB를 이미 만든 경우 (지금 상황)

```powershell
# 1) 새 폴더의 wrangler.toml 에 기존 database_id 붙여넣기 (이전 wrangler.toml 에서 복사)
# 2) DB 업그레이드 — 한 번만 실행 (두 번 실행하면 'duplicate column' 오류, 무시해도 됨)
npm run db:migrate:admin
# 3) 배포
npm run deploy
# 4) 내 계정을 관리자로 지정 (앱에서 회원가입을 먼저 한 뒤)
npx wrangler d1 execute habit-tracker-db --remote --command "UPDATE users SET role='admin' WHERE email='내이메일@example.com'"
```

관리자 화면: 앱 → 설정 → 계정의 **관리자 화면 →** 링크, 또는 `https://…workers.dev/admin`

## 배포 확인

```powershell
$B = "https://habit-tracker.<계정>.workers.dev"
curl.exe -s "$B/api/auth/me"     # {"user":null} → API·DB 정상
curl.exe -s "$B/api/nope"        # {"error":"not_found",...} → 라우팅 정상
curl.exe -s "$B/sw.js" | Select-String "CACHE ="   # habit-tracker-v10 → 최신 앱
```
`no_db` 오류 → `wrangler.toml` 의 `database_id` 확인.

앱을 고친 뒤에는 `public/sw.js` 맨 위 버전(`habit-tracker-v10`)을 올리고 `npm run deploy` 만 다시 실행하면 돼요.

## 내 PC에서 먼저 시험하기

```powershell
npm run db:init:local
npx wrangler d1 execute habit-tracker-db --local --command "UPDATE users SET role='admin' WHERE email='내이메일'"   # 가입 후
npm run dev            # http://localhost:8787
```

## 관리자 화면 (2단계)

- 현황: 전체 가입자, 오늘·7일 신규, 7·30일 내 로그인, 정지 계정, 동기화 사용자·용량, 관리자 수
- 최근 30일 일별 가입 그래프 (한국 시간 기준)
- 사용자 목록: 이메일 검색, 상태(정상/정지/관리자) 필터, 가입·로그인순 정렬, 20명씩
- 작업: 정지(즉시 로그아웃·로그인 차단) / 정지 해제 / 관리자 지정·해제 / 삭제 — 내 계정에는 불가
- 관리 작업 기록: 누가 언제 누구에게 무엇을 했는지 최근 50건
- 개인정보 보호: 사용자의 습관·일정 **내용**은 보여주지 않고 개수·크기만 표시

## 사용자 DB 관리 (명령어)

```powershell
npx wrangler d1 execute habit-tracker-db --remote --command "SELECT COUNT(*) AS users FROM users"
npx wrangler d1 execute habit-tracker-db --remote --command "SELECT email, role, datetime(created_at/1000,'unixepoch','+9 hours') AS joined FROM users ORDER BY created_at DESC LIMIT 20"
npx wrangler d1 execute habit-tracker-db --remote --command "DELETE FROM sessions WHERE expires_at < strftime('%s','now')*1000"
npx wrangler d1 export habit-tracker-db --remote --output=backup.sql
```

## API

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /api/auth/signup | `{email, password}` 가입 + 로그인 (비밀번호 8~128자) |
| POST | /api/auth/login | 로그인 — 15분에 10회 실패 시 429, 정지 계정은 403 |
| POST | /api/auth/logout | 로그아웃 |
| GET | /api/auth/me | 로그인 상태 `{user: {id, email, role}}` |
| GET / PUT | /api/data | 동기화 기록 읽기 / `{data, baseVersion}` 저장 (버전 다르면 409) |
| DELETE | /api/account | `{password}` 계정·기록 영구 삭제 |
| GET | /api/admin/stats | 관리자: 통계 |
| GET | /api/admin/users | 관리자: `?q=&status=&sort=&page=` 사용자 목록 |
| PATCH | /api/admin/users/:id | 관리자: `{action: suspend｜unsuspend｜make_admin｜remove_admin}` |
| DELETE | /api/admin/users/:id | 관리자: 사용자 삭제 |
| GET | /api/admin/log | 관리자: 작업 기록 50건 |

## 보안 메모

- 비밀번호는 PBKDF2-SHA256(10만 회) 해시만 저장
- 세션 쿠키 HttpOnly · Secure · SameSite=Lax, DB에는 토큰의 SHA-256만, 30일 만료
- 다른 사이트에서 보낸 쓰기 요청(Origin 불일치) 거부, 관리자 API는 role='admin' 만
- 정지하면 해당 사용자의 세션을 즉시 삭제
- 동기화 대상: 습관·일정·기념일·도전 (설정·배경 이미지는 기기별)

## 아직 없는 것

- 비밀번호 찾기(이메일 발송), 이메일 인증
- 광고, 개인정보처리방침·이용약관 페이지 (3단계)
- 두 기기에서 동시에 오프라인 수정 후 합치면 지운 항목이 되살아날 수 있음
