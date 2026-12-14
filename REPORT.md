# 웹 컨텐츠 구현 보고서 — 포인트 앤 클릭

## 1. 프로젝트 개요

나는 브라우저에서 하는 FPS 조준 훈련 웹 컨텐츠를 주제로 정했고, AI(코딩 도구)의 도움을 받아 Node.js + Express 서버에 탑재하여 Render에 배포하는 프로젝트를 진행했다.

과제 요구사항과 대응은 다음과 같다.

| 요구사항 | 구현 |
| --- | --- |
| 간단한 웹 서버에 컨텐츠 탑재 | Express 서버가 훈련 화면, 게시판, 점수 API 제공 |
| 클라우드 배포 | Render Web Service (`render.yaml`) |
| HTML/CSS/JavaScript | 화면 전체 (Vite + Three.js 번들) |
| Node.js + Express | `server.js` |
| 초기 배포 시 기본 데이터 | `data/seed.json` (test/admin 계정, 공지, 점수) |

### 출처
3D 훈련 화면(시나리오, 조준 엔진, 테마 등)은 오픈소스 [pfeilbr/aim-trainer](https://github.com/pfeilbr/aim-trainer)를 기반으로 했다. 로그인, 회원가입, 게시판, 점수 저장, Express 서버, Render 설정은 이 프로젝트에서 추가한 부분이다.

## 2. AI 활용 내역과 내가 한 일

### 2.1 내가 AI에게 입력한 내용 (요약)
1. Aim Trainer를 웹 컨텐츠 프로젝트로 구성하고, HTML/CSS/JavaScript와 Node.js/Express를 사용해 Render에 배포하도록 요청했다.
2. 배포 직후 사용할 기본 계정(test/admin)과 기본 컨텐츠를 포함하고, 구현 과정·기능·화면·데이터 저장을 보고서로 정리하도록 요청했다.
3. 한국어 UI, aqua 색상, 사용자가 직접 정하는 아이디·비밀번호(회원가입) 등 변경 사항을 추가로 요청했다.
4. 배포 실패와 빌드 오류 내용을 전달하고 원인 확인과 수정을 요청했다.
5. 원본 저장소 이름을 파일에서 제거하도록 요청했다.

> 위 내용은 전체 대화 원문이 아니라 요약이다.

### 2.2 AI가 작성·수정한 부분
- Express 서버와 API, 로그인·회원가입, 시드 데이터 처리
- 로그인·게시판·점수 저장 기능의 클라이언트 연동과 UI 변경
- Render 설정, 빌드 오류 수정, README와 보고서 초안

### 2.3 내가 직접 한 부분
- 프로젝트 주제, 기술 스택, 필요한 기능을 정하고 요구사항을 전달했다.
- 한국어 UI, aqua 색상, 회원가입 기능 등 제품 방향을 결정했다.
- 배포 오류를 확인해 AI에게 전달하고, 수정 결과가 과제 요건을 충족하는지 점검했다.

### 2.4 제출 전 직접 확인하고 채울 항목
아래는 내가 실제로 수행한 경우에만 체크하고 설명을 적는다. 하지 않은 것은 지운다.

- [ ] 로컬에서 `npm install`, `npm run build`, `npm start` 실행 후 동작 확인
- [ ] GitHub 저장소 생성 및 push
- [ ] Render에서 Blueprint 배포 설정
- [ ] 로그인/게시판/점수 저장 직접 테스트 (테스트한 내용: ______)
- [ ] 화면 캡처 (`docs/screens/`)
- [ ] 코드를 직접 수정한 부분 (파일·내용: ______)

## 3. 구현 과정

1. 원본 `pfeilbr/aim-trainer`를 가져왔다.
2. 배포 주체를 Render의 Node 서버로 맞추기 위해 GitHub Pages 워크플로를 제거했다.
3. `express`를 추가하고 `server.js`가 `npm run build` 결과(`dist`)를 제공하게 했다.
4. `data/seed.json`에 계정·공지·점수를 넣고, 서버 첫 기동 시 `data/store.json`이 없으면 시드를 복사하게 했다.
5. 훈련 화면 앞에 로그인·회원가입 화면을 두고, 로그인 후에만 시나리오가 시작되게 했다.
6. 한 판이 끝나면 브라우저에 저장하고 `POST /api/scores`로 서버에도 기록하게 했다.
7. Board에서 공지와 리더보드를 보여 주고, 관리자만 글을 추가·삭제하게 했다.
8. `render.yaml`에 빌드·시작 명령을 적었다.
9. 배포 중 나온 오류를 AI에게 전달해 수정했다.

## 4. 구현 내용

| 경로 | 역할 |
| --- | --- |
| `server.js` | Express 앱: 정적 파일, 로그인, 컨텐츠, 점수 |
| `data/seed.json` | 배포 시 포함되는 초기 데이터 |
| `data/store.json` | 실행 중 갱신되는 저장 파일 (Git 제외) |
| `src/session.js` | 로그인, 내 점수 불러오기, Board |
| `src/storage.js` | 브라우저 저장 + 서버 점수 전송 |
| `index.html`, `src/style.css`, `src/main.js` | 로그인·Board를 기존 화면에 연결 |
| `render.yaml` | Render Web Service 정의 |

기본 계정

| 아이디 | 비밀번호 | 역할 |
| --- | --- | --- |
| test | admin | 일반 사용자 |
| admin | admin | 관리자 |

## 5. 동작 내용

1. 브라우저가 `/`를 요청하면 Express가 `dist/index.html`을 보낸다.
2. JavaScript가 `GET /api/me`를 호출한다. 세션이 없으면 로그인·회원가입 화면이 남는다.
3. `POST /api/login` 성공 시 서버가 `HttpOnly` 세션 쿠키를 발급한다.
4. 로그인 후 `GET /api/scores?mine=1`로 내 점수를 받아 통계에 사용한다.
5. 훈련이 끝나면 로컬 기록과 `POST /api/scores`를 함께 수행한다.
6. Board는 `GET /api/contents`, `GET /api/scores`로 공지와 상위 점수를 그린다.
7. `admin`만 글 등록·삭제가 가능하고, 일반 사용자가 요청하면 403이 반환된다.
8. 로그아웃은 세션을 지우고 페이지를 다시 연다.

## 6. 서비스 기능/모듈 설명

### 화면
- **로그인/회원가입**: 아이디 3~20자(영문 소문자·숫자·`_`·`-`), 비밀번호 8~128자. 새 계정은 일반 사용자 권한.
- **Train**: 시나리오 목록, 플레이리스트, 벤치마크
- **Stats**: 로그인 계정의 점수 이력과 최고 기록
- **Board**: 공지 목록, 관리자용 작성 폼, 리더보드
- **Settings**: 감도, FOV, 크로스헤어, 테마 (브라우저 `localStorage`)

### 서버 API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/health` | 서버 상태 |
| POST | `/api/login` | 로그인, 세션 쿠키 발급 |
| POST | `/api/register` | 계정 생성 후 로그인 |
| POST | `/api/logout` | 세션 삭제 |
| GET | `/api/me` | 현재 사용자 |
| GET | `/api/contents` | 공지 목록 |
| POST | `/api/contents` | 공지 등록 (admin) |
| DELETE | `/api/contents/:id` | 공지 삭제 (admin) |
| GET | `/api/scores` | 전체 점수, `?mine=1`이면 내 점수 |
| POST | `/api/scores` | 점수 저장 |
| GET | `/*` | `dist` 정적 파일, 없으면 `index.html` |

### 클라이언트 모듈
`main.js`(메뉴·게임 루프), `session.js`(로그인·Board), `storage.js`(저장·전송), 그리고 원본의 `engine.js`, `scenarios.js`, `audio.js`, `crosshair.js`, `themes.js`, `charts.js`, `calibrate.js`.

## 7. 화면 캡처 설명

캡처 이미지는 직접 촬영해 `docs/screens/`에 추가한다. (촬영 전에는 아래 설명만 해당)

1. **로그인** (`01-login.png`): 가운데 카드에 제목, 아이디·비밀번호 입력, 로그인 버튼, 기본 계정 안내.
2. **훈련 목록** (`02-train.png`): `test` 로그인 후 왼쪽 메뉴(Train/Stats/Board/Settings)와 시나리오 카드.
3. **게시판(사용자)** (`03-board-user.png`): 시드 공지 3개와 리더보드. 글 등록 폼 없음.
4. **게시판(관리자)** (`04-board-admin.png`): `admin` 로그인 시 등록 폼과 삭제 버튼 표시.
5. **통계** (`05-stats.png`): 시드 점수(Gridshot 42800, Flickshot 6120)가 서버에서 읽혀 표시됨.

## 8. 데이터 처리/저장

### 서버 파일
- 초기값 `data/seed.json`(저장소 포함) → 첫 기동 시 `data/store.json`으로 복사
- 글·점수·가입 계정은 `store.json`에 `fs.readFileSync` / `fs.writeFileSync`로 저장 (별도 DB 없음)
- Render 무료 플랜의 디스크는 재배포·인스턴스 교체 시 초기화될 수 있으나, 그때도 `seed.json`으로 시작하므로 배포 직후의 기본 계정과 컨텐츠는 유지된다.
- 비밀번호는 기본 계정 확인 편의를 위해 평문으로 저장했다. 실제 서비스라면 해시(bcrypt 등)로 바꿔야 한다.
- 세션 토큰은 서버 메모리에 저장하며 재시작 시 다시 로그인해야 한다. 쿠키는 `HttpOnly`, `SameSite=Lax`, 운영 환경에서는 `Secure`.

`store.json` 구조:

```json
{
  "users": [{ "id": "test", "password": "admin", "role": "user", "displayName": "Test" }],
  "contents": [{ "id": "c1", "title": "", "body": "", "author": "admin", "createdAt": "" }],
  "scores": [{ "id": "s1", "userId": "test", "scenarioId": "gridshot", "scenarioName": "Gridshot", "score": 42800 }]
}
```

### 브라우저
- 설정: `aimforge.settings.v1`
- 내 점수 사본: `aimforge.runs.v1` (로그인 시 서버 점수로 갱신)
- 사용자 정의 시나리오: `aimforge.custom.v1`

## 9. GitHub와 Render

- GitHub에는 프로젝트 전체를 올린다 (원본 원격으로 push하지 않는다).
- Render: `render.yaml` Web Service, Build `npm install && npm run build`, Start `npm start`, Node 20.
- 배포 주소: `https://pointeuaenkeulrig.onrender.com` (배포 후 기입)
