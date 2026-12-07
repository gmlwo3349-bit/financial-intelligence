# V72.1 Final Freeze & Owner Verification Checklist (FI–PI Interoperability)

본 문서는 `FINANCIAL INTELLIGENCE · V72.1` (`main` `17ea314`, PR #39 병합 및 GitHub Pages 배포 완료) 기준 **최종 기능 동결(Final Freeze)**, **소유자 수동 운영 점검 체크리스트**, 그리고 **Portfolio Intelligence(PI) V9.0.1 / 예정 V9.0.2 간 `fi_pi.research_bridge.v1` 상호운용성 검증 기준**을 기록합니다.

- 현재 상태 요약: [PROJECT_STATE.md](../PROJECT_STATE.md)
- 보안·RLS·Edge Function 기준: [SECURITY.md](../SECURITY.md)
- 브랜치 보호·운영 체크리스트: [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)
- 크로스-저장소 계약 픽스처: [v72-fi-pi-bridge-golden.json](../tests/fixtures/v72-fi-pi-bridge-golden.json)

---

## 1. V72.1 동결 기준선 (Verified Baseline)

| 항목 | 검증 결과 |
| --- | --- |
| 동결 기준선 | `V72.1` (`main` `17ea314`, PR #39 병합 완료) |
| 공식 CI (`Financial Validation CI`) | Chromium + WebKit, PC + Mobile **352/352 PASS** (`f13Test` 11/11, `x50RunAll` 231/231, `v57Tests` 9/9 포함) |
| GitHub Pages 실배포 | `pages-build-deployment` (`47937772837`) **SUCCESS** · 라이브 `<title>FINANCIAL INTELLIGENCE · V72.1</title>` 확인 |
| 동결 정책 | **신규 기능 개발·UI 개편·인프라/DB/Secret 변경 중단**. 중대한 결함·회계/계산 오류·보안 취약점·데이터 무결성 버그에 한해 최소 범위(Surgical) PR만 허용 |

---

## 2. FI–PI 상호운용성 및 Python 3.12 / 3.14 / 3.15 해시 정합성 (`fi_pi.research_bridge.v1`)

- **PI 측 기준 상태 (읽기 전용 확인)**: `gmlwo3349-bit/portfolio-intelligence` `main` 최신 병합은 `V9.0.1` (PR #48, `V9.0.2` 미병합). `portfolio/research_data.py` (`validate_fi_bridge_envelope`, 정확히 16개 키, `FORBIDDEN_BRIDGE_KEYS`) 및 `portfolio/monitoring.py` (`encode`: `json.dumps(v, ensure_ascii=False, sort_keys=True, allow_nan=False).encode()`)를 기준으로 계약 정합성 확인.
- **실측 교차 검증 결과 ([v72-fi-pi-bridge-golden.json](../tests/fixtures/v72-fi-pi-bridge-golden.json) + 엣지 케이스)**:
  - **JavaScript (`window.fi72PiBridge.canonicalPythonJson`) ↔ Python `3.12.10` ↔ Python `3.15.2`**:
    - `us_aapl` (`US`/`USD`/`XNYS`, `payload_sha256`: `912e65eb882a86bfa3145169728003c7d4fb1665dee39c46daf051654a24d08e`): **일치 (True)**
    - `kr_samsung` (`KR`/`KRW`/`XKRX`, `payload_sha256`: `927716bd9fef15769193a86260d22f1eec69faf747f09f5dfce1f94a87cb3539`): **일치 (True)**
    - 엣지 케이스 (`{"metric": 1.23}`, 한글/라틴/이모지 유니코드, `-0.0`, `1e-5`, `1e-7`, 대정수, 고정밀 부동소수, 보조평면 코드포인트 키 정렬 `U+FF01 < 📊`): **전 항목 일치 (True)**
  - **Python `3.14` 상태 (미설치 · 소유자/PI CI 확인 대상)**: 로컬 환경에는 Python 3.12.10 및 3.15.2만 설치되어 Python 3.14 실실행은 **미검증(Unverified)**입니다. CPython 표준 라이브러리 `json.dumps` 사양은 동일하나, PI V9.0.2가 Python 3.14 런타임을 사용할 경우 아래 명령으로 PI 저장소 CI에서 교차 검증하세요:
    ```bash
    python3.14 -c "import json, hashlib; from portfolio.research_data import validate_fi_bridge_envelope; g=json.load(open('v72-fi-pi-bridge-golden.json', encoding='utf-8')); [validate_fi_bridge_envelope(e) for e in g['envelopes'].values()]; print('PI_V902_COMPAT_OK')"
    ```
- **상호운용 경계 원칙**: 읽기 전용 JSON 파일 익스포트/임포트 전용, `research_only: true`, `trading_execution_allowed: false`, 공용 DB 미사용, 자동매매 금지, 자격증명/PII 키 차단.

---

## 3. 소유자 최종 수동 검증 체크리스트 (Unverified Live Checks)

아래 항목은 저장소 외부 대시보드·인증 세션·실기기가 필요하여 자동 CI에서 검증할 수 없으며, 소유자가 직접 확인해야 합니다(코드·운영 설정·Secret 변경 없음).

1. **GitHub `main` 브랜치 보호 규칙**
   - [ ] `Settings → Branches`에서 `main`에 PR 필수, 직접 푸시 차단, `Playwright Financial & UI/UX Validation (Chromium + WebKit, PC + Mobile)` 필수 체크 설정 여부 확인 ([BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)).
2. **인증 세션 기반 실서비스 DART & SEC 프록시 왕복**
   - [ ] 라이브 사이트(`https://gmlwo3349-bit.github.io/financial-intelligence/`) 로그인 후 실제 Open DART 기업 조회(예: 삼성전자 `00126380` 연결 사업보고서) 및 5개년 추세 정상 동작 확인.
   - [ ] 로그인 상태에서 SEC EDGAR 검색·선택(AAPL, MSFT, GOOGL, JPM) → `fi-api-sec` 응답·정규화·V71.0 전체 FI 엔진 반영·샘플 미오염 확인.
3. **운영 Supabase PostgreSQL RLS & Edge Function 보안**
   - [ ] `fi_workspace`, `fi_research_workspace_v41` 테이블의 `pg_tables.rowsecurity = true` 및 `auth.uid() = user_id` SELECT/INSERT/UPDATE/DELETE 정책, 타 계정 교차 접근 차단, `anon` 쓰기 차단 확인([SECURITY.md](../SECURITY.md)).
   - [ ] `functions/v1/fi-api` 및 `functions/v1/fi-api-sec`의 JWT 인증(`401`), CORS 허용 오리진 제한, 서버 측 Rate Limit(`429`), Open DART API Key Secret 격리 상태 확인(본 작업에서 Secret 로테이션 미수행).
4. **PI V9.0.2 실파일 왕복 & Python 3.14 확인**
   - [ ] FI V72.1에서 익스포트한 `fi_pi.research_bridge.v1` JSON 파일을 PI V9.0.2 `validate_fi_bridge_envelope()`에 임포트하여 16개 키·SHA-256·`trading_execution_allowed: false` 통과 확인(Python 3.12/3.14).
5. **실기기 iOS 홈 화면 PWA 아이콘**
   - [ ] 실제 iPhone Safari에서 `홈 화면에 추가` 재등록 시 모노크롬 `"FI"` 아이콘(`apple-touch-icon-v2-180.png?v=72.1`) 및 모바일 내비게이션 드로어 정상 표시 확인.
