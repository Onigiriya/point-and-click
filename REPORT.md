# 웹 콘텐츠 구현 보고서 — 포인트 앤 클릭

## 1. 과제에서 한 일

요구한 내용은 다음과 같다.

- [pfeilbr/aim-trainer](https://github.com/pfeilbr/aim-trainer)를 가져와 웹 컨텐츠로 탑재한다.
- HTML, CSS, JavaScript로 화면을 구성한다.
- 서버는 Node.js와 Express를 쓴다.
- 서버는 Render에 배포한다.
- 배포 직후부터 `test` / `admin` 계정과 기본 컨텐츠가 들어 있어야 한다.
- AI를 쓴 부분과 직접 한 부분을 구분하고, AI에게 넣은 입력을 적는다.

원본 저장소는 Vite와 Three.js로 만든 브라우저 전용 조준 훈련기다. 계정과 서버가 없었다. 이 프로젝트는 그 훈련 화면을 유지하고, Express가 정적 파일과 로그인·게시판·점수 API를 제공하도록 바꿨다.

## 2. AI에게 입력한 내용

이 저장소를 만들 때 AI(Cursor의 Grok)에 넣은 요청은 아래 문장이다.

> https://github.com/pfeilbr/aim-trainer
> 프로젝트 주제 : 웹 컨텐츠 구현
>
> - 간단한 웬 서버에 컨텐츠를 탑재
> - 웹 서버는 클라우드에 배포
> - HTML/CSS/JavaScript로 구현
> - 서버는 Node.js와 Express 모듈 사용
> - 초기 서버 배포시 미리 기본 데이터 가지도록 구현
>
> ---------> test/admin 아이디와 패스워드, 기본 컨텐츠 미리 구현
>
> - AI 활용 가능
>   - AI를 통해 구현한 부분과 본인이 수행한 내용을 정확히 기술
>   - AI에게 입력한 내용을 정리
> - 구현 과정 정리
> - 구현 내용 정리
> - 동작 내용 정리
> - 서비스 기능/모듈 설명
> - 화면 캡쳐 설명
> - 데이터 처리/저장 설명
>
> do it on github copying that github link and server is render

추가 지시 없이, 위 문장만으로 원본을 복제하고 Express·시드 데이터·Render 설정·이 보고서를 작성했다.

## 3. AI가 구현한 부분과 직접 수행한 부분

### AI가 구현한 부분

- 원본 저장소 복제
- `server.js` (Express 라우트, 세션 쿠키, 시드 복사)
- 회원가입 API와 로그인 화면의 회원가입 전환 기능
- `data/seed.json` (계정 2개, 공지 3개, 점수 4개)
- 로그인 화면, Board 화면, 점수 전송 (`index.html`, `src/session.js`, `src/storage.js`, `src/style.css`, `src/main.js`)
- `render.yaml`, `package.json`의 `express` 의존성과 `npm start`
- 이 보고서와 README

### 원본 저장소에서 그대로 온 부분

- 3D 훈련장, 시나리오, 감도, 크로스헤어, 테마, 차트 (`src/engine.js`, `src/scenarios.js`, `src/main.js`의 훈련 로직 등)
- 작성자는 [pfeilbr/aim-trainer](https://github.com/pfeilbr/aim-trainer)

### 제출자가 직접 채워야 하는 부분

AI가 코드를 작성했다. 제출자 본인이 직접 수정·실행·배포·캡처한 내용이 있으면 아래 표에 적어 둔다. 비워 둔 칸은 하지 않은 것이다.

| 항목 | 본인이 한 일 |
| --- | --- |
| 주제와 원본 저장소 선택, 위 프롬프트 작성 | 제출자가 요청으로 전달함 |
| 로컬에서 `npm install`, `npm run build`, `npm start` 재실행 | |
| GitHub 저장소 생성과 push | |
| Render에서 Blueprint 연결 | |
| 보고서 문장 수정, 학번·이름 기입 | |

## 4. 구현 과정

1. `https://github.com/pfeilbr/aim-trainer`를 복제했다.
2. 원본은 빌드 결과만 정적 파일로 두고, GitHub Pages 워크플로는 제거했다. 배포 주체를 Render의 Node 서버로 맞추기 위해서다.
3. `express`를 추가하고 `server.js`가 `npm run build` 결과(`dist`)를 제공하게 했다.
4. `data/seed.json`에 계정·공지·점수를 넣고, 서버가 처음 기동할 때 `data/store.json`이 없으면 시드를 복사하게 했다.
5. 훈련 화면 앞에 로그인·회원가입 화면을 두고, 로그인 후에만 시나리오가 시작되게 했다.
6. 한 판이 끝나면 기존처럼 브라우저에도 남기고, `POST /api/scores`로 서버 파일에 다시 기록하게 했다.
7. Board 메뉴에서 공지와 리더보드를 읽고, 관리자만 글을 추가·삭제하게 했다.
8. `render.yaml`에 빌드 명령과 시작 명령을 적었다.

## 5. 구현 내용

| 경로 | 역할 |
| --- | --- |
| `server.js` | Express 앱. 정적 파일, 로그인, 컨텐츠, 점수 |
| `data/seed.json` | 배포 시 포함되는 초기 데이터 |
| `data/store.json` | 실행 중에 갱신되는 저장 파일. Git에는 올리지 않음 |
| `src/session.js` | 로그인, 내 점수 불러오기, Board 그리기 |
| `src/storage.js` | 브라우저 저장 + 서버로 점수 전송 |
| `index.html`, `src/style.css`, `src/main.js` | 로그인·Board를 기존 화면에 연결 |
| `render.yaml` | Render Web Service 정의 |

훈련 규칙(시나리오 15개, 감도, 크로스헤어, 테마)은 원본 모듈이 담당한다.

## 6. 동작 내용

1. 브라우저가 `/`를 요청하면 Express가 `dist/index.html`을 보낸다.
2. 페이지의 JavaScript가 `GET /api/me`를 호출한다. 세션 쿠키가 없으면 로그인·회원가입 화면이 남고, 훈련 루프는 시작하지 않는다.
3. `test` / `admin` 또는 `admin` / `admin`으로 `POST /api/login`을 보내면 서버가 `HttpOnly` 세션 쿠키를 내려 준다.
4. 로그인 직후 `GET /api/scores?mine=1`로 그 계정의 점수를 받아 통계 화면에 쓴다. `test`로 들어가면 Gridshot, Flickshot 기본 기록이 보인다.
5. Train에서 시나리오를 고르고 마우스를 잠근 뒤 표적을 맞춘다. 시간이 끝나면 `addRun`이 로컬 기록과 `POST /api/scores`를 함께 수행한다.
6. Board는 `GET /api/contents`와 `GET /api/scores`로 공지와 상위 점수를 그린다.
7. `admin`만 글 등록(`POST /api/contents`)과 삭제(`DELETE /api/contents/:id`)가 된다. `test`가 같은 요청을 보내면 403이다.
8. 로그아웃은 세션을 지우고 페이지를 다시 연다.

## 7. 서비스 기능과 모듈

### 화면 (HTML / CSS / JavaScript)

- **로그인**: 아이디·비밀번호 폼. 실패 시 서버 메시지를 표시한다.
- **회원가입**: 아이디와 비밀번호로 계정을 만들고 즉시 로그인한다. 회원가입 계정은 일반 사용자 권한이다.
- **Train**: 원본의 시나리오 목록, 플레이리스트, 벤치마크.
- **Stats**: 로그인한 계정의 서버 점수로 이력과 최고 기록을 보여 준다.
- **Board**: 공지 목록, 관리자용 작성 폼, 서버 리더보드.
- **Settings**: 감도, FOV, 크로스헤어, 테마. 이 값은 브라우저 `localStorage`에만 둔다.
- **훈련 중 HUD**: Three.js 캔버스, 크로스헤어, 일시정지, 결과 화면.

### 서버 모듈 (`server.js`)

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/health` | 서버 상태 |
| POST | `/api/login` | 아이디·비밀번호 확인 후 세션 쿠키 |
| POST | `/api/register` | 새 일반 사용자 계정 생성 후 세션 쿠키 |
| POST | `/api/logout` | 세션 삭제 |
| GET | `/api/me` | 현재 로그인 사용자 |
| GET | `/api/contents` | 공지 목록 |
| POST | `/api/contents` | 공지 등록 (admin) |
| DELETE | `/api/contents/:id` | 공지 삭제 (admin) |
| GET | `/api/scores` | 전체 점수. `?mine=1`이면 내 점수 |
| POST | `/api/scores` | 방금 끝난 판의 점수 저장 |
| GET | `/*` | `dist`의 정적 파일, 없으면 `index.html` |

세션은 프로세스 메모리의 토큰 맵이다. 비밀번호 대조는 `data/store.json`의 `users`와 한다.

### 클라이언트 모듈

| 파일 | 설명 |
| --- | --- |
| `src/main.js` | 메뉴, 게임 루프, 결과 화면. 시작 전에 `ensureSession()`을 기다린다 |
| `src/session.js` | 로그인과 Board |
| `src/storage.js` | 설정·기록의 브라우저 저장, 점수 POST |
| `src/engine.js` | Three.js 카메라, 포인터 락, 레이캐스트 |
| `src/scenarios.js` | 시나리오 정의 |
| `src/audio.js`, `src/crosshair.js`, `src/themes.js`, `src/charts.js`, `src/calibrate.js` | 소리, 조준선, 테마, 차트, 감도 보정 |

## 8. 화면 캡처 설명

캡처는 로컬 서버(http://localhost:3000)에서 찍었다. 파일은 `docs/screens/`에 있다.

### 8.1 로그인 (`docs/screens/01-login.png`)

어두운 배경 가운데 카드가 있다. 제목은 포인트 앤 클릭, 아이디와 비밀번호 칸, 로그인 버튼, 그리고 기본 계정 `test / admin`, `admin / admin` 안내가 있다. 로그인 전에는 훈련 화면이 시작하지 않는다.

### 8.2 훈련 목록 (`docs/screens/02-train.png`)

`test`로 로그인한 뒤의 Train 화면이다. 왼쪽에는 계정 `Test · test · 사용자`, 로그아웃, Train / Stats / Board / Settings 메뉴가 있다. 오른쪽에는 시나리오 카드가 나열된다.

### 8.3 게시판 (`docs/screens/03-board-user.png`)

`test` 계정의 Board다. 시드 공지 3개(이용 안내, Daily Warmup, 기본 계정)와 서버에 있던 점수 리더보드가 보인다. 사용자 계정에는 글 등록 폼이 없다.

### 8.4 관리자 게시판 (`docs/screens/04-board-admin.png`)

`admin`으로 다시 로그인하면 공지 아래에 제목·내용 입력과 등록 버튼이 생기고, 각 글에 삭제 버튼이 있다.

### 8.5 통계 (`docs/screens/05-stats.png`)

`test`의 Stats다. 시드 데이터인 Gridshot 42800, Flickshot 6120이 최근 기록과 요약에 반영된다. 이 숫자는 서버 파일에서 읽어 온 것이다.

## 9. 데이터 처리와 저장

데이터는 두 층이다.

### 서버 파일

- 초기값: `data/seed.json` (저장소에 포함)
- 실행 중 파일: `data/store.json` (첫 기동 시 시드를 복사한 뒤, 글과 점수가 여기 추가됨)

`store.json` 구조:

```json
{
  "users": [{ "id": "test", "password": "admin", "role": "user", "displayName": "Test" }],
  "contents": [{ "id": "c1", "title": "", "body": "", "author": "admin", "createdAt": "" }],
  "scores": [{ "id": "s1", "userId": "test", "scenarioId": "gridshot", "scenarioName": "Gridshot", "score": 42800 }]
}
```

읽기와 쓰기는 `fs.readFileSync` / `fs.writeFileSync`이다. 별도 DB는 쓰지 않는다. Render의 디스크는 재배포나 인스턴스 교체 때 초기화될 수 있다. 그때는 다시 `seed.json`으로 시작하므로, 배포 직후의 기본 계정과 기본 컨텐츠는 유지된다. 이용 중에 추가한 글과 점수는 그 인스턴스가 살아있는 동안 `store.json`에 남는다.

비밀번호는 과제에서 지정한 기본 계정을 파일에서 바로 확인할 수 있게 평문으로 두었다. 공개 서비스라면 해시로 바꾸는 것이 맞다.

세션 토큰은 서버 메모리에만 있다. 서버를 재시작하면 다시 로그인해야 한다. 쿠키는 `HttpOnly`, `SameSite=Lax`이다. `NODE_ENV=production`이면 `Secure`를 붙인다.

### 브라우저

- 감도, 테마, 크로스헤어: `localStorage` 키 `aimforge.settings.v1`
- 로그인 직후 내 점수 사본: `aimforge.runs.v1`
- 직접 만든 시나리오: `aimforge.custom.v1`

통계 화면은 이 브라우저 사본을 읽는다. 사본은 로그인할 때마다 서버의 내 점수로 다시 채운다. 한 판이 끝나면 브라우저와 서버에 둘 다 기록한다.

## 10. GitHub와 Render

- GitHub에는 이 프로젝트 전체를 올린다. 원본 원격(`pfeilbr/aim-trainer`)으로 push하지 않는다.
- Render는 `render.yaml`의 Web Service를 사용한다.
  - Build: `npm install && npm run build`
  - Start: `npm start` (`node server.js`)
  - Node: 20

배포 주소는 Render가 부여한다. 예: `https://aim-trainer-xxxx.onrender.com`
