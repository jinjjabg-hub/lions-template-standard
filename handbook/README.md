# 회원수첩

회원을 찾아 바로 전화하는 모바일 회원수첩. Next.js + Supabase.

## 내 컴퓨터에서 실행하기

도커와 Node 22 이상이 필요합니다. 문자는 실제로 나가지 않습니다.

```
npm install
npm run db:start     # 개발용 DB 켜기
npm run env          # .env.local 만들기
npm run seed         # 지어낸 회원 36명 넣기
npm run dev          # http://localhost:3000
```

연습용 번호는 `010-0000-1002`부터 `1028`까지이고 인증번호는 늘 `123456`입니다. 1004번이 총무입니다.
1001번(회장)은 `npm run seed`가 보여주는 token으로 `/join/<token>`에서 가입합니다.

## 확인하기

```
npm run typecheck
npm test                                  # 권한과 가입, 퇴회 규칙
npm run build && npm start                # 다른 창에서
node e2e/flow.cjs <token> [화면 저장 폴더]   # 실제 화면 눌러 보기 (seed 직후에)
node e2e/ops.cjs                          # 행사, 출석, 알림, 회비, 회기 교체 (flow.cjs 다음에)
node e2e/layout.cjs                       # 360px, 큰 글씨에서 화면 깨짐 보기
```

## 새 클럽 만들기

DB에서 `select app.create_club('클럽 이름', '첫 관리자 이름', '01012345678');`을 실행하면 첫 관리자의 초대 token이 나옵니다. 클럽 이름이나 번호는 코드에 없습니다.
회원 사진은 관리자 화면의 '회원 사진 올리기'에서 한꺼번에 올립니다. 파일 이름이 회원 이름이면 짝을 맞추고, '회원-배우자.jpg'는 배우자 사진으로 읽습니다. 배우자는 회원이 아니므로 본인 동의를 받은 때만 넣습니다.
클럽 자료(강령, 헌장 등)는 관리자 화면에서 쓰거나 `scripts/load-docs.ts`로 한꺼번에 넣습니다.

`ops.cjs`의 알림 시험은 이 컴퓨터 안의 가짜 알림 서버로 보냅니다. 처음 한 번 인증서를 만들고, 서버와 시험에 알려 줍니다.

```
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout /tmp/pt.key -out /tmp/pt.crt -days 30 -subj /CN=localhost -addext subjectAltName=DNS:localhost
NODE_EXTRA_CA_CERTS=/tmp/pt.crt npm start
PUSH_TEST_CERT=/tmp/pt node e2e/ops.cjs
```

## 시험용으로 인터넷에 올리기

`node scripts/trial-sql.mjs <저장할 파일>`이 자료 구조와 지어낸 회원을 한 파일로 만듭니다. 빈 Supabase 프로젝트의 SQL Editor에서 한 번 실행합니다.
서버는 Vercel 서울(`vercel.json`)에 두고, 넣을 값은 `.env.example`에 있습니다. `TRIAL=1`이면 화면 맨 위에 시험용이라고 뜹니다.
시험용에는 실제 회원을 넣지 않습니다. 인증번호가 고정이라 번호를 아는 사람은 누구나 들어올 수 있습니다.

## 지킬 것

- 회원 정보는 표를 직접 읽지 않고 DB 함수로만 꺼냅니다. 누가 무엇을 볼 수 있는지는 `app.visible()` 한 곳에서 정합니다.
- 새 화면을 만들 때 `SUPABASE_SECRET_KEY`로 회원 정보를 읽지 않습니다. 사진 보관함과 앱 알림 발송에만 씁니다. 누구에게 알릴지는 DB의 `queue_push`가 정합니다.
- 알림톡과 문자를 앱이 보내지 않습니다. 총무 휴대폰의 문자 앱을 열어 줄 뿐입니다.
- 실제 명단, 클럽 자료, `.env` 파일은 저장소에 올리지 않습니다.
- 개인정보처리방침(`/privacy`)은 초안입니다. 공개 전에 전문가 확인이 필요합니다.

## 미리보기 파일

`scripts/preview.cjs`는 앱 화면을 지어낸 회원으로 떠서 저장소 맨 위 `preview/index.html` 한 파일로 만듭니다. 서버 없이 열리지만 로그인과 저장은 되지 않습니다. 실제 명단이 든 DB에서는 만들어지지 않습니다. 쓰는 법은 파일 첫머리에 있습니다.
