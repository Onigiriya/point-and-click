# 포인트 앤 클릭

FPS 게임을 잘하려면 조준 연습이 필요하다. 그런데 연습용 프로그램을 따로 설치해야 해서 불편하다. 그래서 브라우저에서 바로 할 수 있는 에임 트레이너를 주제로 골랐다.
이 주제는 과제 요구사항과도 잘 맞는다. 훈련 화면은 HTML/CSS/JavaScript로 만들고, 점수 저장과 게시판은 Node.js/Express 서버가 맡는다. 로그인과 점수처럼 서버에 저장할 데이터도 있어서 클라우드(Render)에 배포할 이유도 분명하다.

브라우저에서 하는 FPS 조준 훈련 웹 콘텐츠입니다. 화면은 HTML/CSS/JavaScript이고, 서버는 Node.js와 Express입니다. 클라우드 배포 대상은 [Render](https://render.com)입니다.

3D 훈련 화면은 포인트 앤 클릭을 했습니다. 로그인, 게시판, 점수 저장, Express 서버, Render 설정은 이 저장소에서 추가한 부분입니다.

## 기본 계정

서버를 처음 실행하면 `data/seed.json`이 `data/store.json`으로 복사됩니다.

| 아이디 | 비밀번호 | 역할 |
| --- | --- | --- |
| test | admin | 일반 사용자 |
| admin | admin | 관리자 |

로그인 화면에서 회원가입을 선택해 새 계정을 만들 수 있습니다. 아이디는 영문 소문자·숫자·`_`·`-`로 3~20자, 비밀번호는 8~128자이며, 새 계정은 일반 사용자 권한으로 생성됩니다.

## 로컬 실행

```bash
npm install
npm run build
npm start
```

브라우저에서 https://pointeuaenkeulrig.onrender.com 을 여세요.

## Render 배포

1. 이 저장소를 GitHub에 올립니다.
2. [Render 대시보드](https://dashboard.render.com) → New → Blueprint에서 이 저장소를 연결합니다.
3. `render.yaml`이 웹 서비스를 설정합니다. 빌드는 `npm install && npm run build`, 시작은 `npm start`입니다.
4. 배포가 끝나면 발급된 `https://….onrender.com` 주소로 접속합니다.

Blueprint 없이 만들 때는 Web Service로 같은 빌드 명령과 시작 명령을 입력하세요. Node 20을 사용합니다.

## 문서

과제용 정리(구현 과정, 기능, 데이터, AI 사용 내역, 화면 설명)는 [REPORT.md](REPORT.md)에 있습니다.
