/* FI V59.0–V62.1 — Workspace Navigation, Terminal UX, Search Combobox & Observer Lifecycle */
(()=>{
 'use strict';
 // Progressive webfont loading on HTTPS production only (zero offline/CI blocking)
 if(location.protocol==='https:'){
  ['https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css','https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap'].forEach(href=>{
   const l=document.createElement('link');l.rel='stylesheet';l.href=href;l.media='print';l.onload=()=>{l.media='all';};document.head.appendChild(l);
  });
 }

 // 1. Re-organize existing 14 nav-item buttons into 7 purpose-driven groups (preserving all DOM buttons & handlers)
 const groups7=[
  {id:'workspace',label:'Workspace',ko:'개요 · 워크스페이스',keys:['overview','library']},
  {id:'research',label:'Research',ko:'연구 프로젝트',keys:['research']},
  {id:'statements',label:'Statements',ko:'재무제표 · 구조',keys:['statements','common']},
  {id:'timeseries',label:'Time Series',ko:'시계열 · 실적',keys:['trend','quarter']},
  {id:'comparison',label:'Comparison',ko:'비교 · 심층',keys:['compare','peers','deep']},
  {id:'valuation',label:'Valuation',ko:'가치평가 · 시장',keys:['valuation','market']},
  {id:'auditreport',label:'Audit & Report',ko:'감사 · 보고서',keys:['auditRisk','report']}
 ];
 const nav=document.querySelector('.sidebar nav');
 const navButtons=new Map();
 if(nav){
  [...nav.querySelectorAll('.nav-item[data-target]')].forEach(b=>navButtons.set(b.dataset.target,b));
  [...nav.querySelectorAll('.fi39-nav-label')].forEach(el=>el.remove());
  for(const g of groups7){
   const wrap=document.createElement('div');
   wrap.className='fi59-group';
   wrap.dataset.group=g.id;
   const head=document.createElement('button');
   head.type='button';
   head.className='fi59-group-head';
   head.title=g.ko;
   head.setAttribute('aria-expanded','true');
   head.innerHTML=`<span>${g.label}</span><span class="fi59-chev" aria-hidden="true">▾</span>`;
   const items=document.createElement('div');
   items.className='fi59-group-items';
   for(const k of g.keys){
    const btn=navButtons.get(k);
    if(btn)items.appendChild(btn);
   }
   head.addEventListener('click',()=>{
    const collapsed=wrap.dataset.collapsed==='true';
    wrap.dataset.collapsed=collapsed?'false':'true';
    head.setAttribute('aria-expanded',collapsed?'true':'false');
   });
   wrap.append(head,items);
   nav.appendChild(wrap);
  }
 }

 // 2. Mobile App-Style Navigation: Drawer Toggle + Backdrop + Group Sibling Sub-bar + Bottom Tab Bar
 const topbar=document.querySelector('header.topbar');
 const backdrop=document.createElement('div');
 backdrop.className='fi59-backdrop';
 document.body.appendChild(backdrop);

 const setDrawer=open=>{
  document.body.classList.toggle('fi59-drawer-open',open);
  menuBtn.setAttribute('aria-expanded',String(open));
  document.querySelector('#fi59BottomNav button[data-fi59tab="menu"]')?.setAttribute('aria-expanded',String(open));
 };
 const menuBtn=document.createElement('button');
 menuBtn.type='button';
 menuBtn.id='fi59DrawerToggle';
 menuBtn.className='fi59-mobile-menu-btn';
 menuBtn.setAttribute('aria-label','전체 메뉴 열기');
 menuBtn.setAttribute('aria-expanded','false');
 menuBtn.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
 if(topbar)topbar.prepend(menuBtn);
 menuBtn.addEventListener('click',()=>setDrawer(!document.body.classList.contains('fi59-drawer-open')));
 backdrop.addEventListener('click',()=>setDrawer(false));

 const brandBox=document.querySelector('.sidebar .brand');
 if(brandBox&&!document.getElementById('fi6221DrawerClose')){
  const closeBtn=document.createElement('button');
  closeBtn.type='button';
  closeBtn.id='fi6221DrawerClose';
  closeBtn.className='fi6221-drawer-close';
  closeBtn.setAttribute('aria-label','메뉴 닫기');
  closeBtn.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  closeBtn.addEventListener('click',()=>{setDrawer(false);menuBtn.focus();});
  brandBox.appendChild(closeBtn);
 }

 // V62.2 Command Search & Cloud Sync Pill Controls in Slim Topbar (zero extra observers)
 const connEl=document.getElementById('conn');
 const cloudPanelEl=document.getElementById('fiCloudPanel');
 const cmdSearchBtn=document.createElement('button');
 cmdSearchBtn.type='button';
 cmdSearchBtn.id='fi622CmdSearch';
 cmdSearchBtn.className='fi622-cmd-search';
 cmdSearchBtn.setAttribute('aria-label','기업 검색 및 공시 조회 열기 (Ctrl+K)');
 cmdSearchBtn.innerHTML='<svg class="fi622-search-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="fi622-cmd-label">기업 검색 · 공시 조회</span><kbd>Ctrl+K</kbd>';
 cmdSearchBtn.addEventListener('click',()=>{
  const cp=document.getElementById('companyPanel');
  const tog=document.getElementById('companyToggle');
  if(cp&&cp.hidden&&tog)tog.click();
  const qEl=document.getElementById('query');
  if(qEl){
   qEl.focus();
   qEl.select();
   cp?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
  }
 });

 const cloudTopBtn=document.createElement('button');
 cloudTopBtn.type='button';
 cloudTopBtn.id='fi622CloudBtn';
 cloudTopBtn.className='fi622-cloud-btn';
 cloudTopBtn.setAttribute('aria-controls','fiCloudPanel');
 cloudTopBtn.setAttribute('aria-expanded',String(Boolean(cloudPanelEl?.open)));
 cloudTopBtn.innerHTML='<span class="fi622-dot" aria-hidden="true"></span><span class="fi622-cloud-label">계정 · 동기화</span>';
 if(cloudPanelEl){
  cloudTopBtn.addEventListener('click',()=>{
   cloudPanelEl.open=!cloudPanelEl.open;
   cloudTopBtn.setAttribute('aria-expanded',String(cloudPanelEl.open));
   if(cloudPanelEl.open){
    cloudPanelEl.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
   }
  });
  cloudPanelEl.addEventListener('toggle',()=>{
   cloudTopBtn.setAttribute('aria-expanded',String(cloudPanelEl.open));
  });
 }
 if(topbar){
  if(connEl&&connEl.parentNode===topbar){
   topbar.insertBefore(cmdSearchBtn,connEl);
   topbar.insertBefore(cloudTopBtn,connEl);
  }else{
   topbar.append(cmdSearchBtn,cloudTopBtn);
  }
 }

 const subbar=document.createElement('div');
 subbar.id='fi59SubBar';
 subbar.className='fi59-subbar';
 subbar.setAttribute('role','navigation');
 subbar.setAttribute('aria-label','하위 메뉴');
 if(topbar)topbar.after(subbar);

 const bottomNav=document.createElement('nav');
 bottomNav.id='fi59BottomNav';
 bottomNav.className='fi59-bottom-nav';
 bottomNav.setAttribute('aria-label','모바일 빠른 메뉴');
 const bottomTabs=[
  {id:'overview',label:'Overview',ko:'개요',targets:['overview','library'],icon:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'},
  {id:'statements',label:'Financials',ko:'재무',targets:['statements','common','trend','quarter','compare','peers','deep'],icon:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8'},
  {id:'valuation',label:'Valuation',ko:'평가',targets:['valuation','market'],icon:'M5 2h14v20H5zM8 6h8M8 11h2M14 11h2M8 15h2M14 15h2'},
  {id:'research',label:'Research',ko:'연구',targets:['research','auditRisk','report'],icon:'M3 7h7l2 2h9v11H3zM3 7V4h7l2 3'},
  {id:'menu',label:'Menu',ko:'메뉴',targets:[],icon:'M4 7h16M4 12h16M4 17h16'}
 ];
 const bottomBtns=bottomTabs.map(t=>{
  const b=document.createElement('button');
  b.type='button';
  b.dataset.fi59tab=t.id;
  b.title=t.ko;
  b.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${t.icon}"/></svg><span>${t.label}</span>`;
  b.addEventListener('click',()=>{
   if(t.id==='menu'){setDrawer(!document.body.classList.contains('fi59-drawer-open'));return;}
   setDrawer(false);
   navButtons.get(t.id)?.click();
  });
  bottomNav.appendChild(b);
  return {tab:t,el:b};
 });
 document.body.appendChild(bottomNav);

 function activeTarget(){
  return document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.target||'overview';
 }

 // 3. Unified Company Masthead KPI Strip + Provenance Legend + Sync Status Badge
 const ctxBox=document.querySelector('.company-context');
 let kpiStrip=null,syncBadge=null;
 if(ctxBox){
  syncBadge=document.createElement('span');
  syncBadge.id='fi59SyncBadge';
  syncBadge.className='fi59-pill fi59-pill-sync';
  syncBadge.textContent='로컬 모드';
  const toggleBtn=document.getElementById('companyToggle');
  if(toggleBtn)ctxBox.insertBefore(syncBadge,toggleBtn); else ctxBox.appendChild(syncBadge);

  const legend=document.createElement('div');
  legend.className='fi59-legend-row';
  legend.innerHTML='<span class="fi59-pill fi59-pill-confirmed">Verified · 공시 원자료</span><span class="fi59-pill fi59-pill-estimated">Estimate · 사용자 가정</span><span class="fi59-pill fi59-pill-missing">— N/A · 결측 (0 아님)</span>';
  ctxBox.appendChild(legend);

  kpiStrip=document.createElement('div');
  kpiStrip.id='fi59HeaderKpis';
  kpiStrip.className='fi59-header-strip';
  ctxBox.appendChild(kpiStrip);
 }

 // V61.0–V61.1 Active-page lazy refresh & observer lifecycle telemetry
 const stats={
  flushes:0,
  skippedResearch:0,
  skippedValuation:0,
  skippedAudit:0,
  skippedKpiWrite:0,
  skippedProgressWrite:0,
  skippedWfWrite:0,
  navSyncs:0,
  observerDisconnects:0,
  observerRebinds:0,
  activePageTargets:0,
  forcedReflowAvoided:0
 };
 const dirty={header:true,research:true,valuation:true,audit:true};
 const cellsCleanPages=new Set();
 let lastKpiHtml='',lastSyncText='',lastSyncCls='',lastProgressSig='',lastWfHtml='',lastSubbarGrp='',lastEnteredPage='';

 function refreshHeaderKpis(){
  dirty.header=false;
  if(kpiStrip){
   try{
    // Reuse the active view only if its rows, metadata and account still match.
    const view=typeof fi74OverviewView!=='undefined'?fi74OverviewView:null;
    const z=view&&view.data===data&&view.info===info&&view.account===(window.fi13Account?.()??null)?view.z:
     typeof analyze==='function'&&Array.isArray(data)?analyze(data):null;
    const mMap=z?Object.fromEntries(z.metrics.map(([k,v])=>[k,v])):{};
    const rev=z&&!z.mixed&&z.a?.rev?.v!=null?(info?.currency==='KRW'?(z.a.rev.v/1e8).toLocaleString('ko-KR',{maximumFractionDigits:1})+' 억원':z.a.rev.v.toLocaleString('ko-KR')):null;
    const fmtP=v=>Number.isFinite(v)?v.toFixed(2)+'%':null;
    const items=[
     ['매출액 (공시)',rev],
     ['영업이익률',fmtP(mMap['영업이익률'])],
     ['ROE',fmtP(mMap['ROE'])],
     ['부채비율',fmtP(mMap['부채비율'])]
    ];
    const nextHtml=items.map(([lbl,val])=>`<div class="fi59-kpi-box"><span>${lbl}</span><strong class="fi59-kpi-val${val===null?' fi59-missing':''}">${val??'—'}</strong></div>`).join('');
    if(nextHtml!==lastKpiHtml){
     lastKpiHtml=nextHtml;
     kpiStrip.innerHTML=nextHtml;
    }else{
     stats.skippedKpiWrite++;
    }
   }catch{}
  }
  if(syncBadge){
   const cloudMode=document.getElementById('fiCloudMode')?.textContent?.trim();
   const cloudStat=document.getElementById('fiCloudStatus')?.textContent?.trim()||'';
   let nextText='',nextCls='';
   if(cloudMode){
    nextText=cloudMode;
    nextCls='fi59-pill '+(cloudMode.includes('충돌')||cloudMode.includes('오류')?'fi59-pill-risk':cloudMode.includes('오프라인')||cloudMode.includes('대기')?'fi59-pill-estimated':'fi59-pill-confirmed');
   }else{
    nextText=cloudStat.includes('로컬')?'로컬 모드 · 안전 격리':'로컬 모드';
    nextCls='fi59-pill fi59-pill-sync';
   }
   if(nextText!==lastSyncText){
    lastSyncText=nextText;
    syncBadge.textContent=nextText;
    const lbl=cloudTopBtn.querySelector('.fi622-cloud-label');
    if(lbl)lbl.textContent=nextText;
   }
   if(nextCls!==lastSyncCls){
    lastSyncCls=nextCls;
    syncBadge.className=nextCls;
    const dot=cloudTopBtn.querySelector('.fi622-dot');
    if(dot){
     dot.classList.remove('is-ok','is-warn','is-risk');
     if(nextCls.includes('confirmed'))dot.classList.add('is-ok');
     else if(nextCls.includes('estimated'))dot.classList.add('is-warn');
     else if(nextCls.includes('risk'))dot.classList.add('is-risk');
    }
   }
  }
 }

 // 4. Research Project Progress & Next-Action Banner (lazy when research page hidden)
 const researchPanel=document.getElementById('fi13Panel');
 let progressEl=null;
 if(researchPanel){
  progressEl=document.createElement('div');
  progressEl.id='fi59ResearchProgress';
  progressEl.className='fi59-progress';
  const statusEl=document.getElementById('f13Status');
  if(statusEl)statusEl.after(progressEl);
 }
 function refreshResearchProgress(){
  dirty.research=false;
  if(!progressEl)return;
  const hasProj=Boolean(document.getElementById('f13Projects')?.value)||(document.getElementById('f13Status')?.textContent||'').includes('저장 완료');
  const hasVal=(document.getElementById('f42Status')?.textContent||'').includes('일치')||(document.getElementById('x50TestStatus')?.textContent||'').includes('통과');
  const hasAuditVal=Boolean((document.getElementById('valueOut')?.textContent||'').trim()||(document.getElementById('findingTable')?.textContent||'').trim());
  const hasRep=Boolean((document.getElementById('x50Preview')?.textContent||'').trim()||(document.getElementById('f13ReportOut')?.textContent||'').trim());
  const sig=`${hasProj?1:0}${hasVal?1:0}${hasAuditVal?1:0}${hasRep?1:0}`;
  if(sig===lastProgressSig&&progressEl.childElementCount){
   stats.skippedProgressWrite++;
   return;
  }
  lastProgressSig=sig;
  const steps=[
   {n:'① 공시 캡처',done:hasProj,action:()=>document.getElementById('f13Capture')?.click(),cta:'현재 공시 캡처 시작'},
   {n:'② 검증·대사',done:hasVal,action:()=>document.querySelector('#fi13Panel [data-f13tab="validation"]')?.click(),cta:'데이터 검증 이동'},
   {n:'③ 감사·평가',done:hasAuditVal,action:()=>document.querySelector('#fi13Panel [data-f13tab="advancedvalue"]')?.click(),cta:'고급 가치평가 이동'},
   {n:'④ 최종 보고서',done:hasRep,action:()=>document.querySelector('#fi13Panel [data-f13tab="review50"]')?.click(),cta:'최종 보고서 이동'}
  ];
  const next=steps.find(s=>!s.done)||steps[3];
  progressEl.innerHTML=`<div class="fi59-steps">${steps.map(s=>`<span class="fi59-step ${s.done?'done':s===next?'active':''}">${s.done?'✓ ':''}${s.n}</span>`).join('')}</div><button type="button" class="primary" id="fi59NextStepBtn">${next.cta}</button>`;
  document.getElementById('fi59NextStepBtn')?.addEventListener('click',next.action);
 }

 // 5. DCF Waterfall (read-only from computed valResult) & Sensitivity Heatmap (lazy when valuation/research hidden)
 function refreshValuationVisuals(cur){
  if(!cur||cur==='valuation'){
   const valOut=document.getElementById('valOutput');
   if(valOut&&!valOut.hidden&&typeof valResult==='object'&&valResult){
    let wf=document.getElementById('fi59ValWaterfall');
    if(!wf){
     wf=document.createElement('div');
     wf.id='fi59ValWaterfall';
     wf.className='fi59-waterfall';
     const cards=document.getElementById('valCards');
     if(cards)cards.after(wf);
    }
    const r=valResult,p=r.p||{};
    const rows=[
     {label:'명시적 FCFF PV',val:r.pv,cls:'pos'},
     {label:'영구가치 PV',val:r.tv,cls:'pos'},
     {label:'영업가치 (EV)',val:r.ev,cls:'tot'}
    ];
    if(r.bridge){
     rows.push(
      {label:'(−) 이자부채',val:-p.debt,cls:'sub'},
      {label:'(+) 비영업자산',val:p.nonop,cls:'add'},
      {label:'(−) 기타 청구권',val:-p.claims,cls:'sub'},
      {label:'보통주 지분가치',val:r.equity,cls:'tot'}
     );
    }
    const maxAbs=Math.max(1,...rows.map(x=>Math.abs(x.val||0)));
    const fmt=n=>Number.isFinite(n)?n.toLocaleString('ko-KR',{minimumFractionDigits:1,maximumFractionDigits:1})+'억':'—';
    const nextWf=`<div class="fi59-waterfall-head"><h4>DCF 영업가치 → 보통주 지분가치 워터폴</h4><span class="fi59-pill fi59-pill-estimated">단위: 억원 · 가정 기반 추정</span></div><div class="fi59-wf-rows">${rows.map(x=>`<div class="fi59-wf-row"><span class="fi59-wf-label">${x.label}</span><div class="fi59-wf-track"><div class="fi59-wf-bar ${x.cls}" style="width:${Math.min(100,Math.max(2,Math.abs(x.val||0)/maxAbs*100)).toFixed(1)}%"></div></div><span class="fi59-wf-val">${fmt(x.val)}</span></div>`).join('')}</div>`;
    if(nextWf!==lastWfHtml){
     lastWfHtml=nextWf;
     wf.innerHTML=nextWf;
    }else{
     stats.skippedWfWrite++;
    }
   }
   applyHeatmap(document.getElementById('valSensitivity'));
  }
  if(!cur||cur==='research'){
   applyHeatmap(document.getElementById('zsensitivity'));
  }
  if(!cur)dirty.valuation=false;
 }

 function parseKoNum(txt){
  const t=String(txt||'').trim();
  if(!t||t==='—'||t==='부적합')return null;
  const n=Number(t.replace(/,/g,''));
  return Number.isFinite(n)?n:null;
 }
 function applyHeatmap(container){
  if(!container)return;
  const rows=[...container.querySelectorAll('tbody tr')];
  if(!rows.length)return;
  const centerCell=container.querySelector('td.center')||rows[Math.floor(rows.length/2)]?.querySelectorAll('td')?.[Math.floor((rows[0]?.querySelectorAll('td')?.length||1)/2)];
  const baseVal=centerCell?parseKoNum(centerCell.textContent):null;
  if(centerCell&&!centerCell.classList.contains('center'))centerCell.classList.add('fi59-hm-base');
  rows.forEach(tr=>{
   tr.querySelectorAll('td').forEach(td=>{
    td.classList.remove('fi59-hm-high','fi59-hm-up','fi59-hm-down','fi59-hm-low','fi59-hm-na');
    if(td===centerCell)return;
    const v=parseKoNum(td.textContent);
    if(v===null){td.classList.add('fi59-hm-na');return;}
    if(baseVal===null||baseVal===0)return;
    const diff=(v-baseVal)/Math.abs(baseVal);
    if(diff>=0.12)td.classList.add('fi59-hm-high');
    else if(diff>0.01)td.classList.add('fi59-hm-up');
    else if(diff<=-0.12)td.classList.add('fi59-hm-low');
    else if(diff<-0.01)td.classList.add('fi59-hm-down');
   });
  });
 }

 // 6. Audit Zone & Scoped Active-Page Cell Styling (avoids scanning hidden pages)
 function refreshAuditZone(){
  dirty.audit=false;
  for(const id of ['altStatus','msStatus']){
   const el=document.getElementById(id);
   if(!el)continue;
   const t=el.textContent||'';
   el.classList.remove('fi59-zone-safe','fi59-zone-grey','fi59-zone-risk');
   if(t.includes('저위험')||t.includes('기준 이내'))el.classList.add('fi59-zone-safe');
   else if(t.includes('회색')||t.includes('보류'))el.classList.add('fi59-zone-grey');
   else if(t.includes('부실')||t.includes('초과'))el.classList.add('fi59-zone-risk');
  }
 }
 function styleCellsIn(root){
  root.querySelectorAll('.tablewrap td,.metric strong,.ov-kpi strong').forEach(el=>{
   const t=(el.textContent||'').trim();
   el.classList.toggle('fi59-missing',t==='—');
   if(el.tagName==='TD')el.classList.toggle('fi59-neg',/^[-−]\d/.test(t));
  });
 }
 function refreshActiveCells(cur){
  if(cellsCleanPages.has(cur))return;
  const panels=document.querySelectorAll(`main [data-page="${cur}"]:not([hidden])`);
  panels.forEach(styleCellsIn);
  cellsCleanPages.add(cur);
 }

 function flushForPage(cur){
  stats.flushes++;
  if(dirty.header)refreshHeaderKpis();
  if(cur==='research'){
   if(dirty.research)refreshResearchProgress();
   if(dirty.valuation){refreshValuationVisuals('research');dirty.valuation=false;}
  }else if(dirty.research){
   stats.skippedResearch++;
  }
  if(cur==='valuation'){
   if(dirty.valuation){refreshValuationVisuals('valuation');dirty.valuation=false;}
  }else if(cur!=='research'&&dirty.valuation){
   stats.skippedValuation++;
  }
  if(cur==='auditRisk'){
   if(dirty.audit)refreshAuditZone();
  }else if(dirty.audit){
   stats.skippedAudit++;
  }
  refreshActiveCells(cur);
  if(window.fi62Advanced?.onPageFlush)window.fi62Advanced.onPageFlush(cur);
  if(window.fi63Valuation?.onPageFlush)window.fi63Valuation.onPageFlush(cur);
  if(window.fi65Research?.onPageFlush)window.fi65Research.onPageFlush(cur);
  if(window.fi66Audit?.onPageFlush)window.fi66Audit.onPageFlush(cur);
  if(window.fi67Ma?.onPageFlush)window.fi67Ma.onPageFlush(cur);
  if(window.fi68Report?.onPageFlush)window.fi68Report.onPageFlush(cur);
  if(window.fi69Industry?.onPageFlush)window.fi69Industry.onPageFlush(cur);
  if(window.fi70Sec?.onPageFlush)window.fi70Sec.onPageFlush(cur);
 }

 function flushAll(){
  refreshHeaderKpis();
  refreshResearchProgress();
  refreshValuationVisuals();
  refreshAuditZone();
  styleCellsIn(document);
  cellsCleanPages.clear();
  cellsCleanPages.add(activeTarget());
 }

 function finishPageEnter(event){
  event.currentTarget.classList.remove('fi59-page-enter');
 }
 function syncNavUi(){
  stats.navSyncs++;
  const cur=activeTarget();
  const grp=groups7.find(g=>g.keys.includes(cur))||groups7[0];
  // Expand active group in sidebar
  const grpEl=document.querySelector(`.sidebar .fi59-group[data-group="${grp.id}"]`);
  if(grpEl&&grpEl.dataset.collapsed!=='false'){
   grpEl.dataset.collapsed='false';
   grpEl.querySelector('.fi59-group-head')?.setAttribute('aria-expanded','true');
  }
  // Update bottom nav active state
  bottomBtns.forEach(({tab,el})=>{
   const v=tab.targets.includes(cur)?'true':'false';
   if(el.getAttribute('aria-current')!==v)el.setAttribute('aria-current',v);
  });
  // Update mobile sibling sub-bar (reuse buttons when group unchanged)
  if(grp.keys.length>1){
   subbar.hidden=false;
   if(grp.id!==lastSubbarGrp){
    lastSubbarGrp=grp.id;
    subbar.replaceChildren(...grp.keys.map(k=>{
     const orig=navButtons.get(k);
     const b=document.createElement('button');
     b.type='button';
     b.dataset.subTarget=k;
     b.textContent=orig?.textContent?.trim()||k;
     if(k===cur)b.setAttribute('aria-current','page');
     b.addEventListener('click',()=>orig?.click());
     return b;
    }));
   }else{
    subbar.querySelectorAll('button[data-sub-target]').forEach(b=>{
     if(b.dataset.subTarget===cur)b.setAttribute('aria-current','page');
     else b.removeAttribute('aria-current');
    });
   }
  }else{
   subbar.hidden=true;
   lastSubbarGrp='';
  }
  // Rebind active-page MutationObserver & flush deferred updates before paint
  bindPageObserver(cur);
  flushForPage(cur);
  // Subtle GPU page reveal without forced synchronous reflow (V61.1)
  if(!lastEnteredPage){
   lastEnteredPage=cur;
   stats.forcedReflowAvoided++;
  }else if(cur!==lastEnteredPage){
   const prev=lastEnteredPage;
   lastEnteredPage=cur;
   document.querySelectorAll(`main [data-page="${prev}"].fi59-page-enter`).forEach(el=>el.classList.remove('fi59-page-enter'));
   const els=document.querySelectorAll(`main [data-page="${cur}"]:not([hidden])`);
   els.forEach(el=>{
    el.classList.add('fi59-page-enter');
    // Reuse the listener if navigation interrupted the previous animation.
    el.addEventListener('animationend',finishPageEnter,{once:true});
   });
   stats.forcedReflowAvoided++;
  }
 }

 let rafNav=0;
 navButtons.forEach(b=>b.addEventListener('click',()=>{
  setDrawer(false);
  if(b.dataset.target)bindPageObserver(b.dataset.target);
  if(rafNav)cancelAnimationFrame(rafNav);
  rafNav=requestAnimationFrame(()=>{rafNav=0;syncNavUi();});
 }));

 // V61.1 Scoped observer lifecycle: lightweight headerMo + active-page-only pageMo
 let pending=false,observedPage='',observersConnected=false;
 function queueFlush(){
  if(pending)return;
  pending=true;
  Promise.resolve().then(()=>{
   pending=false;
   flushForPage(activeTarget());
  });
 }
 function markAllDirty(){
  dirty.header=true;
  dirty.research=true;
  dirty.valuation=true;
  dirty.audit=true;
  cellsCleanPages.clear();
  queueFlush();
 }
 const headerMo=new MutationObserver(records=>{
  let dataChanged=false;
  for(let i=0;i<records.length;i++){
   const id=records[i].target?.id;
   if(id==='title'||id==='ovKpis'){dataChanged=true;break;}
  }
  if(dataChanged)markAllDirty();
  else{dirty.header=true;queueFlush();}
 });
 const pageTargets={
  valuation:['valCards','valSensitivity','scCompare'],
  research:['zsensitivity','f13Status','f42Status','x50TestStatus'],
  auditRisk:['altStatus','msStatus']
 };
 const pageMo=new MutationObserver(()=>{
  const cur=observedPage||activeTarget();
  if(cur==='valuation'){dirty.valuation=true;cellsCleanPages.delete('valuation');}
  else if(cur==='research'){dirty.research=true;dirty.valuation=true;cellsCleanPages.delete('research');}
  else if(cur==='auditRisk'){dirty.audit=true;cellsCleanPages.delete('auditRisk');}
  queueFlush();
 });
 function bindHeaderObserver(){
  if(observersConnected)return;
  observersConnected=true;
  ['title','ovKpis','fiCloudStatus','fiCloudMode'].forEach(id=>{
   const el=document.getElementById(id);
   if(el)headerMo.observe(el,{childList:true,characterData:true});
  });
 }
 function bindPageObserver(cur){
  if(cur===observedPage)return;
  if(observedPage){pageMo.disconnect();stats.observerDisconnects++;}
  observedPage=cur;
  if(cur==='valuation')dirty.valuation=true;
  else if(cur==='research'){dirty.research=true;dirty.valuation=true;}
  else if(cur==='auditRisk')dirty.audit=true;
  const ids=pageTargets[cur];
  let count=0;
  if(ids){
   for(const id of ids){
    const el=document.getElementById(id);
    if(el){pageMo.observe(el,{childList:true,subtree:true,characterData:true});count++;}
   }
  }
  stats.activePageTargets=count;
  stats.observerRebinds++;
 }
 function disconnectObservers(){
  if(observersConnected){headerMo.disconnect();observersConnected=false;stats.observerDisconnects++;}
  if(observedPage){pageMo.disconnect();observedPage='';stats.activePageTargets=0;stats.observerDisconnects++;}
 }
 function reconnectObservers(){
  bindHeaderObserver();
  bindPageObserver(activeTarget());
 }
 // V62.1 Company Search Combobox Keyboard Navigation & Selection Feedback (zero extra observers)
 const qInput=document.getElementById('query');
 const resBox=document.getElementById('results');
 const chosenInput=document.getElementById('chosen');
 let activeIdx=-1;
 function getResultBtns(){
  return resBox?[...resBox.querySelectorAll('button')]:[];
 }
 function setActiveResult(idx){
  const btns=getResultBtns();
  activeIdx=btns.length?Math.max(0,Math.min(idx,btns.length-1)):-1;
  btns.forEach((b,i)=>{
   const on=i===activeIdx;
   b.classList.toggle('fi621-active',on);
   b.setAttribute('aria-selected',String(on));
  });
  if(qInput){
   qInput.setAttribute('aria-expanded',String(btns.length>0));
   if(activeIdx>=0){
    const target=btns[activeIdx];
    if(!target.id)target.id='fi621Opt'+activeIdx;
    qInput.setAttribute('aria-activedescendant',target.id);
    target.scrollIntoView({block:'nearest'});
   }else{
    qInput.removeAttribute('aria-activedescendant');
   }
  }
 }
 if(qInput&&resBox){
  qInput.setAttribute('role','combobox');
  qInput.setAttribute('aria-autocomplete','list');
  qInput.setAttribute('aria-controls','results');
  qInput.setAttribute('aria-expanded','false');
  resBox.setAttribute('role','listbox');
  resBox.setAttribute('aria-label','기업 검색 결과');
  qInput.addEventListener('input',()=>{activeIdx=-1;qInput.removeAttribute('aria-activedescendant');qInput.setAttribute('aria-expanded',String(getResultBtns().length>0));});
  qInput.addEventListener('keydown',e=>{
   const btns=getResultBtns();
   if(e.key==='ArrowDown'&&btns.length){
    e.preventDefault();
    setActiveResult(activeIdx<btns.length-1?activeIdx+1:0);
   }else if(e.key==='ArrowUp'&&btns.length){
    e.preventDefault();
    setActiveResult(activeIdx>0?activeIdx-1:btns.length-1);
   }else if(e.key==='Enter'&&activeIdx>=0&&btns[activeIdx]){
    e.preventDefault();
    btns[activeIdx].click();
   }else if(e.key==='Escape'&&btns.length){
    e.preventDefault();
    resBox.replaceChildren();
    activeIdx=-1;
    qInput.setAttribute('aria-expanded','false');
    qInput.removeAttribute('aria-activedescendant');
   }
  });
  resBox.addEventListener('click',e=>{
   if(!e.target.closest('button'))return;
   activeIdx=-1;
   qInput.setAttribute('aria-expanded','false');
   qInput.removeAttribute('aria-activedescendant');
   if(chosenInput){
    chosenInput.classList.remove('fi621-selected-flash');
    chosenInput.classList.add('fi621-selected-flash');
    chosenInput.addEventListener('animationend',()=>chosenInput.classList.remove('fi621-selected-flash'),{once:true});
   }
  });
 }
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('fi59-drawer-open')){
   setDrawer(false);
   menuBtn.focus();
  }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
   e.preventDefault();
   const cp=document.getElementById('companyPanel');
   const tog=document.getElementById('companyToggle');
   if(cp&&cp.hidden&&tog)tog.click();
   if(qInput){qInput.focus();qInput.select();}
  }
 });

 window.addEventListener('pagehide',disconnectObservers);
 window.addEventListener('pageshow',e=>{if(e.persisted){reconnectObservers();markAllDirty();}});
 window.fi61Perf={stats,flushAll,disconnectObservers,reconnectObservers};
 bindHeaderObserver();
 syncNavUi();
})();
