# AI_HANDOFF.md — AI 서비스 간 세션 인수인계 지침

본 문서는 여러 AI 서비스(Antigravity, Claude, ChatGPT, Gemini 등) 및 세션 간에 맥락 손실 없이 안전하게 작업을 이어받기 위한 표준 인수인계 절차입니다.

- 공통 개발 규칙·금융 검증 기준: [AGENTS.md](AGENTS.md)
- 현재 상태·미해결 사항·재개 지점: [PROJECT_STATE.md](PROJECT_STATE.md)
- 아키텍처·계산 엔진: [ARCHITECTURE.md](ARCHITECTURE.md)
- 보안·데이터 보호 기준: [SECURITY.md](SECURITY.md)

---

## 1. 새 AI 세션 시작 절차 (Onboarding Checklist)

불필요한 전체 코드 반복 조회를 피하고 아래 순서로 최소한의 파일만 확인한다.

1. **현황 파악**: [README.md](README.md) → [PROJECT_STATE.md](PROJECT_STATE.md) 확인 (현재 버전, 브랜치, 미해결 사항, 재개 지점).
2. **규칙 확인**: [AGENTS.md](AGENTS.md) 확인 (승인 게이트, 금지사항, 금융 검증 기준).
3. **작업별 선택 조회**:
   - 구조/계산 변경 또는 분석 시: [ARCHITECTURE.md](ARCHITECTURE.md)
   - 인증/Supabase/백업 관련 시: [SECURITY.md](SECURITY.md)
   - 장기 계획 참조 시: [MASTER_PLAN.md](MASTER_PLAN.md)
   - 과거 버전 확인 시: [CHANGELOG.md](CHANGELOG.md)
4. **Git 상태 검증(비파괴)**: `git status`, `git branch -a`, `git log -n 5 --oneline`으로 로컬·원격 동기화 여부를 확인한다.
5. **대용량 파일 탐색 제한**: `index.html`(약 779 KB)은 전체를 반복 읽기하지 말고 [ARCHITECTURE.md](ARCHITECTURE.md)의 모듈·라인 참조를 이용해 필요한 구간만 표적 조회한다.

---

## 2. 다중 AI 협업 시 무결성 원칙

1. **추정 금지**: 이전 세션이나 다른 AI가 전달한 요약에 근거 없는 과거 이력·미구현 기능이 섞여 있다면, 코드 또는 Git 이력으로 직접 확인한 사실만 문서에 반영한다.
2. **수치·JSON 검증**: 외부 AI에 분석 검토를 요청할 때는 내장 리뷰 패킷(`FI-review-request.json`)과 응답 검증기(`FI_AI_REVIEW_RESPONSE_1`, `x50Verify`)를 사용해 소수·대정수 문자열이 정확히 일치하는지 검증한다.
3. **승인 범위 준수**: 이전 세션의 승인 사항을 다음 세션의 새로운 코드 수정·커밋·병합 승인으로 임의 확장하지 않는다.

---

## 3. 세션 종료 및 인수인계 절차

작업을 마치거나 다른 AI 서비스로 넘길 때는 아래 항목을 갱신한 뒤 보고한다.

1. **[PROJECT_STATE.md](PROJECT_STATE.md)**: 현재 기준 커밋/브랜치, 미해결 사항, 다음 재개 지점 업데이트.
2. **[CHANGELOG.md](CHANGELOG.md)**: 실제 검증 가능한 변경 사항이 있는 경우 `[Unreleased]` 또는 해당 버전에 사실만 기록.
3. **본 문서 하단 인수인계 로그**: 아래 표준 템플릿으로 최신 세션 스냅샷 추가.

### 표준 인수인계 템플릿

```markdown
### YYYY-MM-DD | <AI 서비스/에이전트명> | <브랜치명>
- **기준 커밋**: `<base-sha>` → `<head-sha>` (PR `#N` 또는 로컬 작업)
- **완료 작업**: (수정/생성 파일 및 핵심 변경점 요약)
- **검증 결과**: (실행한 테스트·체크 항목과 통과 여부, 미실행 항목 명시)
- **미해결 사항 / 리스크**: (남은 과제, 주의사항)
- **다음 재개 지점**: (다음 세션이 가장 먼저 수행할 구체적 행동)
```

---

## 4. 인수인계 로그

### 2026-12-03 | Antigravity | `docs/ai-handoff-system`
- **기준 커밋**: `main` (`ea65f28`, V57.0) 기준 분기
- **완료 작업**:
  - GitHub 저장소(`gmlwo3349-bit/financial-intelligence`) 읽기·쓰기·PR 권한 비파괴 검증 완료.
  - 인수인계 문서 체계 9개 파일 구축(`AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.gitignore`).
  - `index.html`, `cloud-config.js`, `README.md` 미수정 유지(V57.0 기능·데이터·Supabase 동기화 100% 보존).
- **검증 결과**:
  - `git diff main -- index.html cloud-config.js README.md` 변경 없음 확인.
  - 문서 내 파일 링크, 비밀키/개인 데이터 미포함, 미구현 기능 명시 여부 점검 완료.
  - 금융 계산·UI 코드 미변경으로 브라우저 내장 테스트(`f13Test`, `x50RunAll`)는 코드 변경 PR 시 수행 대상(N/A).
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 Rulesets 미설정(GitHub Pages 즉시 배포 위험).
  - 자동화 CI/CD 회귀 테스트 미구현.
  - Supabase 서버 측 설정(RLS 정책, Edge Function `fi-api` 소스)은 이 저장소 외부에서 관리되어 코드 수준 검증 불가.
- **다음 재개 지점**:
  1. `docs/ai-handoff-system` PR 검토 및 사용자 승인 후 병합.
  2. 병합 완료 후 [MASTER_PLAN.md](MASTER_PLAN.md) Phase 0(`main` 브랜치 보호 설정) 및 Phase 1(자동화 회귀 테스트 러너 도입 여부) 우선순위 확정.

### 2026-12-03 | Antigravity | `feat/v58-financial-validation`
- **기준 커밋**: `main` (`ccfea8c`, PR #1 병합 후) 기준 분기
- **완료 작업**:
  - 기존 내장 테스트 검증 범위 분석(`f13Test` 11건, `x50RunAll` 17모듈 231건, `v57Tests` 9건) 및 미커버 영역(기본 재무비율·DuPont·Altman·Beneish·5×5 민감도·복수통화·경계값·PC/모바일 UI) 식별.
  - 100% 합성 데이터 기반 독립 수기 검산 fixture 구축(`tests/fixtures/financial-validation.json`, Python `Decimal` prec=40 산출).
  - Playwright 자동 회귀 테스트(`tests/builtin-tests.spec.js`, `tests/financial-validation.spec.js`, `tests/browser-smoke.spec.js`) 및 GitHub Actions CI(`.github/workflows/ci-validation.yml`) 구축.
  - 검증으로 확인된 계산 경계 오류 2건만 근거와 함께 최소 수정(`index.html` L379 `valModel` 양수 `base.rev` 검증 추가, L915 `altCalculate` `tl <= 0` 시 `cl <= tl` 범위 우회 수정).
  - `V58.0` 버전 표시 갱신(5곳) 및 문서 정합성 동기화(`AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `.gitignore`). `cloud-config.js`·`README.md` 미수정.
- **검증 결과**:
  - `npm test` (PC `1440×900` + 모바일 `390×844` Chromium): **16/16 PASS** (JS/콘솔 오류 0건, 수평 오버플로 0건, `*.supabase.co` 요청 0건).
  - 내장 테스트: `f13Test` 11/11, `x50RunAll` 231/231(17모듈), `v57Tests` 9/9, `fi41Test`/`fi42Test` 전원 PASS.
  - 독립 검산 fixture 대조: 재무비율·DuPont·기본/고급 DCF·WACC·TV·민감도 5×5·DDM/FCFE/PBR·SOTP·QA42·Altman(`Z`/`Z′`/`Z″`)·Beneish(`bs`/`cf`) 전원 허용오차 이내 일치 및 경계값/회귀 테스트 통과.
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - 실서비스(Open DART·운영 Supabase) 자동 통합 테스트 및 서버 측 RLS/Edge Function 코드 검증은 범위 외(미구현/외부 관리).
- **다음 재개 지점**:
  1. `feat/v58-financial-validation` PR 검토, GitHub Actions CI 결과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 규칙에 `playwright-validation` 필수 체크 등록 및 Phase 2(Supabase 보안 점검) 착수 여부 확인.

### 2026-12-04 | Antigravity | `feat/v59-premium-ui-ux`
- **기준 커밋**: `main` (`4dcbf52`, PR #2 병합 후) 기준 분기
- **완료 작업**:
  - `index.html`에 V59.0 프레젠테이션·워크스페이스 레이어(`fi59Design`, `fi59Workspace`) 추가 및 버전 표시 5곳 `V59.0` 갱신(기존 금융 계산·DOM 계약·`localStorage` 키·Supabase 동기화·`cloud-config.js`·`README.md` 무변경 보존).
  - 목적별 7그룹 사이드바(14페이지 유지), 모바일 앱형 내비게이션(44px+ 터치), 통합 KPI 헤더, 연구 진행 바, DCF 워터폴·5×5 민감도 히트맵, 마이크로태스크 병합 렌더링 적용.
  - `tests/ui-ux-v59.spec.js` 추가 및 `playwright.config.js`·`.github/workflows/ci-validation.yml`에 Desktop/Mobile WebKit 확장.
  - 문서 정합성 갱신(`AGENTS.md`, `AI_HANDOFF.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`).
- **검증 결과**:
  - `npm test` (Chromium + WebKit, PC·모바일): **32/32 PASS** (53.4s, JS/콘솔 오류 0건, 1440/1024/430/390/320px 오버플로 0px, 모바일 터치 44–46px).
  - V58 금융 검산·내장 테스트(`f13Test` 11/11, `x50RunAll` 231/231, `v57Tests` 9/9, `fi41Test`, `fi42Test`) 및 `localStorage`(`fi.research.v13.local`)·동기화 훅 보존 확인.
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - 실서비스(Open DART·운영 Supabase) 자동 통합 테스트 및 서버 측 RLS/Edge Function 코드 검증은 범위 외(미구현/외부 관리).
- **다음 재개 지점**:
  1. `feat/v59-premium-ui-ux` PR 검토, GitHub Actions CI(Chromium + WebKit) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 규칙 활성화 및 Phase 2(Supabase 보안 점검) 착수 여부 확인.

### 2026-12-04 | Antigravity | `feat/v60-data-integrity-security-recovery`
- **기준 커밋**: `main` (`1325379`, PR #3 병합 후) 기준 분기
- **완료 작업**:
  - 공시 무결성·출처·정정공시 검증 모듈(`fi60Integrity`: `fi60ValidateFiling`, `fi60Audit`) 추가.
  - `apply()` 원자적 롤백 보강, `fiCloudApi`/`fi41ResearchRequest` 오프라인 가드, `FI_WORKSPACE_V1`/`FI_RESEARCH_V13` UTF-8 BOM 호환 처리.
  - Supabase RLS·Edge Function 경계 감사표(`SECURITY.md` 2.3항) 작성(접근 불가·미검증 서버 항목 명시).
  - `tests/data-integrity-recovery-v60.spec.js` 추가(손상 데이터, 실패 쓰기 롤백, 리비전 충돌, 오프라인 격리) 및 WebKit CI 확장.
  - 버전 표시 `V60.0` 갱신 및 문서 7종 동기화(V59 UI·금융 계산·저장소 키·`cloud-config.js`·`README.md` 보존).
- **검증 결과**:
  - `npm test` (Chromium + WebKit, PC·모바일): **44/44 PASS** (`1.1m`, JS/콘솔 오류 0건).
  - 내장 테스트(`f13Test` 11/11, `x50RunAll` 231/231, `v57Tests` 9/9, `fi41Test` 13/13, `fi42Test` 12/12) 및 V58 금융 검산·V59 UI/UX 테스트 전원 PASS.
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - Supabase 서버 측 RLS 정책(`fi_workspace`, `fi_research_workspace_v41`) 및 Edge Function(`fi-api`) JWT/CORS/Rate Limit은 저장소 외부 관리로 운영자 직접 점검 필요.
- **다음 재개 지점**:
  1. `feat/v60-data-integrity-security-recovery` PR 검토, GitHub Actions CI(44건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정 및 운영자 Supabase 대시보드 점검 수행.

### 2026-12-04 | Antigravity | `feat/v60.1-palette-search-transitions`
- **기준 커밋**: `main` (`8b17871`, PR #4 병합 후) 기준 분기
- **완료 작업**:
  - `fi601Theme` (`index.html`): V59 7그룹 PC 사이드바·모바일 앱형 내비게이션 레이아웃을 유지한 채 V58 차콜/뉴트럴 팔레트(`#292929`, `#282828`, `#464646`, `#555555`, `#f0f0f0`, `#dcdcdc`, `#43877c`, 활성 탭 `#ffffff`/`#2a2a2a`) 복원 및 `cubic-bezier(0.16, 1, 0.3, 1)` 기반 Apple 스타일 전환(`170ms`/`210ms`)·스켈레톤·`prefers-reduced-motion` 정제.
  - `fi601Search` (`window.fi601Search`, `index.html`): 5분/60건 메모리 캐시, 로컬 기업 인덱스(`fi.library.v1` 관심기업·이력 포함), `180ms` 디바운스(제출 시 취소), 종목코드·기업명 정확 일치 우선 랭킹, 단조 증가 `seq` 기반 stale 응답 차단, 재무제표 조회(`/api/financials`) 완전 분리.
  - `tests/search-and-palette-v601.spec.js` 추가 및 `playwright.config.js` WebKit 포함(총 52건 CI 통합).
  - 버전 표시 `V60.1` 갱신 및 문서 6종 동기화(V60 무결성·V59 레이아웃·금융 계산·저장소 키·`cloud-config.js`·`README.md` 보존).
- **검증 결과 및 전후 성능 (모의 150ms `/api/search`, Chromium 1440×900)**:
  - `npm test` (Chromium + WebKit, PC·모바일): **52/52 PASS** (`1.3m`, JS/콘솔 오류 0건).
  - 검색 지연 전후 비교: 최초 검색 `471ms → 375ms` (`-20.4%`), 캐시 재검색 `223ms → 47.9ms` (`-78.5%`, 내부 캐시 `0ms`, API 호출 `2회 → 1회`, 1순위 결과 `삼성전자우` → `삼성전자`).
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - Supabase 서버 측 RLS 정책 및 Edge Function(`fi-api`) 설정은 저장소 외부 관리로 운영자 직접 점검 필요.
- **다음 재개 지점**:
  1. `feat/v60.1-palette-search-transitions` PR 검토, GitHub Actions CI(52건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정 및 운영자 Supabase 대시보드 점검 수행.

### 2026-12-04 | Antigravity | `feat/v61-arch-perf`
- **기준 커밋**: `main` (`1a7179f`, PR #5 병합 후) 기준 분기
- **완료 작업**:
  - `docs/ADR-001-no-build-modularization.md` 작성(무빌드 정적 파일 점진 분리 및 활성 페이지 지연 갱신, `fi13Script` 분리는 Phase 2 보류).
  - `styles/fi-theme.css`: `<body>` 내 5개 `<style>` 블록(`fi13css` → `fi39Design` → `fi42Buttons` → `fi59Design` → `fi601Theme`)을 원본 캐스케이드 순서대로 통합하여 `<head>` 단일 로드(`<body>` `<style>` 0개).
  - `scripts/fi-workspace.js`: `fi59Workspace` 외부화(`defer`) + 활성 페이지 지연 갱신(`window.fi61Perf`), 동일 HTML 쓰기 생략, 동일 그룹 서브바 버튼 재사용, 활성 페이지 범위 셀 스캔.
  - `scripts/fi-integrity.js`: `fi60Integrity` 무변경 외부화(`defer`).
  - `tests/perf-v61.spec.js` 추가 및 WebKit CI 포함(총 60건 CI 통합).
  - `index.html` 경량화(`2,571줄 833 KB` → `1,756줄 770 KB`), 버전 `V61.0` 및 문서 6종 동기화(V60.1 색상/UX·금융 계산·`fi601Search`·저장소 키·`cloud-config.js`·`README.md` 보존).
- **검증 결과 및 전후 성능 (3회 반복 중앙값)**:
  - `npm test` (Chromium + WebKit, PC·모바일): **60/60 PASS** (`1.4m`, JS/콘솔 오류 0건).
  - **Mobile WebKit (`390×844`)**: 초기 기동 `DCL/load` `1,216ms / 1,216ms` → **`893ms / 898ms`** (`-26.6%`).
  - **Desktop Chromium (`1440×900`)**: `DCL/load` `359ms / 378ms` → **`335ms / 347ms`** (`-6.7% / -8.2%`), `#demo` 렌더 완료 `45.5ms` → **`38.6ms`** (`-15.2%`), 5페이지 연속 전환 `72.8ms` → **`66.3ms`** (`-8.9%`).
  - **DOM `innerHTML` 쓰기**: 부트 `67회 (45,418 B)` → `66회 (45,146 B)`, `#demo` 로드 `55회 (42,066 B)` → `53회 (41,416 B)`(숨김 패널 갱신 생략).
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - Supabase 서버 측 RLS 정책 및 Edge Function(`fi-api`) 설정은 저장소 외부 관리로 운영자 직접 점검 필요.
  - `fi13Script`(`274 KB`) 지연 초기화·모듈 분리는 Phase 2(별도 승인 후) 대상.
- **다음 재개 지점**:
  1. `feat/v61-arch-perf` PR 검토, GitHub Actions CI(60건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정, 운영자 Supabase 점검 및 Phase 2(`fi13Script`) 진행 여부 결정.


### 2026-12-04 | Antigravity | `feat/v61.1-mobile-webkit-perf`
- **기준 커밋**: `main` (`0462037`, PR #6 병합 후) 기준 분기
- **완료 작업**:
  - `docs/ADR-002-v61-1-mobile-webkit-perf.md` 작성(Mobile WebKit 잔여 병목 프로파일링 근거 및 V61.1 최적화 의사결정 기록).
  - `index.html`: V1 레거시 모바일 가로 스트립 강제 리플로 제거, `fi13Script` 연구 UI 지연 초기화(`ensureFi13Ui`/`fi13ViewClean`/`f13LastProjHtml`), `fi39Navigation` 중복 `.fi39-nav-label` 제거·`.fi39-research-groups` 지연 초기화 및 `MutationObserver` → 위임 클릭 전환, 버전 `V61.1` 갱신.
  - `scripts/fi-workspace.js`: `void els[0].offsetWidth` 강제 리플로 제거, `headerMo` + 활성 페이지 전용 `pageMo` 생명주기 분리(`pagehide`/`pageshow` 정리, `window.fi61Perf.{disconnectObservers, reconnectObservers}`), 기동 중복 `scheduleRefresh()` 제거.
  - `styles/fi-theme.css`: `.tablewrap`, `.fi59-header-strip`, `.fi59-waterfall`, `#fi13Panel [data-f13view]`에 `contain: layout style` 적용(V60.1 팔레트·금융 계산·보고서 내보내기·저장소 키·Supabase 동기화·`cloud-config.js`·`README.md` 보존).
  - `tests/perf-v61.spec.js` V61.1 테스트 추가, `package.json`·`CHANGELOG.md`·`PROJECT_STATE.md`·`AI_HANDOFF.md` 동기화.
- **검증 결과 및 전후 성능 (5회 반복 중앙값)**:
  - Playwright CI (Chromium + WebKit, PC·모바일): **64/64 PASS** (JS 오류 0건, 가로 오버플로 0px).
  - **Mobile WebKit (`390×844`)**: `DCL/load` `208ms / 212ms` → **`123ms / 148ms`** (`-40.9% / -30.2%`), 초기 스크립트 `146ms` → **`70ms`** (`-52.1%`), 연구 전환 `69ms` → **`33ms`** (`-52.2%`), 가치평가 전환+DCF `110ms` → **`49ms`** (`-55.5%`).
  - **Mobile Chromium (`390×844`)**: `DCL/load` `336ms / 337ms` → **`247ms / 265ms`** (`-26.5% / -21.4%`), `fi13Script` 초기 실행 `24.1ms` → **`10.6ms`** (`-56.0%`).
- **미해결 사항 / 리스크**:
  - `main` 브랜치 보호 규칙 및 CI 필수 체크 미설정.
  - Supabase 서버 측 RLS 정책 및 Edge Function(`fi-api`) 설정은 저장소 외부 관리로 운영자 직접 점검 필요.
- **다음 재개 지점**:
  1. `feat/v61.1-mobile-webkit-perf` PR 검토, GitHub Actions CI(64건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정 및 운영자 Supabase 점검 수행.


### 2026-12-04 | Antigravity | `feat/v62-advanced-financial-analysis`
- **기준 커밋**: `main` (`cdf1bbd`, PR #7 병합 후) 기준 분기
- **완료 작업**:
  - `scripts/fi-advanced.js` (`window.fi62Advanced`, `defer`, 활성 페이지 지연 렌더):
    - Piotroski F-Score 9신호(결측 0점 보간 금지, 복수 통화·회계 경계 경고, 사용자 발행주식수/전기초 자산 선택 입력 및 출처 구분).
    - 확장 DCF 민감도(기존 `valModel` 재사용: EBIT 마진 × CAPEX 5×5, EBIT 마진 × 운전자본 5×5, 요인별 1-Way Tornado).
    - 감사 추적 가능 계산 분해(`FI_V62_AUDIT_BREAKDOWN_1` 표 및 JSON 내보내기) 및 시나리오 비교(Base 대비 Δ + 단독 요인 분해 + 상호작용 잔차).
  - `tests/fixtures/v62-advanced-validation.json`(BigInt 정확 유리수 독립 검산) 및 `tests/advanced-analysis-v62.spec.js` 추가, `playwright.config.js` WebKit 포함.
  - 버전 `V62.0` 및 문서(`AGENTS.md`, `PROJECT_STATE.md`, `CHANGELOG.md`, `AI_HANDOFF.md`) 동기화(V60.1 팔레트·V61.1 성능·금융 계산·저장소 키·Supabase 동기화·`cloud-config.js`·`README.md` 보존).
- **검증 결과**:
  - 표적 테스트(`tests/advanced-analysis-v62.spec.js`): **8/8 PASS** (`14.2s`).
  - 전체 Playwright CI(Chromium + WebKit, PC·모바일): **72/72 PASS** (`51.2s`, JS 오류 0건, 가로 오버플로 0px).
- **다음 재개 지점**:
  1. `feat/v62-advanced-financial-analysis` PR 검토, GitHub Actions CI(72건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정 및 운영자 Supabase 점검 수행.


### 2026-12-04 | Antigravity | `feat/v62.1-premium-design`
- **기준 커밋**: `main` (`d25a736`, PR #8 병합 후) 기준 분기
- **완료 작업**:
  - `styles/fi-theme.css`: V60.1 팔레트 및 V61.1 containment/성능을 보존한 Apple 스타일 금융 터미널 디자인 시스템(공유 표면/헤어라인/엘리베이션 토큰, 반투명 스티키 탑바, 스티키 테이블 헤더, 세그먼티드 탭, 팝오버 자동완성, `<dialog>`, 모바일 `>=44px` 터치 타겟 및 `prefers-reduced-motion`).
  - `scripts/fi-workspace.js`: 간결한 영문 그룹/하단탭/출처 라벨(한국어 설명·툴팁 병기), `combobox`/`listbox` ARIA 계약, `ArrowDown`/`ArrowUp`/`Enter`/`Escape` 및 `Ctrl/Cmd+K` 키보드 내비게이션, 선택 플래시 피드백.
  - `index.html`, `package.json`(`62.1.0`, `test:v621`), `playwright.config.js`, `tests/design-ux-v621.spec.js`, `tests/builtin-tests.spec.js`, `tests/browser-smoke.spec.js` 및 문서 동기화.
- **검증 결과**:
  - 표적 테스트(`design-ux-v621`, `ui-ux-v59`, `search-and-palette-v601`, `perf-v61`): **40/40 PASS** (`47.4s`).
  - 5개 뷰포트(`1440/1024/430/390/320px`) Chromium + WebKit 전후 감사: 전 40조합 오버플로 `0px`, 44px 미만 타겟 `overview/valuation/deep` `19/35/13 → 0`, Mobile WebKit `DCL/load` `122ms / 144ms` 유지.
  - 전체 Playwright CI(Chromium + WebKit, PC·모바일): **80/80 PASS** (`--workers=2`, `1.3m`, 오류 0건).
- **다음 재개 지점**:
  1. `feat/v62.1-premium-design` PR 검토, GitHub Actions CI(80건) 통과 확인 및 사용자 승인 후 병합.
  2. 병합 후 `main` 브랜치 보호 설정 및 운영자 Supabase 점검 수행.

### 2026-12-13 | Codex | test/fi-independent-quant
- **기준 커밋**: 0a195e2 → 독립 검증 PR 작업 브랜치
- **완료 작업**: tests/independent-quant-final-assurance-v721.spec.js 추가. 금융 엔진과 운영 설정 변경 없음.
- **검증 결과**: Chromium/WebKit PC·모바일 8건 통과, DART 결측 연도 4건 예상 실패. 실서비스 미검증.
- **재개 지점**: 승인 후 fi-accounting-v701.js에서 null·공백을 숫자 변환 전에 분리하고 예상 실패 표시 제거. Final Freeze 유지.

### 2026-12-13 | Codex | test/fi-independent-quant | PR #44 후속 수정
- **기준 커밋**: 4b38bf6 → PR #44 후속 커밋
- **완료 작업**: 승인된 DART 연도 정규화와 공시 비교·분기·TTM 결측 검사 수정. 예상 실패 제거. 다른 금융 모형 변경 없음.
- **검증 결과**: independent-quant, accounting-normalization-v701, builtin-tests 로컬 30건 통과. 실서비스 미검증.
- **재개 지점**: PR #44 최신 CI 확인 후 사용자 병합 승인 대기. Final Freeze 유지.

### 2026-12-16 | Antigravity | `feat/v73-ai-disclosure-intelligence`
- **기준 커밋**: `d25cae3` (`main`, PR #44 병합 후) 기준 분기
- **완료 작업**:
  - `gmlwo3349-bit/fi-dart-bridge` 읽기 전용 검토(`app.py`: Python stdlib 비공개 DART 브리지, `Bearer $FI_BRIDGE_TOKEN`, CORS/JWT 없음) 후 어댑터 기반 V73.0 Phase 1 구현.
  - 서버 참조 프록시([supabase/functions/fi-api/ai-disclosure-proxy.ts](supabase/functions/fi-api/ai-disclosure-proxy.ts), [index.ts](supabase/functions/fi-api/index.ts)): `gemini-3.5-flash-lite` 기본 고정(`3.1-flash-lite` 비교 전용·종료일 `2027-05-07` 명시), 클라이언트 임의 텍스트 차단(`CLIENT_TEXT_FORBIDDEN`), 5차원(금액·단위·부호·기간·연결/별도) Fail-Closed 검증, 인용 일치 vs 의미적 근거 분리, `coverageManifest` 누락 경고, 월 ₩3,000 원자적 예산 예약·동시성·재시도·추론 토큰 정산, 모델/프롬프트/스키마/원문해시/계정 격리 캐시, Prompt Injection 논스 격리.
  - 클라이언트 모듈([scripts/fi-ai-disclosure-v73.js](scripts/fi-ai-disclosure-v73.js)), 최소 스타일([styles/fi-theme.css](styles/fi-theme.css)), `index.html` 단일 `<script defer>` 추가(V72.2 타이틀/디자인·기존 금융 엔진·인증·저장소·동기화·PI/CPA 무변경), Audit/FDD/Research 읽기 전용 후보 어댑터.
  - 합성 Mock API·반례 테스트 스위트([tests/ai-disclosure-v73.spec.js](tests/ai-disclosure-v73.spec.js), [tests/fixtures/v73-ai-disclosure-mock.json](tests/fixtures/v73-ai-disclosure-mock.json), [playwright.config.js](playwright.config.js) WebKit 등록) 및 문서([docs/AI_DISCLOSURE_INTELLIGENCE_V73.md](docs/AI_DISCLOSURE_INTELLIGENCE_V73.md)).
- **검증 결과**:
  - 전체 Playwright CI (Chromium + WebKit, PC·모바일) 및 정적 보안 스캔(노출 키 0건) 통과(세부 결과 PR 본문 참조).
  - **합성 Mock 계약 검증(`SYNTHETIC_MOCK_CONTRACT`)에 한정 — 실제 Gemini 호출·Secrets·운영 DB·JYP 실공시 정확도 평가(`UNVERIFIED_PENDING_PHASE_3_APPROVAL`) 미수행.**
- **미해결 사항 / 리스크**:
  - `fi-dart-bridge` `list.json`/`document.xml` 확장, `fi-api` 배포, `GEMINI_API_KEY` Secret 설정은 Phase 2 별도 승인 대상.
  - JYP 등 실제 공개 공시 원문 기준 추출 정확도·누락·환각·비용·지연 실측은 Phase 3 별도 승인 대상.
- **다음 재개 지점**:
  1. `feat/v73-ai-disclosure-intelligence` PR 검토 및 GitHub Actions CI 통과 확인 후 사용자 병합 승인 대기.
  2. 병합 승인 후 Phase 2(서버 브리지·Secret 구성) 및 Phase 3(JYP 골든 벤치마크) 착수 여부 별도 승인 요청.
