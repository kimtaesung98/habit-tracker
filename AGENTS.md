# 습관 트래커 프로젝트 인수인계 (에이전트용)

> 작성일 2026-09-26 · 상태: **일시 정지** (1단계 "로그인 + 동기화" 코드 완료, 실제 Cloudflare 배포는 아직 안 함)
> 이 문서만 읽고 작업을 이어받을 수 있도록 요구사항·결정·구조·검증 방법·남은 일을 정리했어요.


## 🔄 최신 업데이트 (2026-10-05) — 아래 본문보다 우선

- **배포 플랫폼이 Pages가 아니라 Workers로 바뀜.** 실제 주소는 `https://habit-tracker.taesong-dev.workers.dev/`.
  - `habit-tracker.pages.dev`는 **다른 사람의 앱**이니 쓰지 말 것.
  - 점검 당시 이 주소에는 로그인 이전 정적 버전(sw `v8`)이 올라가 있었고 `/api`는 404였음.
- **프로젝트 구조를 Workers 방식으로 전환.**
  - `functions/`와 `lib/`를 없애고 `src/worker.js`(라우터) + `src/api/**` + `src/lib/auth.js`로 정리.
  - `wrangler.toml`:
    - `main = "src/worker.js"`
    - `[assets] directory = "./public"`, `binding = "ASSETS"`
    - `not_found_handling = "single-page-application"`, `run_worker_first = ["/api/*"]`
  - 배포는 `npm run deploy`(= `wrangler deploy`). `_routes.json`은 삭제함.
- **2단계 관리자 기능 구현 완료.**
  - API: `src/api/admin/{stats,users,user-by-id,log}.js`, 화면: `public/admin.html`(경로 `/admin`)
  - DB 변경: `users.disabled_at` 컬럼과 `admin_log` 테이블 추가. 기존 DB에는 `migrations/0002_admin.sql`을 실행해야 함(`npm run db:migrate:admin`).
  - 정지하면 세션을 삭제하고 로그인을 403으로 막음. `getUser`는 `disabled_at IS NULL`인 사용자만 인정함. 내 계정은 정지·삭제·권한 해제를 할 수 없음.
  - 관리자 화면에는 기록 **내용**을 보여주지 않고 개수·크기만 보여줌.
  - 앱 설정의 계정 카드에서 role이 admin이면 "관리자 화면 →" 링크가 보임.
- **서비스 워커 `v10`.** `/`·`/index.html`이 아닌 페이지로의 이동(`/admin` 등)은 네트워크 우선으로 바뀌어, 앱 화면 캐시를 대신 보여주지 않음.
- **검증:** `scratchpad/worker-harness.mjs <root> <port> [schema파일들]`로 진행(`worker.js`를 직접 import하고 ASSETS·D1을 흉내 냄).
  - API 회귀 테스트, 관리자 권한·정지·삭제·기록, 마이그레이션 적용, 브라우저 E2E(데스크톱·모바일·다크)를 모두 통과함.
  - **실제 Cloudflare에서는 미검증.**
- **사용자가 할 일:**
  1. 새 `wrangler.toml`에 기존 `database_id`를 붙여넣기
  2. `npm run db:migrate:admin`
  3. `npm run deploy`
  4. 본인 계정을 `role='admin'`으로 지정
- **다음 후보:** 3단계 광고(개인정보처리방침·약관 페이지 먼저), 품질 보강(비밀번호 변경·찾기, tombstone).

---

## 1. 한눈에 보기

- **무엇:** 오프라인에서 가볍게 동작하는 **습관 트래커 + 달력/일정 관리** 웹앱. PWA로 설치할 수 있음.
- **사용자:** 한국어 사용자(Asia/Seoul). 모든 UI와 문구는 한국어, 친근한 존댓말("~해요")을 씀.
- **운영자 환경:** 윈도우 노트북(배포 작업용), 사용 기기는 아이폰·맥북. 배포처는 **Cloudflare Pages** (사용자가 선택).
- **현재 단계:** 정적 PWA 완성 → Cloudflare Pages 배포 준비 완료 → **1단계: 이메일/비밀번호 로그인 + 기기 간 동기화 (Pages Functions + D1)** 코드와 로컬 검증까지 끝남.
- **다음 후보:** 2단계 관리자 화면, 3단계 광고(AdSense). 사용자가 아직 순서를 정하지 않음.

## 2. 산출물 위치 (`/mnt/user-data/outputs/`)

| 경로 | 설명 | 상태 |
|---|---|---|
| `habit-tracker-cloud/` (+ `.zip`) | **최신 기준 프로젝트.** 앱 + API + DB 스키마 + 배포 설정 | ✅ 기준 |
| `habit-tracker-deploy/` (+ `.zip`) | 로그인 이전 버전. 정적 파일만 있어 드래그 앤 드롭 업로드용 | 구버전 |
| `habit-tracker-pwa/` (+ `.zip`) | 노트북 자체 호스팅용 (`serve.py`, `start-server.bat`, `실행방법.txt`) | 구버전(앱은 로그인 이전) |
| `habit-tracker.html` | 단일 파일 버전 (최신 index.html 복사본, file://에서도 동작, 로그인만 비활성) | 최신 |

**앞으로는 `habit-tracker-cloud/`만 수정하세요.** 다른 폴더에 반영이 필요하면 `public/` 내용을 복사하면 돼요.

```
habit-tracker-cloud/
├─ public/                 정적 앱 (Pages 빌드 출력 디렉터리)
│  ├─ index.html           앱 전체 (HTML+CSS+JS 한 파일, 약 2,350줄)
│  ├─ sw.js                서비스 워커 (CACHE = 'habit-tracker-v9')
│  ├─ manifest.webmanifest 이름·아이콘·바로가기(?tab=habits|calendar|challenge)
│  ├─ icons/               192, 512, maskable-512, apple-touch-icon(180)
│  ├─ _headers             index/sw/manifest는 no-cache, icons는 7일 캐시
│  └─ _routes.json         Functions는 /api/*에서만 실행 (무료 요청 한도 절약)
├─ functions/api/          Pages Functions
│  ├─ _middleware.js       Origin 검사, DB 바인딩 확인, 오류를 JSON으로, 없는 /api 경로는 JSON 404
│  ├─ auth/signup.js · login.js · logout.js · me.js
│  ├─ data.js              GET/PUT 동기화 (낙관적 버전 관리)
│  └─ account.js           DELETE 계정 삭제 (비밀번호 재확인)
├─ lib/auth.js             PBKDF2 해시, 세션, 쿠키, 로그인 시도 제한, 입력 검증
├─ schema.sql              users / sessions / user_data / auth_failures
├─ wrangler.toml           name, pages_build_output_dir=./public, D1 바인딩 "DB" (database_id는 자리표시자)
├─ package.json            "type": "module", 스크립트 db:init, db:init:local, dev, deploy
└─ README.md               배포 절차, DB 관리 SQL, API 표, 보안 메모
```

## 3. 진행 이력 (요청 → 결정 → 결과)

1. **서비스 정하기:** 할 일, 가계부, 습관, 뽀모도로 후보 중 사용자가 **습관 트래커**, **MVP 범위**, **파일 내보내기/불러오기 저장**을 선택. 단일 HTML과 localStorage로 구현.
2. **달력·일정·공유 추가:** 사용자가 "해시값으로 공유"를 요청. 해시는 되돌릴 수 없어서 **압축 + base64url + FNV 체크섬 코드**로 구현하고 이유를 설명함. 링크는 `#s=코드`(URL 해시라 서버로 전송되지 않음).
3. **습관 그래프와 일정 구분:** dataviz 스킬 절차를 따름. 검증된 8색 팔레트를 쓰고 `validate_palette.js`로 확인(명암 WARN 발생). 그래서 **색 + 고유 기호(●■▲◆♥✚★▼) 이중 표시**로 색만으로 구분하지 않게 함.
4. **일정 달성/미달성/지난 일정 관리**와, 도중에 추가된 요청인 **공휴일·기념일**. 공휴일은 웹 검색으로 확인(2026년 노동절 5/1 공휴일 신설, 제헌절 7/17 부활).
5. **설정 탭:** 배경 색·이미지(자동 축소 후 저장), 카드 투명도, 달력 영역 흐림, 알림(시·분·초 전, 습관 리마인더, 소리).
6. **PWA + 대규모 확장:**
   - PWA: manifest, 서비스 워커, 아이콘
   - 공유 코드를 **일정 전용 + 범위 지정**(기간, 색상, 제목 숨기기)으로 변경
   - 도전 탭: 레벨·포인트, 등급 7단계, 도전 과제, 업적 15종, 테마 색 보상
   - 권한·접근 범위 동의 화면
7. **패널 흐림 미리보기 UI**와 프리셋 추가. "PWA는 하이브리드 앱인가? 왜 파일이 따로 있나?"에 답변(§7).
8. **노트북을 서버로:** `serve.py`와 Tailscale Serve를 안내. 이어서 공개 주소 방법 4가지(Funnel, Cloudflare Tunnel, 정적 호스팅, 포트포워딩)를 비교.
9. **Cloudflare Pages 선택:** 배포 패키지와 `_headers`를 만듦. Pages가 `/index.html`을 `/`로 308 리다이렉트해서 **서비스 워커가 오프라인에서 실패하던 문제를 수정**함(§6).
10. **로그인 + DB + 광고 요청**에 "작은 것부터"라는 지시. 1단계(계정 + 동기화)만 구현하고, 관리자 화면과 광고는 보류.
11. **현재:** 사용자가 진행을 정지하고 이 인수인계를 요청함.

## 4. 사용자 선호와 합의된 원칙

- **작게 시작해서 늘리기.** 단계마다 동작하는 결과물을 전달하고, 다음 선택지를 제안.
- **오프라인 우선.** 로그인하지 않아도 모든 기능이 동작해야 함. 서버는 선택 사항.
- **정직한 개인정보 문구.** 서버 저장이 생기면 동의·권한 문구를 반드시 함께 수정(1단계에서 수정함).
- **접근성.** 색만으로 정보를 전달하지 않음(기호·텍스트 병행). 라이트·다크 모드 모두 지원. 모바일(375px) 레이아웃을 확인.
- **답변 스타일.** 한국어로 간결하게. 파일 전달 후에는 요약만 하고 장황한 설명은 피함.

## 5. 앱 구조 (`public/index.html`)

### 5.1 탭
습관 · 달력·일정 · 도전 · 공유 · 설정. `tab` 변수와 `render()`가 전체를 다시 그림. `?tab=`으로 바로 열 수 있음.

### 5.2 JS 섹션 (파일 안의 `// ===== … =====` 주석 기준)
저장 → 날짜 → 공휴일·기념일 → 일정 공유 코드 → 렌더 → 습관 그래프 → 이벤트 → 설정 → 알림 동작 → 도전 → PWA·권한 → 계정·클라우드 동기화 → 초기화

### 5.3 localStorage 키

| 키 | 내용 | 서버 동기화 |
|---|---|---|
| `habit-tracker-v1` | `state` (아래 스키마) | ✅ |
| `habit-tracker-settings` | 배경, 패널 투명도·흐림, 강조색, 알림, 배지, 동의 기록 | ❌ 기기별 |
| `habit-tracker-bgimg` | 배경 이미지 dataURL (1920px JPEG 0.82로 축소) | ❌ |
| `habit-tracker-fired` | 이미 울린 알림 키 (3일 보관) | ❌ |
| `habit-tracker-game` | 이미 본 업적·레벨·등급 (새로 얻을 때 토스트용) | ❌ |
| `habit-tracker-sync` | `{user, version, dirty, lastSync, owner}` | — |

### 5.4 state 스키마 (`normalize()`가 보정)
```js
{
  version: 2,
  habits:     [{ id, name, created: 'YYYY-MM-DD', done: { 'YYYY-MM-DD': true } }],
  events:     [{ id, date, time: 'HH:MM' | '', title, c: 0..7 /* 색 */, done: bool }],
  annivs:     [{ id, md: 'MM-DD', title }],               // 매년 반복하는 내 기념일
  challenges: [{ id, habitId, target, start, end }],
}
```
- **변경 규칙:** 모든 변경은 `mutate(fn)`으로 함. 이 안에서 `save()`와 `render()`가 불리고, 로그인 상태면 `onLocalSaved()`가 동기화를 예약함.
- **읽기 전용 보기:** `viewing`(공유받은 데이터 보기)이 켜져 있으면 `mutate`가 막힘. `data()`는 `viewing || state`를 돌려줌.

### 5.5 기능 세부
- **습관:** 최근 7일 체크, 🔥 연속 일수, 등급 칩. 그래프는 일별 달성률 SVG 막대(7/30/90일, 호버 툴팁)와 습관별 달성률.
- **달력:** 월 단위 그리드. 칸마다 습관 달성률 막대, 일정 칩(색 + 기호, 달성은 취소선, 미달성은 `!`), 공휴일(빨강), 기념일(회색), 내 기념일(☆)을 표시. 모바일에서는 기호만 보여줌.
- **일정 상태:** `evStatus()` = `done` | `missed`(날짜가 지났고 미체크) | `planned`. 관리 영역에는 개수 타일, 달성률, 필터(예정/지난 일정/달성/미달성/전체)가 있음.
- **공휴일:** `HOLI_TABLE`에 2025–2027년의 음력 공휴일·대체공휴일·선거일을 표로 넣음. 양력 고정 공휴일은 `FIXED_HOLI`, 2026년부터 노동절·제헌절은 `FIXED_HOLI_2026`. **2028년 이후는 음력 공휴일이 없음.** 표를 추가해야 함.
- **공유 코드:** 형식은 `HE1<z|u><base64url>.<fnv36>`. payload는 `{v, r:[from,to], e:[[date,time,title,c,done]], a:[[md,title]]}`이고 deflate-raw로 압축. 이전 형식 `HT1`도 일정만 읽어들임. 받는 쪽은 달력에서 읽기 전용으로 보여주고, "내 일정에 추가"를 누르면 날짜+시간+제목이 같은 중복은 빼고 합침(달성 여부는 가져오지 않음).
- **도전:**
  - 포인트 = 체크×10 + 일정 달성×5 + 등급 보너스 + 업적 + 도전 성공(50 + 목표×5)
  - 레벨 n에서 n+1로 가려면 100×n 포인트가 필요
  - 포인트는 **저장하지 않고 매번 기록에서 다시 계산**함(체크를 취소하면 포인트도 빠짐)
  - 새 보상 토스트가 4개 이상이면 요약 1개로 묶음
- **알림:** `setInterval` 1초 틱으로 확인. 페이지가 열려 있을 때만 동작하고 푸시 서버는 없음. 서비스 워커가 있으면 `showNotification`을 쓰고, 없거나 권한이 없으면 화면 안 토스트와 WebAudio 비프로 대신함.
- **배경:** `--card-a`, `--card-blur`, `--cal-a`, `--cal-blur` CSS 변수. 프리셋은 선명하게/유리/흐린 유리/불투명. 미리보기는 `renderBgPreview()`.
- **권한:** 첫 실행 때 `<dialog>`로 범위 동의(필수 저장소 + 선택: 알림, 영구 저장, 앱 배지)를 받음. 설정의 권한 카드에서 상태 확인, 요청, 철회를 할 수 있음.

## 6. 서버 (1단계) 설계

- **스택:** Cloudflare Pages Functions(표준 Web API만 사용) + D1(SQLite).
- **인증:**
  - 이메일(소문자로 정규화)과 비밀번호 8~128자
  - PBKDF2-SHA256 10만 회. Workers의 상한이 10만 회라서 이 값을 씀
  - 세션: 무작위 32바이트 토큰을 쿠키 `sid`(HttpOnly, SameSite=Lax, https에서 Secure, Path=/api, 30일)에 담고, DB에는 토큰의 SHA-256만 저장
- **보호 장치:**
  - 쓰기 요청의 Origin이 다르면 403
  - 로그인은 이메일과 IP 기준으로 15분에 10회 실패하면 429
  - 가입은 IP 기준으로 제한
  - 없는 계정으로 로그인해도 해시 계산을 해서 응답 시간을 맞춤
- **동기화 API:**
  - `PUT /api/data {data, baseVersion}`: baseVersion이 0이면 INSERT, 아니면 `UPDATE … WHERE version=?`로 조건부 갱신
  - 갱신이 안 되면 409와 함께 서버 최신본을 돌려줌
  - 최대 90만 바이트까지 받음
- **클라이언트 동기화 (`계정 · 클라우드 동기화` 섹션):**
  - 저장 후 1.2초 뒤 PUT(디바운스)
  - 409를 받으면 `mergeState()`(id 기준 합집합, 습관의 done은 합침, 같은 id는 로컬 우선)로 합친 뒤 다시 PUT
  - 앱 시작, 화면 복귀, `online` 이벤트, 5분마다 pull. dirty 상태면 먼저 push
  - 로그인 직후 서버와 이 기기에 모두 데이터가 있으면 confirm으로 합칠지 서버 것으로 바꿀지 물음. 다른 계정의 기록이면 경고함
  - 로그아웃할 때 이 기기 데이터를 지울지 선택
- **서비스 워커:** `/api/`는 절대 캐시하지 않음. 화면 이동 요청은 항상 `./` 키로 캐시해서 Pages의 308 리다이렉트 문제를 피함.

## 7. 조사·검증된 사실 (재조사 불필요)

- **PWA 요구조건:** https 또는 localhost여야 함. manifest는 `<link>`로 연결하는 별도 파일, 서비스 워커도 같은 출처의 별도 JS 파일이어야 함(인라인 불가). 그래서 파일이 여러 개로 나뉨.
- **플랫폼:**
  - Android(Chrome, 삼성 인터넷)가 가장 잘 지원함
  - iOS는 Safari의 "홈 화면에 추가"로 설치하며 `beforeinstallprompt`가 없음
  - 데스크톱은 Chrome, Edge에서 설치 가능하고 macOS Safari는 "Dock에 추가"
- **PWA와 하이브리드 앱의 차이:** 하이브리드 앱은 네이티브 껍데기로 빌드해서 스토어로 배포함. PWA는 URL 자체가 배포 수단임. 스토어에 올리려면 TWA(Bubblewrap)나 Capacitor로 감싸면 됨.
- **데이터는 출처(origin)별로 분리됨.** 주소가 바뀌면 기록이 이어지지 않아서 JSON 백업으로 옮겨야 함. 그래서 고정 주소가 중요함.
- **Tailscale:**
  - `tailscale serve --bg 8000`은 tailnet 안에서만 https로 접속 가능
  - `tailscale funnel --bg 8000`은 같은 ts.net 주소를 공개로 바꿈. 443, 8443, 10000 포트만 가능하고 대역폭 제한이 있음
  - MagicDNS와 HTTPS 인증서 활성화가 필요
- **Cloudflare Pages:**
  - 대시보드 드래그 앤 드롭은 최대 1,000개 파일, 파일당 25MiB이고 **Functions를 올리지 못함**
  - wrangler는 `npx wrangler pages deploy <dir>`로 배포
  - `_headers`는 정적 파일에만 적용됨
  - `/index.html` 요청을 `/`로 308 리다이렉트함
  - `_routes.json`으로 Functions가 실행되는 경로를 제한할 수 있음
- **한국 공휴일 2026년:** 1/1, 2/16–18, 3/1 + 3/2(대체), 5/1 노동절, 5/5, 5/24 + 5/25(대체), 6/3 지방선거, 6/6, 7/17 제헌절, 8/15 + 8/17(대체), 9/24–26 추석, 10/3 + 10/5(대체), 10/9, 12/25
- **한국 공휴일 2027년:** 대체공휴일 2/9, 8/16, 10/4, 10/11, 12/27. 5/1과 7/17이 토요일인데, 이날 대체공휴일이 붙는지는 **확인 못 함**.

## 8. 검증 방법 (이 샌드박스에서)

- **npm 저장소는 막혀 있음(403).** wrangler를 설치할 수 없어서 대신 테스트용 하네스를 씀. `playwright`와 Node 22(`node:sqlite`)는 사용 가능.
- **하네스:** `scratchpad/pages-harness.mjs <프로젝트경로> <포트>`
  - Pages 라우팅(`functions/api/**.js`의 `onRequest<Method>`, `_middleware`), SPA 폴백, D1 흉내(prepare/bind/first/all/run/batch, meta.changes)를 구현
  - DB는 메모리에 있어서 재시작하면 초기화됨
  - 스크래치패드는 세션 전용이라 사라졌을 수 있음. 필요하면 위 설명대로 다시 만들면 됨
- **통과한 E2E 시나리오:**
  - 가입하면 로컬 기록이 서버로 올라감
  - 다른 기기에서 로그인하면 기록을 받아옴
  - 체크한 내용이 다른 기기에 반영됨
  - 동시에 추가하면 409 후 합쳐서 둘 다 남음
  - 오프라인에서 편집하면 "대기"로 표시되고 온라인이 되면 업로드됨
  - 로그아웃 후 로컬 삭제 선택이 동작함
  - file://에서는 로그인 불가 안내가 나옴
  - 로그인 실패가 누적되면 429
- **Playwright 팁:**
  - 첫 실행 때 동의 dialog가 뜨므로 `#consentForm button[value=min]`을 먼저 클릭해야 함
  - 스위치는 `#id + span`을 클릭
  - 헤드리스 Chromium은 Notification 권한이 항상 `denied`임
- **실제 Cloudflare 배포와 실제 D1 동작은 아직 검증 안 됨.** 사용자가 README 절차대로 배포해야 확인 가능.

## 9. 알려진 한계와 기술 부채

- **삭제 항목 부활:** 두 기기에서 동시에 오프라인 편집 후 합치면 삭제한 항목이 되살아날 수 있음. 해결하려면 tombstone(`deletedAt`)이나 항목별 `updatedAt`이 필요.
- **비밀번호 찾기·이메일 인증 없음.** 이메일 발송 서비스(예: Resend, MailChannels 계열)가 필요함.
- **가입 이메일 노출:** 이미 가입된 이메일이면 409를 돌려줘서 가입 여부를 알 수 있음.
- **알림:** 앱이 닫혀 있으면 울리지 않음. Web Push(VAPID)와 서버 스케줄러가 필요함.
- **공휴일:** 2028년 이후 음력 공휴일 표가 없음.
- **코드 구조:** `index.html` 한 파일에 약 2,350줄. 더 커지면 모듈 분리나 번들러 도입을 고려해야 함.
- **`wrangler.toml`의 `database_id`는 자리표시자.** `name`은 사용자의 실제 Pages 프로젝트 이름과 맞춰야 함.
- **앱을 수정할 때마다 `sw.js`의 `CACHE` 버전을 올려야 함.** 그래야 설치된 기기가 업데이트를 받음.

## 10. 다음 단계 제안 (사용자 선택 대기)

1. **배포 확인 지원:** 사용자가 README 절차(`d1 create` → `db:init` → `deploy`)를 실행하도록 돕고, 문제가 생기면 해결.
2. **2단계 · 관리자 화면:**
   - 관리자 권한 확인(`users.role='admin'`) 미들웨어
   - `/api/admin/users` 목록·검색·정지·삭제, 통계(가입 수, 활성 사용자)
   - 관리자 지정은 D1 콘솔에서 `UPDATE users SET role='admin' WHERE email=…`로 함
3. **3단계 · 광고:**
   - 먼저 개인정보처리방침·이용약관 페이지 작성(AdSense 심사 요건, 광고 쿠키 고지)
   - 광고 영역은 레이아웃이 밀리지 않게 자리를 고정
   - 동의 화면에 광고·분석 항목 추가
   - 오프라인과 PWA 환경에서 광고가 비어 있을 때의 처리
4. **품질:** 삭제 부활을 막는 tombstone, 비밀번호 변경·찾기, 2028년 이후 공휴일 표 추가.

## 11. 작업 규칙 (이어받는 에이전트용)

- **수정 위치:** `habit-tracker-cloud/`에서 수정하고, 필요하면 `habit-tracker.html`에 `public/index.html`을 복사하고 zip을 다시 만듦.
- **UI 변경 후 확인:** 라이트·다크 모드, 720px·375px 화면을 Playwright 스크린샷으로 확인.
- **사용자 입력 출력:** 반드시 `textContent`로 넣음(XSS 방지). 기존 코드는 모두 이 원칙을 따름.
- **새 localStorage 키:** `habit-tracker-` 접두어를 쓰고, 동기화할지 여부를 §5.3 표에 추가.
- **서버에 새 데이터를 보낼 때:** 동의 화면·권한 카드·푸터의 개인정보 문구를 함께 수정.
- **색:** 검증된 8색(§3-3)을 벗어나는 새 색을 추가하지 않음. 상태 색(초록/빨강)은 아이콘이나 텍스트와 함께 씀.
