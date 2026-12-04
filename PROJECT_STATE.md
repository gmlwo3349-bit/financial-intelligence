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
| 운영 기준 버전 | **V58.0** (`<title>FINANCIAL INTELLIGENCE · V58.0</title>`, `feat/v58-financial-validation` PR 대기) |
| `main` 최신 커밋 | `ccfea8c` (PR #1 병합 완료, 2026-12-04) |
| 활성 작업 브랜치 | `feat/v58-financial-validation` (`ccfea8c` 기준 분기) |
| 배포 환경 | GitHub Pages 활성 (`https://gmlwo3349-bit.github.io/financial-intelligence/`, `main` 브랜치 `/` 자동 빌드) |
| GitHub Actions | `pages-build-deployment` + `ci-validation.yml` (Playwright PC·모바일 자동 회귀 검증) |
| 브랜치 보호 규칙 | `main` `protected: false`, Rulesets `[]` (**미설정**) |

### 저장소 파일 구성
- 애플리케이션 파일:
  - `README.md` (미수정)
  - `index.html` (1,792줄, V58.0 표시 갱신 + 검증된 계산 경계 오류 2건 최소 수정)
  - `cloud-config.js` (미수정, `sb_publishable_` 키만 포함)
- 자동 검증·CI 파일 (`feat/v58-financial-validation` 추가):
  - `package.json`, `package-lock.json`, `playwright.config.js`
  - `tests/static-server.mjs`, `tests/fixtures/financial-validation.json`
  - `tests/builtin-tests.spec.js`, `tests/financial-validation.spec.js`, `tests/browser-smoke.spec.js`
  - `.github/workflows/ci-validation.yml`
- 인수인계·거버넌스 문서:
  - `AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.gitignore`

---

## 2. 구현 현황 vs 미구현 현황 요약

세부 엔진 구조는 [ARCHITECTURE.md](ARCHITECTURE.md), 검증 원칙은 [AGENTS.md](AGENTS.md) 참조.

| 영역 | 상태 | 확인된 범위 / 비고 |
| --- | :---: | --- |
| 재무분석·공시 조회 (14개 페이지) | 구현됨 | `overview`, `statements`, `common`, `trend`, `quarter`, `compare`, `peers`, `deep`, `market`, `report`, `library` 등 |
| 기본 DCF · WACC · 민감도 · 상대가치 | 구현됨 | `valModel`(V58.0 `base.rev > 0` 경계 보강), `vWacc`, 5×5 민감도(`WACC ±1%p`, `g ±1%p`), PER/PBR/EV/EBITDA |
| 고급 DCF · DDM/FCFE/PBR · SOTP · 독립 검산 | 구현됨 | `zwacc`, `zdcf`(3/5/7/10년), `zfinancial`, `zsotpCalc`, V44 부문 연계, `qa42CompareDcf` |
| Altman Z-Score / Beneish M-Score | 구현됨 | Altman `Z`/`Z′`/`Z″`(V58.0 `tl <= 0` 범위 보강, 결측 보간 금지, 금융업 제외), Beneish 8변수(`bs`/현금흐름 변형) |
| **Piotroski F-Score** | **미구현** | `index.html` 내 관련 구현 없음 |
| 모의감사 · 위험평가 · 표본 · 왜곡표시(V13–V57) | 구현됨 | `f15`~`f22`, `sampling56`, `v54Model`(후보/확정 분리), AI 리뷰 패킷 검증(`x50Verify`) |
| Supabase 인증 · 동기화 · Edge Function 호출 | 구현됨 | `fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`, JSON 백업/복원 (V57.0 호환 보존) |
| 브라우저 내장 자체 테스트 | 구현됨 | `f13Test`(11건), `x50RunAll`(17모듈 231건), `v57Tests`(9건) — 모두 100% PASS |
| **독립 검산 Fixture & Playwright 자동 회귀 CI** | **구현됨 (V58.0)** | 합성 데이터 독립 검산(`tests/fixtures/financial-validation.json`), PC(`1440×900`)·모바일(`390×844`) 16/16 PASS, `.github/workflows/ci-validation.yml` |
| **실서비스(DART/Supabase) 자동 통합 테스트** | **미구현** | 로컬·합성 데이터 검증에 한정 (`*.supabase.co` 요청 차단 격리) |
| **모듈화 번들러/빌드 파이프라인** | **미구현** | 단일 `index.html` 무빌드 정적 배포 구조 유지 |
| **백엔드 소스(Edge Function/RLS/로컬 Python 서버)** | **저장소 미포함** | 외부(Supabase 프로젝트 및 별도 환경) 관리 |

---

## 3. 미해결 사항 및 리스크 (Open Issues)

1. **`main` 브랜치 보호 미설정 (높음)**: `main` 푸시 시 GitHub Pages 운영 사이트에 즉시 반영되므로, GitHub Settings에서 PR 필수 및 `Financial Validation CI` 통과 필수 규칙 설정이 필요함.
2. **단일 파일(`index.html`, 약 779 KB) 유지보수 리스크 (중간)**: CI 회귀 안전망(Phase 1)이 확보되었으나, 구조 분리는 사용자 승인(Phase 3 ADR) 전 보류 상태.
3. **외부 백엔드 설정 비가시성 (중간)**: `functions/v1/fi-api` 구현, `fi_workspace`/`fi_research_workspace_v41` RLS 정책, 로컬 Python 서버 코드가 저장소에 없어 운영자 별도 점검 필요([SECURITY.md](SECURITY.md) 참조).
4. **실서비스 연동 자동 테스트 부재 (낮음)**: Open DART 공시 조회 및 운영 Supabase 동기화는 수동 스모크 테스트 대상(Phase 2).
5. **과거 Git 이력 제한 (낮음)**: `V9.3.1` 이전 및 일부 중간 버전은 과거 웹 업로드 방식으로 줄 단위 Diff 추적 불가.

---

## 4. 다음 세션 재개 지점 (Resume Point)

1. **현재 PR 검토 및 승인 대기**: `feat/v58-financial-validation` PR의 CI 실행 결과, 계산 경계 수정 2건, V58.0 문서 정합성 검토 → 사용자 승인 후 `main` 병합.
2. **병합 직후 권장 조치**:
   - GitHub 저장소 설정에서 `main` 브랜치 보호 규칙(PR 필수 + `playwright-validation` Status Check 필수) 활성화.
   - [MASTER_PLAN.md](MASTER_PLAN.md) Phase 2(Supabase RLS/Edge Function 운영자 점검 및 백업 호환성 검증) 착수 여부 사용자 확인.
3. **금지 유지**: 사용자 승인 전 PR 병합, 운영 DB/Secrets 변경, 승인 없는 대규모 리팩터링 금지.
