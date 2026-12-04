/* FI V60.0–V61.0 — Data Integrity & Backup Audit (extracted per ADR-001) */
(()=>{
 'use strict';
 // V60.0 — Read-only financial data integrity, provenance, filing revision, and backup verification module.
 // Preserves V59 UI, all financial calculations, storage keys, and Supabase sync contracts.
 const coreKeys=['assets','liab','equity','ca','cl','rev','op','net','ocf'];

 function parseAmt(v){
  if(v===null||v===undefined)return null;
  const s=String(v).trim().replace(/,/g,'');
  if(!s||s==='-')return null;
  const n=Number(s);
  return Number.isFinite(n)?n:NaN;
 }

 function validateFiling(rows,meta={}){
  const list=Array.isArray(rows)?rows:[];
  const issues=[];
  const currencies=[...new Set(list.map(r=>String(r?.currency||'').trim()).filter(Boolean))];
  const mixedCurrency=currencies.length>1;
  if(!list.length)issues.push({code:'EMPTY_ROWS',severity:'error',message:'공시 원자료 행이 비어 있습니다.'});
  if(mixedCurrency)issues.push({code:'MIXED_CURRENCY',severity:'error',message:'복수 통화 감지: '+currencies.join(', ')});
  if(list.length&&!currencies.length)issues.push({code:'MISSING_CURRENCY',severity:'warn',message:'표시 통화가 기록되지 않았습니다.'});

  // Duplicate detection on (sj_div, account_id, account_nm, account_detail)
  const seen=new Map(),duplicates=[];
  let malformedAmounts=0;
  const receipts=new Set(),invalidReceipts=[];
  for(let i=0;i<list.length;i++){
   const r=list[i]||{};
   const key=[String(r.sj_div||'').trim(),String(r.account_id||'').trim(),String(r.account_nm||'').trim(),String(r.account_detail||'-').trim()].join('|');
   if(seen.has(key))duplicates.push({index:i,firstIndex:seen.get(key),key,account:r.account_nm||r.account_id||'미확인'});
   else seen.set(key,i);
   const curAmt=parseAmt(r.thstrm_amount),prevAmt=parseAmt(r.frmtrm_amount);
   if(Number.isNaN(curAmt)||Number.isNaN(prevAmt))malformedAmounts++;
   const rcp=String(r.rcept_no||'').trim();
   if(rcp){
    if(/^\d{14}$/.test(rcp))receipts.add(rcp);
    else invalidReceipts.push(rcp);
   }
  }
  if(duplicates.length)issues.push({code:'DUPLICATE_ACCOUNTS',severity:'warn',message:'중복 계정 행 '+duplicates.length+'건 감지'});
  if(malformedAmounts)issues.push({code:'MALFORMED_AMOUNT',severity:'error',message:'숫자 형식 오류 금액 '+malformedAmounts+'건 감지'});

  // Filing revision detection (multiple distinct 14-digit rcept_no in one dataset)
  const sortedReceipts=[...receipts].sort();
  const latestReceipt=sortedReceipts.at(-1)||null;
  const mixedRevisions=sortedReceipts.length>1;
  if(mixedRevisions)issues.push({code:'MIXED_FILING_REVISIONS',severity:'warn',message:'복수 공시 접수번호 혼재('+sortedReceipts.join(', ')+') · 최신 정정공시('+latestReceipt+') 확인 필요'});
  if(invalidReceipts.length)issues.push({code:'INVALID_RECEIPT_FORMAT',severity:'warn',message:'비표준 접수번호 형식 '+invalidReceipts.length+'건'});

  // Completeness & BS identity via existing analyze() without altering calculation logic
  let missingCore=[],bsDiff=null,bsBalanced=null;
  if(typeof analyze==='function'&&list.length){
   const z=analyze(list);
   missingCore=coreKeys.filter(k=>z.a?.[k]?.v===null||z.a?.[k]?.v===undefined);
   const a=z.a?.assets?.v,l=z.a?.liab?.v,e=z.a?.equity?.v;
   if([a,l,e].every(x=>typeof x==='number'&&Number.isFinite(x))){
    bsDiff=a-l-e;
    bsBalanced=Math.abs(bsDiff)<=1;
    if(!bsBalanced)issues.push({code:'BS_IDENTITY_MISMATCH',severity:'error',message:'재무상태표 등식 불일치(차이 '+bsDiff+')'});
   }
   if(missingCore.length)issues.push({code:'INCOMPLETE_CORE_ACCOUNTS',severity:'warn',message:'핵심 계정 누락 '+missingCore.length+'건('+missingCore.join(', ')+') · 임의 보간 금지'});
  }

  // Provenance verification
  const source=String(meta.source||info?.source||'').trim();
  const fs=String(meta.fs||info?.fs||'').trim();
  const year=String(meta.year||info?.year||'').trim();
  const isRealDart=source.includes('Open DART');
  const provenanceValid=Boolean(source)&&(!isRealDart||(Boolean(latestReceipt)&&['CFS','OFS'].includes(fs)&&/^\d{4}$/.test(year)));
  if(isRealDart&&!latestReceipt)issues.push({code:'MISSING_DART_RECEIPT',severity:'warn',message:'실데이터 공시 접수번호(14자리 rcept_no) 누락'});

  return {
   ok:issues.every(x=>x.severity!=='error'),
   rowCount:list.length,
   currencies,
   mixedCurrency,
   missingCore,
   bsDiff,
   bsBalanced,
   duplicates,
   malformedAmounts,
   receipts:sortedReceipts,
   latestReceipt,
   mixedRevisions,
   invalidReceipts,
   provenance:{source,fs,year,isRealDart,valid:provenanceValid},
   issues
  };
 }

 function validateWorkspaceBackup(raw){
  const text=String(raw??'').replace(/^\uFEFF/,'');
  if(text.length>1000000)return {ok:false,error:'백업 파일 크기 초과'};
  let x;
  try{x=JSON.parse(text);}catch{return {ok:false,error:'JSON 구문 오류'};}
  if(!x||x.format!=='FI_WORKSPACE_V1')return {ok:false,error:'FI_WORKSPACE_V1 형식이 아닙니다.'};
  if(!x.library||!Array.isArray(x.library.favorites)||!Array.isArray(x.library.history)||!Array.isArray(x.scenarios))return {ok:false,error:'워크스페이스 필수 배열 누락'};
  if(x.library.favorites.length>100||x.library.history.length>100||x.scenarios.length>60)return {ok:false,error:'항목 개수 한도 초과'};
  return {ok:true,format:x.format,counts:{favorites:x.library.favorites.length,history:x.library.history.length,scenarios:x.scenarios.length}};
 }

 function validateResearchBackup(raw){
  const text=String(raw??'').replace(/^\uFEFF/,'');
  if(text.length>7000000)return {ok:false,error:'연구 백업 파일 크기 초과'};
  let x;
  try{x=JSON.parse(text);}catch{return {ok:false,error:'JSON 구문 오류'};}
  if(!x||x.format!=='FI_RESEARCH_V13'||!x.projects||typeof x.projects!=='object'||Array.isArray(x.projects))return {ok:false,error:'FI_RESEARCH_V13 형식이 아닙니다.'};
  const ids=Object.keys(x.projects);
  if(ids.length>30)return {ok:false,error:'연구 프로젝트 개수 한도 초과'};
  for(const id of ids){
   const p=x.projects[id];
   if(!p||typeof p!=='object'||p.id!==id||!p.meta||!Array.isArray(p.raw)||!p.raw.length)return {ok:false,error:'연구 프로젝트 구조 손상: '+id};
  }
  return {ok:true,format:x.format,projectCount:ids.length};
 }

 window.fi60ValidateFiling=validateFiling;
 window.fi60Audit={validateFiling,validateWorkspaceBackup,validateResearchBackup};
})();
