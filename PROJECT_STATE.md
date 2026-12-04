# PROJECT_STATE.md — 현재 프로젝트 상태·미해결 사항·재개 지점

본 문서는 현재 프로젝트의 검증된 기준 상태(Baseline), 구현/미구현 현황, 미해결 사항, 다음 세션 재개 지점을 기록합니다.

- 프로젝트 개요: [README.md](README.md)
- 개발 규칙·금융 검증 기준: [AGENTS.md](AGENTS.md)
- 아키텍처 상세: [ARCHITECTURE.md](ARCHITECTURE.md)
- 향후 로드맵: [MASTER_PLAN.md](MASTER_PLAN.md)

---

## 1. 기준 스냅샷 (Baseline)

| 항목 | 현재 상태 (검증됨) |
| --- | --- |
| 저장소 | `gmlwo3349-bit/financial-intelligence` (`public`) |
| 운영 기준 버전 | **V59.0** (`<title>FINANCIAL INTELLIGENCE · V59.0</title>`, `feat/v59-premium-ui-ux` PR 대기) |
| `main` 최신 커밋 | `4dcbf52` (PR #2 병합 완료, 2026-12-04) |
| 활성 작업 브랜치 | `feat/v59-premium-ui-ux` (`4dcbf52` 기준 분기) |
| 배포 환경 | GitHub Pages 활성 (`https://gmlwo3349-bit.github.io/financial-intelligence/`, `main` 브랜치 `/` 자동 빌드) |
| GitHub Actions | `pages-build-deployment` + `ci-validation.yml` (Chromium + WebKit, PC·모바일 32건 자동 검증) |
| 브랜치 보호 규칙 | `main` `protected: false`, Rulesets `[]` (**미설정**) |

### 저장소 파일 구성
- 애플리케이션 파일:
  - `README.md` (미수정)
  - `index.html` (2,374줄, V59.0 표시 갱신 + `fi59Design`/`fi59Workspace` UI/UX 레이어 추가; 금융 계산·DOM 계약·Supabase 동기화 무변경 보존)
  - `cloud-config.js` (미수정, `sb_publishable_` 키만 포함)
- 자동 검증·CI 파일:
  - `package.json`, `package-lock.json`, `playwright.config.js` (Chromium + WebKit)
  - `tests/static-server.mjs`, `tests/fixtures/financial-validation.json`
  - `tests/builtin-tests.spec.js`, `tests/financial-validation.spec.js`, `tests/browser-smoke.spec.js`, `tests/ui-ux-v59.spec.js`
  - `.github/workflows/ci-validation.yml`
- 인수인계·거버넌스 문서:
  - `AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.gitignore`

---

## 2. 구현 현황 vs 미구현 현황 요약

세부 엔진 구조는 [ARCHITECTURE.md](ARCHITECTURE.md), 검증 원칙은 [AGENTS.md](AGENTS.md) 참조.

| 영역 | 상태 | 확인된 범위 / 비고 |
| --- | :---: | --- |
| 재무분석·공시 조회 (14개 페이지, 7그룹 내비게이션) | 구현됨 (V59.0 UX 개선) | PC 7그룹 사이드바 + 모바일 앱형 하단 탭/드로어/서브바(터치 44px+), 통합 KPI 헤더·출처/결측 배지 |
| 기본 DCF · WACC · 민감도 · 상대가치 | 구현됨 (V59.0 시각화 추가) | `valModel`(계산 무변경), 가정/결과 분리, DCF 워터폴, 5×5 민감도 히트맵 |
| 고급 DCF · DDM/FCFE/PBR · SOTP · 독립 검산 | 구현됨 | `zwacc`, `zdcf`(3/5/7/10년), `zfinancial`, `zsotpCalc`, V44 부문 연계, `qa42CompareDcf` |
| Altman Z-Score / Beneish M-Score | 구현됨 (V59.0 상태 강조) | Altman `Z`/`Z′`/`Z″`, Beneish 8변수(`bs`/현금흐름 변형), 구간별 상태 강조 |
| **Piotroski F-Score** | **미구현** | `index.html` 내 관련 구현 없음 |
| 모의감사 · 위험평가 · 표본 · 왜곡표시(V13–V57) | 구현됨 (V59.0 진행 바 추가) | `f15`~`f22`, `sampling56`, `v54Model`, 연구 진행 상태·다음 작업 배너 |
| Supabase 인증 · 동기화 · Edge Function 호출 | 구현됨 | `fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`, JSON 백업/복원 (V57–V59 호환 보존) |
| 브라우저 내장 자체 테스트 | 구현됨 | `f13Test`(11건), `x50RunAll`(17모듈 231건), `v57Tests`(9건) — 모두 100% PASS |
| **독립 검산 Fixture & Playwright 자동 회귀 CI** | **구현됨 (V59.0 확장)** | Chromium + WebKit, PC·모바일 **32/32 PASS** (`1440/1024/430/390/320px` 오버플로 0px, 오류 0건) |
| **실서비스(DART/Supabase) 자동 통합 테스트** | **미구현** | 로컬·합성 데이터 검증에 한정 (`*.supabase.co` 요청 차단 격리) |
| **모듈화 번들러/빌드 파이프라인** | **미구현** | 단일 `index.html` 무빌드 정적 배포 구조 유지 |
| **백엔드 소스(Edge Function/RLS/로컬 Python 서버)** | **저장소 미포함** | 외부(Supabase 프로젝트 및 별도 환경) 관리 |

---

## 3. 미해결 사항 및 리스크 (Open Issues)

1. **`main` 브랜치 보호 미설정 (높음)**: `main` 푸시 시 GitHub Pages 운영 사이트에 즉시 반영되므로, GitHub Settings에서 PR 필수 및 `Playwright Financial & UI/UX Validation (Chromium + WebKit, PC + Mobile)` 필수 체크 설정이 필요함.
2. **단일 파일(`index.html`, 약 803 KB) 유지보수 리스크 (중간)**: 구조 분리는 사용자 승인(Phase 3 ADR) 전 보류 상태.
3. **외부 백엔드 설정 비가시성 (중간)**: `functions/v1/fi-api` 구현, `fi_workspace`/`fi_research_workspace_v41` RLS 정책, 로컬 Python 서버 코드가 저장소에 없어 운영자 별도 점검 필요([SECURITY.md](SECURITY.md) 참조).
4. **실서비스 연동 자동 테스트 부재 (낮음)**: Open DART 공시 조회 및 운영 Supabase 동기화는 수동 스모크 테스트 대상(Phase 2).
5. **과거 Git 이력 제한 (낮음)**: `V9.3.1` 이전 및 일부 중간 버전은 과거 웹 업로드 방식으로 줄 단위 Diff 추적 불가.

---

## 4. 다음 세션 재개 지점 (Resume Point)

1. **현재 PR 검토 및 승인 대기**: `feat/v59-premium-ui-ux` PR의 CI 결과(Chromium + WebKit 32건), UI/UX 변경점, V58/V59 전후 성능·레이아웃 비교 확인 → 사용자 승인 후 `main` 병합.
2. **병합 직후 권장 조치**:
   - GitHub 저장소 설정에서 `main` 브랜치 보호 규칙(PR 필수 + `playwright-validation` Status Check 필수) 활성화.
   - [MASTER_PLAN.md](MASTER_PLAN.md) Phase 2(Supabase RLS/Edge Function 운영자 점검 및 백업 호환성 검증) 착수 여부 사용자 확인.
3. **금지 유지**: 사용자 승인 전 PR 병합, 운영 DB/Secrets 변경, 금융 계산 임의 수정 금지.
