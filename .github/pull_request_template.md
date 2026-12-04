## 변경 요약 (Summary)
<!-- 무엇을 왜 변경했는지 간결하게 작성하세요. -->

- 기준 브랜치 / 커밋: `main` (`<commit-sha>`)
- 변경 유형:
  - [ ] 문서 / 거버넌스 (`docs`)
  - [ ] 기능 추가 (`feat`)
  - [ ] 버그 수정 (`fix`)
  - [ ] 리팩터링 / 테스트 (`refactor` / `test`)
  - [ ] 보안 / 설정 (`security` / `chore`)

---

## 범위 및 호환성 체크리스트 (필수)
> 상세 규칙은 [AGENTS.md](../AGENTS.md) 및 [SECURITY.md](../SECURITY.md) 참조.

- [ ] 승인된 작업 범위 외 파일(특히 `index.html`, `cloud-config.js`)을 임의로 수정하지 않았음
- [ ] V57.0 기존 기능·`localStorage` 키·Supabase 동기화(`fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`) 호환성 유지 확인
- [ ] 실제 기업 분석 자료, 개인 데이터, JSON/CSV 백업 파일, 비밀키/`service_role` 키 미포함 확인 (`git diff --cached`)
- [ ] 미구현 기능이나 확인되지 않은 과거 이력을 사실처럼 추정 기재하지 않았음

---

## 금융·회계 검증 체크리스트 (계산·UI 변경 시 필수 / 문서 전용 PR은 N/A 표기)
> 8대 검증 원칙은 [AGENTS.md](../AGENTS.md) 2장 참조.

- [ ] **해당 없음 (문서 전용 PR — 금융 계산 및 UI 코드 미변경)**
- [ ] 재무제표 정합성·회계 수치 대사·결측 보간 금지 원칙 확인
- [ ] DCF · FCFF · WACC · Terminal Value · 지분가치 브릿지 · 가정 제약(`WACC > g ≥ 0`, `ROIC > g` 등) 확인
- [ ] 재무비율 · Altman Z-Score(`Z`/`Z′`/`Z″`) · Beneish M-Score · 민감도 분석(5×5) 확인
- [ ] 모의감사·위험평가 후보/확정 분리 및 학습·참고용 한계 문구 보존 확인
- [ ] 원본 데이터·추정치·사용자 입력·분석 결과 구분 및 출처/접수번호 재현성 확인
- [ ] 내장 테스트 실행 완료: `f13Test` / `x50RunAll` (17개 모듈) / `v57Tests` (결과 요약 기재)
- [ ] 변경된 수식에 대한 독립 수기 검산 수행 (검산 사례 기재)

### 검증 결과 메모
<!-- 실행한 명령, 테스트 통과 수, 수기 검산 결과 또는 N/A 사유를 기록하세요. -->

---

## 배포 및 인수인계 체크리스트
- [ ] GitHub Pages(`main` 브랜치 `/` 자동 배포) 영향 여부 확인 완료
- [ ] 필요 시 `PROJECT_STATE.md`, `CHANGELOG.md`, `AI_HANDOFF.md` 동기화 완료
- [ ] **사용자 명시 승인 전 병합 금지 준수**

---

## 미해결 사항 / 후속 작업
<!-- 남은 리스크나 다음 PR에서 다룰 항목이 있으면 기재하세요. -->
