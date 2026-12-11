/* Preview-only: clean known feature headings, never edit technical version metadata. */
(() => {
  'use strict';
  const labels = new Map([
    ['연구 프로젝트 V72.1.1','연구 프로젝트'],
    ['V51 · 선택 복구 및 저장 상태','선택 복구 및 저장 상태'],
    ['V52 · 감사 추적 (Audit Trail)','감사 추적 (Audit Trail)'],
    ['감사 발견사항 및 중요성 · V23','감사 발견사항 및 중요성'],
    ['왜곡표시 영향 및 질적 중요성 (V45)','왜곡표시 영향 및 질적 중요성'],
    ['감사조서 초안 및 진행·검토 · V24–26','감사조서 초안 및 진행·검토'],
    ['가치평가 고도화 · V27–31','가치평가 고도화'],
    ['다년도 공시 조회 · 정상화 참고치 (V43)','다년도 공시 조회 · 정상화 참고치'],
    ['시나리오·역산 DCF·상대가치 · V34–36','시나리오·역산 DCF·상대가치'],
    ['금융기업 가치평가 및 SOTP · V32–33','금융기업 가치평가 및 SOTP'],
    ['저장된 부문 가치 연결 (V44)','저장된 부문 가치 연결'],
    ['가치평가 보고서 및 검증 · V37–38','가치평가 보고서 및 검증'],
    ['V53 · 범위별 재검산 및 AI 교차검증 2.0','범위별 재검산 및 AI 교차검증'],
    ['V54 · 왜곡표시 후보 및 확정액','왜곡표시 후보 및 확정액'],
    ['V55 · 미기록 표본 일괄 준비','미기록 표본 일괄 준비'],
    ['V56 · 표본 설계 및 추정 참고','표본 설계 및 추정 참고'],
    ['V57 · 전문 보고서 2.0','전문 보고서'],
    ['V66 Audit Intelligence · 통합 모의감사 워크플로 (KSA/ISA)','Audit Intelligence · 통합 모의감사 워크플로 (KSA/ISA)'],
    ['글로벌 산업 · 피어 비교 · V71.2 (DART + SEC Cross-Border)','글로벌 산업 · 피어 비교 (DART + SEC Cross-Border)'],
    ['글로벌 통합 리서치 보고서 · V71.3 (V71.0 + V71.1 + V71.2)','글로벌 통합 리서치 보고서'],
    ['글로벌 가치평가 · V71.1 (USD FCFF · FCFE · APV · EVA · RI · Reverse DCF · Monte Carlo)','글로벌 가치평가 (USD FCFF · FCFE · APV · EVA · RI · Reverse DCF · Monte Carlo)'],
    ['V69.1 Industry Terminal · 피어 벤치마킹 · 밸류에이션 박스플롯 · 경쟁 지위','Industry Terminal · 피어 벤치마킹 · 밸류에이션 박스플롯 · 경쟁 지위'],
    ['V67.0 Advanced Valuation & M&A','Advanced Valuation & M&A'],
    ['V68.1 Professional Reporting · 근거 연결 전문 보고서','Professional Reporting · 근거 연결 전문 보고서'],
    ['V65 Research Intelligence · 기업 리서치 워크스페이스','Research Intelligence · 기업 리서치 워크스페이스'],
    ['V63.0 Valuation Intelligence · 모형 대사 · 불확실성 · 추적성','Valuation Intelligence · 모형 대사 · 불확실성 · 추적성'],
    ['🌐 글로벌 재무데이터 & 회계 정규화 (SEC EDGAR · V70.2.3)','🌐 글로벌 재무데이터 & 회계 정규화 (SEC EDGAR)']
  ]);
  const selector='h1,h2,h3,h4,h5,h6,summary,#fi70SecPanel > div:first-child > div:first-child';
  const normalized = text => text.replace(/\s+/g,' ').trim();
  function clean(el) {
    const label=normalized(el.textContent);
    const replacement=labels.get(label);
    if (replacement!==undefined) {
      if(!el.childElementCount) { el.textContent=replacement; return; }
      // Keep the original research heading element and any non-version descendants.
      if(label==='연구 프로젝트 V72.1.1') {
        for(const child of el.querySelectorAll('small')) if(normalized(child.textContent)==='V72.1.1') child.remove();
      }
      return;
    }
    // Preserve schema code and assumption badges, modifying only the matching text node.
    for(const node of el.childNodes) {
      if(node.nodeType!==Node.TEXT_NODE)continue;
      if(node.nodeValue.includes('FI–PI 리서치 브리지 내보내기 · V72.0 ('))
        node.nodeValue=node.nodeValue.replace('내보내기 · V72.0 (','내보내기 (');
      if(node.nodeValue.includes('시나리오 관리 (V64 검증 엔진 재사용'))
        node.nodeValue=node.nodeValue.replace('시나리오 관리 (V64 검증 엔진 재사용','시나리오 관리 (검증 엔진 재사용');
    }
  }
  function scan(root) {
    if(root.matches?.(selector))clean(root);
    root.querySelectorAll?.(selector).forEach(clean);
  }
  const main=document.querySelector('main');
  if(!main)return;
  scan(main);
  // Handle lazily mounted features; inspect only added subtrees and changed headings.
  new MutationObserver(records=>{
    const targets=new Set();
    for(const record of records){
      const target=record.target.nodeType===Node.ELEMENT_NODE?record.target:record.target.parentElement;
      const heading=target?.closest(selector);
      if(heading&&main.contains(heading))targets.add(heading);
      for(const node of record.addedNodes)if(node.nodeType===Node.ELEMENT_NODE&&main.contains(node))scan(node);
    }
    for(const el of targets)clean(el);
  }).observe(main,{childList:true,subtree:true,characterData:true});
})();
