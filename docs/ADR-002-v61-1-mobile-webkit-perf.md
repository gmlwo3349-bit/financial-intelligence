# ADR-002: V61.1 Mobile WebKit 병목 제거, 연구 지연 초기화 및 옵저버 생명주기 관리

- **상태**: 구현 완료 (`feat/v61.1-mobile-webkit-perf`, PR 검토 대기, 2026-12-04)
- **기준선**: `FINANCIAL INTELLIGENCE · V61.0` (`main` `0462037`)
- **선행 ADR**: [ADR-001](ADR-001-no-build-modularization.md)

---

## 1. 프로파일링으로 확인된 잔여 병목 (Verified Bottlenecks)

`V61.0` (`0462037`) 기준 5회 반복 중앙값 및 스크립트·옵저버 분해 프로파일링(Mobile WebKit `390×844` · Mobile Chromium `390×844`)에서 다음 4가지 실제 병목이 확인되었다.

1. **모바일 페이지 전환·초기 기동 강제 동기 리플로(Forced Synchronous Layout)**:
   - `index.html`의 레거시 V1 모바일 가로 스트립 스크롤 코드(`show()` 내 `current.offsetLeft - strip.offsetLeft - (strip.clientWidth - current.offsetWidth)/2`)가 패널 `hidden` 토글 직후 실행되어 Mobile WebKit 초기 기동에서 단독 **`56ms`**(전체 스크립트 `146ms`의 38%) 및 매 페이지 전환 시 강제 레이아웃을 유발했다(V59 이후 `.sidebar`는 세로 드로어로 해당 코드는 실효 없음).
   - `scripts/fi-workspace.js`의 `syncNavUi()`에서도 매 페이지 진입 및 초기 로드마다 `void els[0].offsetWidth`로 강제 동기 리플로를 추가 유발했다.
2. **숨겨진 연구 패널(`#fi13Panel`, 1,428 노드)의 초기 DOM 변이 및 중복 초기화**:
   - 초기 화면이 `overview`임에도 `fi13Script`가 파싱 시점에 10개 `*Clear()` 호출(`f14Clear`~`f22Clear`, `zclear`)과 `<select>` `innerHTML` 채우기(`f13WPType`, `f14WP`, `v55Assertion`)를 즉시 수행했다(`fi13Script` 초기 실행 WebKit `18ms` / Chromium `24.1ms`).
   - `fi39Navigation`이 `.fi39-nav-label`을 생성해 사이드바를 재배치하면 직후 `fi-workspace.js`가 즉시 제거·재배치하는 중복 DOM 변이가 발생했고, `#fi13Panel .f13-tabs` 그룹 래퍼 생성 및 영구 `MutationObserver` 등록도 초기 로드에 즉시 실행되었다.
3. **옵저버 생명주기 부재 및 초기 이중 플러시**:
   - `scripts/fi-workspace.js`가 12개 대상에 영구 `subtree:true` `MutationObserver`를 상시 유지하며 `pagehide` 해제 없이 동작했고, 클라우드 상태 변경만으로도 전체 페이지 `dirty` 및 `cellsCleanPages`를 무효화했다. 또한 기동 시 `syncNavUi()` 직후 `scheduleRefresh()`를 중복 호출했다.
4. **모바일 WebKit 레이아웃 격리 부재**:
   - 대형 테이블·워터폴·연구 뷰 컨테이너(`.tablewrap`, `.fi59-header-strip`, `.fi59-waterfall`, `#fi13Panel [data-f13view]`)에 CSS containment가 없어 국소 DOM 갱신이 형제 요소 레이아웃 계산으로 전파되었다.

---

## 2. 결정 사항 (V61.1 적용 범위)

1. **강제 동기 리플로 제거**:
   - `index.html` `show()`의 불필요한 V1 모바일 가로 스트립 `offsetLeft`/`clientWidth`/`offsetWidth` 읽기 제거.
   - `scripts/fi-workspace.js` `syncNavUi()`에서 `void els[0].offsetWidth` 제거; 초기 로드는 애니메이션 없이 상태만 기록하고, 페이지 전환 시 이전 페이지 클래스 정리 + `animationend` `{once:true}` 정리로 무리플로 GPU 전환 유지(`stats.forcedReflowAvoided` 계측).
2. **연구 UI 지연 초기화 (`ensureFi13Ui` + `fi61InitResearchTabs`)**:
   - 계산 엔진·이벤트 핸들러·자체 테스트 전역(`window.fi*Test`, `window.fi50*`, `window.fi57Test`)은 즉시 등록을 유지하되, `#fi13Panel`의 `<select>` 옵션 채우기와 10개 모듈 초기 `clearView()`는 최초 연구 탭 진입(또는 `open`/`capture`/`renderAll` 호출) 시 1회만 실행하도록 지연(`fi13UiReady`, `fi13ViewClean`, `f13LastProjHtml` 중복 쓰기 방지).
   - `fi39Navigation`의 중복 `.fi39-nav-label` 생성 제거 및 `.fi39-research-groups` 지연 초기화 + `MutationObserver` → 위임 `click` 리스너(`queueMicrotask(sync)`) 대체.
3. **활성 페이지 범위 옵저버 생명주기 (`headerMo` + `pageMo`)**:
   - 상시 가시 헤더(`title`, `ovKpis`, `fiCloudStatus`, `fiCloudMode`)는 `headerMo`로 경량 분리(클라우드 상태 변경 시 `dirty.header`만 갱신).
   - 페이지 전용 대상(`valuation`, `research`, `auditRisk`)은 `pageMo`가 **현재 활성 페이지일 때만** 관찰하고 이탈 시 `disconnect()`(진입 시 재바인딩 및 `dirty` 보장). `pagehide`/`pageshow` 생명주기 정리 및 `window.fi61Perf.{disconnectObservers, reconnectObservers}` 제공.
   - 기동 시 중복 `scheduleRefresh()` 호출 제거.
4. **안전 CSS Containment (`styles/fi-theme.css`)**:
   - `.tablewrap`, `.fi59-header-strip`, `.fi59-waterfall`, `#fi13Panel [data-f13view]`에 `contain: layout style` 적용(색상·오버플로·스티키 헤더 무영향).

---

## 3. 실측 전후 성능 비교 (5회 반복 중앙값, V61.0 `0462037` vs V61.1)

| 환경 / 지표 | V61.0 (Before) | V61.1 (After) | 변화 |
| --- | ---: | ---: | ---: |
| **Mobile WebKit (`390×844`)** `DCL` / `load` | `208ms` / `212ms` | **`123ms` / `148ms`** | **`-40.9%` / `-30.2%`** |
| **Mobile WebKit** `domInteractive` | `198ms` | **`119ms`** | **`-39.9%`** |
| **Mobile WebKit** 초기 스크립트 합계 (`inline_2`) | `146ms` (`56ms`) | **`70ms` (`2ms`)** | **`-52.1%` (`-96.4%`)** |
| **Mobile WebKit** `#demo` 동기 처리 / 완료 | `34ms` / `258ms` | **`16ms` / `229ms`** | **`-52.9%` / `-11.2%`** |
| **Mobile WebKit** 연구 탭 전환 (`resMs` / `clickMs`) | `69ms` / `14ms` | **`33ms` / `3ms`** | **`-52.2%` / `-78.6%`** |
| **Mobile WebKit** 가치평가 전환+DCF (`valMs` / `navMs`) | `110ms` / `31ms` | **`49ms` / `1ms`** | **`-55.5%` / `-96.8%`** |
| **Desktop WebKit (`1440×900`)** `DCL` / `load` | `238ms` / `242ms` | **`117ms` / `138ms`** | **`-50.8%` / `-43.0%`** |
| **Mobile Chromium (`390×844`)** `DCL` / `load` | `336ms` / `337ms` | **`247ms` / `265ms`** | **`-26.5%` / `-21.4%`** |
| **Mobile Chromium** `fi13Script` 초기 실행 | `24.1ms` | **`10.6ms`** | **`-56.0%`** |
| **초기 DOM 노드** (전체 / `#fi13Panel`) | `3,793` / `1,428` | **`3,746` / `1,381`** | `-47` 노드 지연 |

---

## 4. 보존된 불변 계약 (Invariants)

- 금융 계산 로직(DCF·WACC·SOTP·Altman·Beneish·모의감사), 보고서 내보내기(TXT/HTML/JSON), V60.1 차콜/뉴트럴 팔레트, `localStorage` 키 체계, Supabase 동기화, `cloud-config.js`, `README.md` 100% 보존.
- Playwright CI(Desktop/Mobile Chromium + WebKit) **64/64 PASS** (신규 V61.1 지연 초기화·옵저버 생명주기 테스트 포함, JS 오류 0건, 가로 오버플로 0px).
