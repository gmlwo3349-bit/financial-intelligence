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
| 운영 기준 버전 | **V57.0** (`<title>FINANCIAL INTELLIGENCE · V57.0</title>`) |
| `main` 최신 커밋 | `ea65f28` (2026-11-29) |
| 활성 작업 브랜치 | `docs/ai-handoff-system` (`ea65f28` 기준 분기, 문서 체계 구축 PR) |
| 배포 환경 | GitHub Pages 활성 (`https://gmlwo3349-bit.github.io/financial-intelligence/`, `main` 브랜치 `/` 자동 빌드) |
| GitHub Actions | `pages-build-deployment` 1개 활성 (테스트/린트 CI 워크플로 **미구현**) |
| 브랜치 보호 규칙 | `main` `protected: false`, Rulesets `[]` (**미설정**) |

### 저장소 파일 구성
- 애플리케이션/기존 파일 (이번 PR 미수정):
  - `README.md` (3줄 개요)
  - `index.html` (1,792줄, 약 779 KB, V57.0 단일 파일 SPA)
  - `cloud-config.js` (Supabase URL 및 `sb_publishable_` 키)
- 인수인계·거버넌스 파일 (`docs/ai-handoff-system`에서 추가):
  - `AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.gitignore`

---

## 2. 구현 현황 vs 미구현 현황 요약

세부 엔진 구조는 [ARCHITECTURE.md](ARCHITECTURE.md), 검증 원칙은 [AGENTS.md](AGENTS.md) 참조.

| 영역 | 상태 | 확인된 범위 / 비고 |
| --- | :---: | --- |
| 재무분석·공시 조회 (14개 페이지) | 구현됨 | `overview`, `statements`, `common`, `trend`, `quarter`, `compare`, `peers`, `deep`, `market`, `report`, `library` 등 |
| 기본 DCF · WACC · 민감도 · 상대가치 | 구현됨 | `valModel`, `vWacc`, 5×5 민감도(`WACC ±1%p`, `g ±1%p`), PER/PBR/EV/EBITDA, 시나리오 비교 |
| 고급 DCF · DDM/FCFE/PBR · SOTP · 독립 검산 | 구현됨 | `zwacc`, `zdcf`(3/5/7/10년), `zfinancial`, `zsotpCalc`, V44 부문 연계, `qa42CompareDcf` |
| Altman Z-Score / Beneish M-Score | 구현됨 | Altman `Z`/`Z′`/`Z″`(결측 보간 금지, 금융업 제외), Beneish 8변수(`bs`/현금흐름 변형) |
| **Piotroski F-Score** | **미구현** | `index.html` 내 관련 구현 없음 |
| 모의감사 · 위험평가 · 표본 · 왜곡표시(V13–V57) | 구현됨 | `f15`~`f22`, `sampling56`, `v54Model`(후보/확정 분리), AI 리뷰 패킷 검증(`x50Verify`) |
| Supabase 인증 · 동기화 · Edge Function 호출 | 구현됨 | `fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`, JSON 백업/복원 |
| 브라우저 내장 자체 테스트 | 구현됨 | `f13Test`(`tests`), `x50RunAll`(17개 모듈), `v57Tests` (로컬·합성 데이터 한정) |
| **CI/CD 자동 테스트 (GitHub Actions)** | **미구현** | PR 시 자동 실행되는 단위/E2E 회귀 테스트 없음 |
| **실서비스(DART/Supabase) 자동 통합 테스트** | **미구현** | UI 내 `x50RunAll`에서도 "실서비스 미검증" 명시 |
| **모듈화 번들러/빌드 파이프라인** | **미구현** | 단일 `index.html` 무빌드 정적 배포 구조 |
| **백엔드 소스(Edge Function/RLS/로컬 Python 서버)** | **저장소 미포함** | 외부(Supabase 프로젝트 및 별도 환경) 관리 |

---

## 3. 미해결 사항 및 리스크 (Open Issues)

1. **`main` 브랜치 보호 미설정 (높음)**: `main` 푸시 시 GitHub Pages 운영 사이트에 즉시 반영되므로, GitHub Settings에서 PR 필수 및 직접 푸시 차단 설정이 필요함.
2. **단일 파일(`index.html`, 779 KB) 유지보수 리스크 (높음)**: 모든 CSS·HTML·JS 레이어(V6.4~V57.0)가 한 파일에 밀집되어 회귀 및 충돌 위험이 큼.
3. **자동 회귀 테스트 부재 (중간)**: `f13Test`·`x50RunAll`·`v57Tests`가 브라우저 수동 실행에만 의존하며 PR 단계에서 자동 검증되지 않음.
4. **외부 백엔드 설정 비가시성 (중간)**: `functions/v1/fi-api` 구현, `fi_workspace`/`fi_research_workspace_v41` RLS 정책, 로컬 Python 서버 코드가 저장소에 없어 코드 리뷰만으로 서버 보안을 완전 검증할 수 없음([SECURITY.md](SECURITY.md) 참조).
5. **과거 Git 이력 제한 (낮음)**: 로컬 클론이 shallow(50커밋)이며 과거 커밋이 웹 삭제/재업로드 패턴으로 남아 있어 `V9.3.1` 이전 및 일부 중간 버전의 줄 단위 변경 이력을 Git에서 직접 추적할 수 없음.

---

## 4. 다음 세션 재개 지점 (Resume Point)

1. **현재 PR 검토 및 승인 대기**: `docs/ai-handoff-system` PR의 문서 9종 검토 → 사용자 승인 후 `main` 병합.
2. **병합 직후 권장 조치**:
   - GitHub 저장소 설정에서 `main` 브랜치 보호 규칙(PR 필수) 활성화.
   - [MASTER_PLAN.md](MASTER_PLAN.md) Phase 1(기존 `f13Test`/`x50RunAll`/`v57Tests`를 헤드리스 브라우저 CI로 연결하는 방안) 착수 여부 사용자 확인.
3. **금지 유지**: 사용자 승인 전까지 `index.html`, `cloud-config.js` 코드 수정 및 PR 병합 금지.
