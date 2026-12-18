# 배드민턴 게임 보드

클럽 민턴장에서 태블릿·폰으로 함께 쓰는 게임 보드. 코트 5면, 대기열 5개(각 4명), 미배정 그룹을 드래그 앤 드롭으로 관리한다.

## 구조
- `index.html`: 화면 (프레임워크 없음)
- `api/state.js`: 보드 상태 조회 (2초 간격 폴링, 바뀐 게 없으면 204)
- `api/op.js`: 추가·수정·삭제·이동·대기열 교체. 서버 잠금 안에서 정원(4명)을 검사
- `lib/board.js`: Upstash Redis 연결, 잠금, 첫 실행 시 테스트 인원 40명 생성

## 설정
- Vercel 프로젝트에 Upstash Redis(Marketplace)를 연결하면 `KV_REST_API_URL`, `KV_REST_API_TOKEN`이 자동으로 들어온다.
- `BOARD_PIN` 환경변수로 접속 비밀번호를 바꾼다. 없으면 `0000`.
