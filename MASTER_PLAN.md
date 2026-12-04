# MASTER_PLAN.md — 향후 개발 로드맵

본 문서는 `FINANCIAL INTELLIGENCE · V61.0`의 안정성과 확장성을 높이기 위한 단계별 향후 로드맵입니다.
**모든 단계의 코드 수정·기능 추가·인프라 변경은 사전 사용자 승인 후 착수**하며, V57.0–V61.0 기존 기능·데이터·Supabase 동기화 호환성 보존을 최우선 원칙으로 합니다([AGENTS.md](AGENTS.md) 참조).

- 현재 상태 및 미해결 사항: [PROJECT_STATE.md](PROJECT_STATE.md)
- 아키텍처 기준: [ARCHITECTURE.md](ARCHITECTURE.md)
- 보안 점검 항목: [SECURITY.md](SECURITY.md)

---

## Phase 0. 거버넌스·인수인계 및 운영 안전장치 (진행 중)

- [x] `docs/ai-handoff-system` 브랜치에서 인수인계 문서 체계 9종 구축 및 `main` 병합 (`ccfea8c`, PR #1)
- [ ] `main` 브랜치 보호 규칙(PR 필수, 직접 푸시 차단, CI 필수 체크) 설정 — 현재 **미설정**
- [x] 웹 삭제·재업로드 방식 중단 및 브랜치 → PR 워크플로 전환

---

## Phase 1. 자동화 회귀 테스트·금융 검산·프리미엄 UI/UX (V58.0–V59.0 병합 완료)

- [x] **헤드리스 브라우저 CI 및 금융 골든 테스트 (V58.0, `4dcbf52`, PR #2 병합)**
- [x] **프리미엄 금융 리서치 터미널 UI/UX 및 WebKit CI 확장 (V59.0, `1325379`, PR #3 병합)**

---

## Phase 2. 데이터 무결성·보안 경계·복구 신뢰성 및 검색/테마 정제 (V60.0–V60.1 병합 완료)

목표: 공시 무결성, 백업/복원 원자성, 동기화 실패·오프라인 격리를 강화하고 V58 팔레트 복원 및 기업 검색 응답 지연을 최적화한다.

- [x] **데이터 무결성·복구·보안 경계 감사 (V60.0, `8b17871`, PR #4 병합)**: `fi60ValidateFiling`, `apply()` 원자적 롤백, 오프라인/BOM 가드, [SECURITY.md](SECURITY.md) 2.3항 감사표 및 44/44 CI.
- [x] **V58 팔레트 복원·기업 검색 최적화·Apple 스타일 전환 (V60.1, `1a7179f`, PR #5 병합)**: V58 차콜/뉴트럴 팔레트 복원(V59 7그룹·모바일 레이아웃 유지), `fi601Search` 캐시(`<100ms`)·디바운스·정확 일치 랭킹·stale 차단·재무 조회 분리 및 52/52 CI.
- [ ] **운영자 Supabase 대시보드 직접 점검**: 실제 DB RLS 정책 및 `fi-api` Edge Function JWT/CORS/Rate Limit 확인(저장소 외부)
- [ ] **실서비스 연동 수동 스모크 테스트 절차 정립**: Open DART 조회·로그인·동기화 배포 전 점검 체크리스트

---

## Phase 3. 무빌드 점진적 모듈화 및 성능 최적화 (V61.0 Phase 1 PR 대기)

목표: GitHub Pages 무빌드 배포의 단순성을 유지하면서 테마·워크스페이스·무결성 레이어를 점진 분리하고 Mobile WebKit 초기 기동 및 비활성 패널 갱신 비용을 절감한다.

- [x] **아키텍처 의사결정([ADR-001](docs/ADR-001-no-build-modularization.md))**: 무빌드 정적 파일 점진 분리 채택 및 Phase 1 구현 (`styles/fi-theme.css`, `scripts/fi-workspace.js`, `scripts/fi-integrity.js`, 활성 페이지 지연 갱신, 60/60 CI)
- [ ] **Phase 2 후보 (별도 승인 후 착수)**:
  1. 연구 엔진(`fi13Script`, 274 KB) 지연 초기화 및 모듈 분리 검토
  2. 순수 금융 계산 엔진 분리 (`valModel`, `zwacc`/`zdcf`, `altCalculate`, `msRun` 등)
  3. 모의감사·테스트 모듈 분리 (`f15`~`f22`, `v54Model`, `x50*`)
  4. 클라우드 동기화 모듈 분리 (`fi_workspace`, `fi_research_workspace_v41`, `fiCloudApi`)

---

## Phase 4. 금융 분석·감사 기능 고도화 후보 (미구현 · 우선순위 미확정)

아래 항목은 현재 **미구현** 상태이며, Phase 0~2 안정화 이후 사용자 우선순위 결정에 따라 별도 PR로 검토한다.

- [ ] **Piotroski F-Score** 구현 및 원자료 출처·결측 보간 금지 원칙 적용
- [ ] **민감도 분석 확장**: 2변수(WACC × g) 외 마진·CAPEX·멀티플 민감도 시나리오 비교 지원 검토
- [ ] **수기 검산 리포트(Audit Trail Export)**: 계산 단계별 중간값(NOPAT, FCFF, 할인계수, TV, 지분가치 브릿지)과 공시 접수번호를 한눈에 검산할 수 있는 내보내기 강화

---

## 로드맵 운영 원칙
- 새로운 기능 아이디어는 즉시 구현하지 않고 본 문서에 후보로 등록한 뒤 승인받아 착수한다.
- 단계가 완료되거나 보류되면 [PROJECT_STATE.md](PROJECT_STATE.md)와 [CHANGELOG.md](CHANGELOG.md)에 사실 기반으로 반영한다.
