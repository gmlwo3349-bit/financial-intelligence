# CHANGELOG.md — 검증 가능한 버전 변경 이력

본 문서는 Git 커밋 이력과 저장소 코드에서 **직접 검증 가능한 사실만** 기록합니다.
확인되지 않은 과거 개발 이력이나 커밋 메시지에 없는 세부 변경 내역은 추정하여 작성하지 않습니다.

---

## 기록 범위 및 한계 (Verifiability Notice)
- 현재 로컬 저장소는 shallow clone(최근 50커밋, `2026-11-26` ~ `2026-11-29`) 상태이며, 기존 이력은 GitHub 웹 인터페이스의 파일 삭제 → 업로드(`Add files via upload`) → 이름 변경(`Rename index (N).html to index.html`) 패턴으로 누적되었다.
- 따라서 `V9.3.1` 이전 이력과 중간 버전(`V11~V12`, `V18~V19`, `V22~V37`, `V40`, `V43~V45`, `V47~V49`, `V51~V56` 등)의 개별 커밋별 변경 내역은 Git에서 직접 확인할 수 없으며 추정하지 않는다.

---

## [Unreleased] — `docs/ai-handoff-system` (2026-12-03, `ea65f28` 기준 분기)

### Added
- AI 인수인계 및 거버넌스 문서 체계 구축 (금융 계산·UI 코드 및 `index.html`·`cloud-config.js`·`README.md` 미변경):
  - `AGENTS.md`: 공통 개발 규칙 및 8대 금융·회계 검증 기준
  - `AI_HANDOFF.md`: AI 서비스 간 세션 인수인계 절차 및 초기 로그
  - `MASTER_PLAN.md`: 단계별 향후 개발 로드맵
  - `PROJECT_STATE.md`: V57.0 기준 스냅샷, 구현/미구현 현황, 미해결 사항, 재개 지점
  - `ARCHITECTURE.md`: 14개 페이지, 핵심 계산 엔진 맵, 저장소·Supabase 데이터 흐름
  - `SECURITY.md`: 공개 저장소·Supabase·`cloud-config.js`·개인 데이터 보호 기준
  - `CHANGELOG.md`: 검증 가능한 버전 변경 이력
  - `.github/pull_request_template.md`: PR 변경 및 금융·보안 검증 체크리스트
  - `.gitignore`: 비밀키·개인 데이터·백업·내보내기 파일 보호 규칙

---

## [V57.0] — 2026-11-29 (`ea65f28`)

- **Git 확인 커밋**: `db4bf68` (`Delete index.html`) → `ea65f28` (`Add files via upload`)
- **검증된 코드 기준 상태 (`index.html` 1,792줄, 약 779 KB)**:
  - `<title>FINANCIAL INTELLIGENCE · V57.0</title>`
  - V53–V57 주석 및 구현 확인: 범위 지정 검토(scoped review), 후보/확정 왜곡표시 분리(`v54Model`, `BigInt` 집계), 안전 워크플로(`workflow55`), 계층화 표본 선정(`sampling56`), 상세 보고 및 `v57Tests`.
  - 기존 모듈 포함 확인: 14개 페이지 및 `V39` 내비게이션(`fi39Navigation`), 기본/고급 DCF·WACC·SOTP·V44 부문 연계(`s44Scope`/`s44Resolve`), Altman Z-Score(`Z`/`Z′`/`Z″`), Beneish M-Score, 모의감사(`f15`~`f22`), AI 리뷰 검증 및 17개 테스트 묶음(`x50All`/`x50RunAll`), Supabase 동기화(`fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`).

---

## Git 커밋에서 `<title>` 태그로 검증된 과거 버전 전환 이력 (2026-11-26 ~ 2026-11-27)

아래 표는 Git 커밋의 `index.html` `<title>` 값과 커밋 날짜·해시로 직접 확인된 버전 전환만 수록합니다. 각 버전의 상세 변경점은 커밋 메시지가 일괄 업로드 형식이므로 추정 기재하지 않습니다.

| 버전 (`<title>`) | 확인 커밋 | 날짜 | 커밋 메시지 |
| --- | --- | --- | --- |
| `V50.0` | `8568f8c` | 2026-11-27 | `Rename index (17).html to index.html` |
| `V46.0` | `a4d82b6` | 2026-11-27 | `Rename index (16).html to index.html` |
| `V42.1` | `bf0db73` | 2026-11-27 | `Rename index (15).html to index.html` |
| `V42.0` | `f5a9c8b` | 2026-11-27 | `Rename index (14).html to index.html` |
| `V41.0` | `eeef11c` | 2026-11-27 | `Rename index (9).html to index.html` |
| `V39.0` | `23b1b1b` | 2026-11-27 | `Rename index (8).html to index.html` |
| `V38.0` | `1908448` | 2026-11-27 | `Rename index (7).html to index.html` |
| `V21.0` | `df32b9b` | 2026-11-27 | `Rename index (6).html to index.html` |
| `V20.0` | `a1a907f` | 2026-11-27 | `Rename index (5).html to index.html` |
| `V17.0` | `534c0fd` | 2026-11-27 | `Rename index (4).html to index.html` |
| `V16.0` | `2c1cd57` | 2026-11-27 | `Rename index (3).html to index.html` |
| `V15.0` | `a011c5f` | 2026-11-27 | `Rename index (2).html to index.html` |
| `V14.0` | `3ab89a4` | 2026-11-27 | `Rename index (1).html to index.html` |
| `V13.0` | `a81fe59` | 2026-11-27 | `Add files via upload` |
| `V10.0` | `a4faa32` / `bfaf9c7` | 2026-11-26 | `Rename index (12)/(11).html to index.html` |
| `V9.3.1` | `b0d0659` | 2026-11-26 | `Rename index (10).html to index.html` |

- `V9.3.1` 이전 이력: 현재 로컬 shallow clone 범위 밖으로 미확인(추정 금지).
