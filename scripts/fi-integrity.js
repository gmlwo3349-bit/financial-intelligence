/* FI V60.0–V62.3 — Data Integrity, Provenance, Freshness & Consistency Audit */
(()=>{
 'use strict';
 // V60.0–V62.3 — Read-only financial data integrity, provenance, freshness, homogeneity,
 // cross-statement consistency, filing revision, and backup verification module.
 // Preserves V62.2 UI, all financial calculations, storage keys, and Supabase sync contracts.
 const coreKeys=['assets','liab','equity','ca','cl','rev','op','net','ocf'];

 function parseAmt(v){
  if(v===null||v===undefined)return null;
  const s=String(v).trim().replace(/,/g,'');
  if(!s||s==='-')return null;
  const n=Number(s);
  return Number.isFinite(n)?n:NaN;
 }

 function parseIsoDate(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||'')))return null;
  const y=Number(iso.slice(0,4)),m=Number(iso.slice(5,7)),d=Number(iso.slice(8,10));
  if(y<1990||m<1||m>12||d<1||d>31)return null;
  const dt=new Date(Date.UTC(y,m-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
  return {iso,utcMs:dt.getTime(),year:y};
 }

 function parseReceiptDate(rcp){
  if(!/^\d{14}$/.test(String(rcp||'')))return null;
  const y=Number(rcp.slice(0,4)),m=Number(rcp.slice(4,6)),d=Number(rcp.slice(6,8));
  if(y<2000||m<1||m>12||d<1||d>31)return null;
  const dt=new Date(Date.UTC(y,m-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
  return {iso:`${rcp.slice(0,4)}-${rcp.slice(4,6)}-${rcp.slice(6,8)}`,utcMs:dt.getTime(),year:y};
 }

 function validateFiling(rows,meta={}){
  const list=Array.isArray(rows)?rows:[];
  const issues=[];
  const currencies=[...new Set(list.map(r=>String(r?.currency||'').trim()).filter(Boolean))];
  const mixedCurrency=currencies.length>1;
  if(!list.length)issues.push({code:'EMPTY_ROWS',severity:'error',message:'공시 원자료 행이 비어 있습니다.'});
  if(mixedCurrency)issues.push({code:'MIXED_CURRENCY',severity:'error',message:'복수 통화 감지: '+currencies.join(', ')});
  if(list.length&&!currencies.length)issues.push({code:'MISSING_CURRENCY',severity:'warn',message:'표시 통화가 기록되지 않았습니다.'});

  // Duplicate, malformed amount, receipt & row homogeneity checks
  const seen=new Map(),duplicates=[];
  let malformedAmounts=0;
  const receipts=new Set(),invalidReceipts=[];
  const corpCodes=new Set(),fsDivs=new Set(),bsnsYears=new Set();
  for(let i=0;i<list.length;i++){
   const r=list[i]||{};
   const cc=String(r.corp_code||'').trim();if(cc)corpCodes.add(cc);
   const fd=String(r.fs_div||'').trim();if(fd)fsDivs.add(fd);
   const by=String(r.bsns_year||'').trim();if(by)bsnsYears.add(by);
   const key=[String(r.sj_div||'').trim(),String(r.account_id||'').trim(),String(r.account_nm||'').trim(),String(r.account_detail||'-').trim()].join('|');
   if(seen.has(key))duplicates.push({index:i,firstIndex:seen.get(key),key,account:r.account_nm||r.account_id||'미확인'});
   else seen.set(key,i);
   const curAmt=parseAmt(r.thstrm_amount),prevAmt=parseAmt(r.frmtrm_amount);
   if(Number.isNaN(curAmt)||Number.isNaN(prevAmt))malformedAmounts++;
   const rcp=String(r.rcept_no||'').trim();
   if(rcp){
    if(/^\d{14}$/.test(rcp)||/^\d{10}-\d{2}-\d{6}$/.test(rcp))receipts.add(rcp);
    else invalidReceipts.push(rcp);
   }
  }
  if(corpCodes.size>1)issues.push({code:'MIXED_CORP_CODE',severity:'error',message:'복수 기업코드 혼재: '+[...corpCodes].join(', ')});
  if(fsDivs.size>1)issues.push({code:'MIXED_FS_DIV',severity:'error',message:'연결/별도 재무제표 구분 혼재: '+[...fsDivs].join(', ')});
  if(bsnsYears.size>1)issues.push({code:'MIXED_BSNS_YEAR',severity:'error',message:'복수 사업연도 혼재: '+[...bsnsYears].join(', ')});
  if(duplicates.length)issues.push({code:'DUPLICATE_ACCOUNTS',severity:'warn',message:'중복 계정 행 '+duplicates.length+'건 감지'});
  if(malformedAmounts)issues.push({code:'MALFORMED_AMOUNT',severity:'error',message:'숫자 형식 오류 금액 '+malformedAmounts+'건 감지'});

  // Filing revision detection (multiple distinct 14-digit rcept_no in one dataset)
  const sortedReceipts=[...receipts].sort();
  const latestReceipt=sortedReceipts.at(-1)||null;
  const mixedRevisions=sortedReceipts.length>1;
  if(mixedRevisions)issues.push({code:'MIXED_FILING_REVISIONS',severity:'warn',message:'복수 공시 접수번호 혼재('+sortedReceipts.join(', ')+') · 최신 정정공시('+latestReceipt+') 확인 필요'});
  if(invalidReceipts.length)issues.push({code:'INVALID_RECEIPT_FORMAT',severity:'warn',message:'비표준 접수번호 형식 '+invalidReceipts.length+'건'});

  // Completeness, BS identity & cross-statement accounting consistency (via existing analyze())
  let missingCore=[],bsDiff=null,bsBalanced=null;
  let positiveAssets=null,currentAssetsBound=null,currentLiabBound=null,cashBound=null,nonNegativeRevenue=null;
  if(typeof analyze==='function'&&list.length){
   const z=analyze(list);
   missingCore=coreKeys.filter(k=>z.a?.[k]?.v===null||z.a?.[k]?.v===undefined);
   const a=z.a?.assets?.v,l=z.a?.liab?.v,e=z.a?.equity?.v,ca=z.a?.ca?.v,cl=z.a?.cl?.v,cash=z.a?.cash?.v,rev=z.a?.rev?.v;
   if([a,l,e].every(x=>typeof x==='number'&&Number.isFinite(x))){
    bsDiff=a-l-e;
    bsBalanced=Math.abs(bsDiff)<=1;
    if(!bsBalanced)issues.push({code:'BS_IDENTITY_MISMATCH',severity:'error',message:'재무상태표 등식 불일치(차이 '+bsDiff+')'});
   }
   if(typeof a==='number'&&Number.isFinite(a)){
    positiveAssets=a>0;
    if(!positiveAssets)issues.push({code:'NON_POSITIVE_ASSETS',severity:'error',message:'자산총계가 0 이하입니다('+a+').'});
   }
   if(typeof ca==='number'&&Number.isFinite(ca)&&typeof a==='number'&&Number.isFinite(a)&&a>0){
    currentAssetsBound=ca<=a;
    if(!currentAssetsBound)issues.push({code:'CURRENT_EXCEEDS_TOTAL_ASSETS',severity:'error',message:'유동자산이 자산총계를 초과합니다.'});
   }
   if(typeof cl==='number'&&Number.isFinite(cl)&&typeof l==='number'&&Number.isFinite(l)&&l>0){
    currentLiabBound=cl<=l;
    if(!currentLiabBound)issues.push({code:'CURRENT_EXCEEDS_TOTAL_LIAB',severity:'error',message:'유동부채가 부채총계를 초과합니다.'});
   }
   if(typeof cash==='number'&&Number.isFinite(cash)&&typeof a==='number'&&Number.isFinite(a)&&a>0){
    cashBound=cash<=a;
    if(!cashBound)issues.push({code:'CASH_EXCEEDS_ASSETS',severity:'warn',message:'현금및현금성자산이 자산총계를 초과합니다.'});
   }
   if(typeof rev==='number'&&Number.isFinite(rev)){
    nonNegativeRevenue=rev>=0;
    if(!nonNegativeRevenue)issues.push({code:'NEGATIVE_REVENUE',severity:'warn',message:'매출액이 음수입니다. 공시 원문을 확인하세요.'});
   }
   if(missingCore.length)issues.push({code:'INCOMPLETE_CORE_ACCOUNTS',severity:'warn',message:'핵심 계정 누락 '+missingCore.length+'건('+missingCore.join(', ')+') · 임의 보간 금지'});
  }

  // Provenance & Freshness verification
  const source=String(meta.source||info?.source||'').trim();
  const fs=String(meta.fs||info?.fs||'').trim();
  const year=String(meta.year||info?.year||'').trim();
  const isRealDart=source.includes('Open DART');
  const isRealSec=source.includes('SEC EDGAR');
  const provenanceValid=Boolean(source)&&(!isRealDart||(Boolean(latestReceipt)&&['CFS','OFS'].includes(fs)&&/^\d{4}$/.test(year)))&&(!isRealSec||(Boolean(latestReceipt)&&/^\d{4}$/.test(year)));
  if(isRealDart&&!latestReceipt)issues.push({code:'MISSING_DART_RECEIPT',severity:'warn',message:'실데이터 공시 접수번호(14자리 rcept_no) 누락'});
  if(isRealSec&&!latestReceipt)issues.push({code:'MISSING_SEC_ACCESSION',severity:'warn',message:'SEC 공시 접수번호(accessionNumber) 누락'});

  const refDate=meta.now!==undefined?new Date(meta.now):new Date();
  const refMs=Number.isFinite(refDate.getTime())?refDate.getTime():Date.now();
  const secFiledIso=meta.filedDate||list.find(r=>r&&typeof r.filedDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.filedDate))?.filedDate||null;
  const parsedReceipt=parseReceiptDate(latestReceipt)||(isRealSec?parseIsoDate(secFiledIso):null);
  let ageDays=null,isStale=false,freshnessStatus='접수일 미확인',filingYearDelta=null,filingLagNote='접수일 미확인';
  if(parsedReceipt){
   ageDays=Math.floor((refMs-parsedReceipt.utcMs)/86400000);
   if(ageDays<-2){
    freshnessStatus='미래 접수일 확인 필요';
    issues.push({code:'FUTURE_FILING_DATE',severity:'warn',message:'접수일자('+parsedReceipt.iso+')가 기준 시각보다 미래입니다.'});
   }else if(ageDays>548){
    isStale=true;
    freshnessStatus='장기 경과 공시 ('+ageDays+'일)';
    issues.push({code:'STALE_FILING',severity:'warn',message:'공시 접수일('+parsedReceipt.iso+') 기준 '+ageDays+'일 경과 — 최신 정정·후속 공시 확인 필요'});
   }else{
    freshnessStatus='최신 범위 ('+Math.max(0,ageDays)+'일 경과)';
   }
   if(/^\d{4}$/.test(year)){
    filingYearDelta=parsedReceipt.year-Number(year);
    if(filingYearDelta<0){
     filingLagNote='비정상 접수연도 (사업연도 이전)';
     issues.push({code:'RECEIPT_YEAR_MISMATCH',severity:'warn',message:'접수 연도('+parsedReceipt.year+')가 사업연도('+year+')보다 빠릅니다.'});
    }else if(filingYearDelta===0){
     filingLagNote='당해 연도 접수 (분기·반기 또는 비12월 결산 사업보고서 범위)';
    }else if(filingYearDelta===1){
     filingLagNote='익년도 정기 접수 (표준 12월 결산 사업보고서 범위)';
    }else{
     filingLagNote='사업연도 대비 +'+filingYearDelta+'년 후 접수 (정정·재작성 또는 지연 공시 확인)';
    }
   }
  }

  const errorCount=issues.filter(x=>x.severity==='error').length;
  const warnCount=issues.filter(x=>x.severity==='warn').length;
  const completenessPct=list.length?Math.round(((coreKeys.length-missingCore.length)/coreKeys.length)*100):0;
  const rawScore=100-(errorCount*25)-(warnCount*6)-(missingCore.length*5);
  const score=Math.max(0,Math.min(100,rawScore));
  const grade=score>=90?'A':score>=75?'B':score>=55?'C':'D';

  return {
   ok:errorCount===0,
   rowCount:list.length,
   currencies,
   mixedCurrency,
   homogeneity:{corpCodes:[...corpCodes],fsDivs:[...fsDivs],bsnsYears:[...bsnsYears]},
   missingCore,
   bsDiff,
   bsBalanced,
   consistencyChecks:{bsBalanced,bsDiff,positiveAssets,currentAssetsBound,currentLiabBound,cashBound,nonNegativeRevenue},
   duplicates,
   malformedAmounts,
   receipts:sortedReceipts,
   latestReceipt,
   mixedRevisions,
   invalidReceipts,
   provenance:{source,fs,year,isRealDart,valid:provenanceValid},
   freshness:{filingDate:parsedReceipt?.iso||null,ageDays,isStale,status:freshnessStatus,filingYearDelta,filingLagNote},
   dataQuality:{score,grade,completenessPct,errorCount,warnCount},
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
 window.fi623Integrity={validateFiling,validateWorkspaceBackup,validateResearchBackup,version:'62.3.0'};
})();
