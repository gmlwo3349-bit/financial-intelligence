/* Local review only. Read existing engine results; do not mutate models or stored state. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const finite = Number.isFinite;
  const amount=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
  const smallAmount=new Intl.NumberFormat('ko-KR',{maximumSignificantDigits:2});
  const fmt = n => !finite(n) ? '—' : n===0 ? '0' : (Math.abs(n)<.05 ? smallAmount : amount).format(n);
  const make = (tag,text,cls) => { const el=document.createElement(tag); if(text!=null)el.textContent=text; if(cls)el.className=cls; return el; };
  const svgEl = (tag,attrs={},text) => {
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
    if(text!=null)el.textContent=text;
    return el;
  };
  function panel(title,note) {
    const el=make('section',null,'fi-preview-analysis-card');
    el.append(make('h3',title),make('p',note,'fi-preview-chart-note'));
    return el;
  }
  function plot(card,svg) {
    const wrap=make('div',null,'fi-preview-chart-scroll');
    wrap.append(svg);card.append(wrap);
  }
  // Normalize before computing coordinates to avoid overflow for large finite values.
  function percentScale(values) {
    const factor=Math.max(1,...values.map(Math.abs));
    const normalized=values.map(v=>v/factor);
    const lo=Math.min(0,...normalized), hi=Math.max(0,...normalized);
    const span=hi-lo||1;
    return v=>(v/factor-lo)/span*100;
  }
  function drawSteps(rows,label) {
    const height=28*rows.length;
    const description=rows.map(row=>row.label+' '+row.value).join(', ');
    const svg=svgEl('svg',{role:'img','aria-label':label+' · '+description});
    svg.style.height=height+'px';
    const percent=percentScale(rows.flatMap(row=>[row.from,row.to]));
    const x=value=>percent(value)+'%';
    rows.forEach((row,i)=>{
      const y=i*28;
      svg.append(svgEl('text',{x:0,y:y+13},row.label),
        svgEl('text',{x:'100%',y:y+13,'text-anchor':'end'},fmt(row.value)),
        svgEl('rect',{x:0,y:y+18,width:'100%',height:6,rx:2,fill:'var(--fi74-chart-track)'}));
      if(row.connect) {
        svg.append(svgEl('line',{x1:x(row.from),x2:x(row.from),y1:y-4,y2:y+18,stroke:'var(--fi74-chart-axis)','stroke-dasharray':'2 3'}));
      }
      if(row.from!==row.to) {
        const width=Math.abs(percent(row.to)-percent(row.from));
        const rect=svgEl('rect',{x:x(Math.min(row.from,row.to)),y:y+18,width:width+'%',height:6,rx:2,fill:row.color});
        rect.append(svgEl('title',{},row.label+': '+row.value+' 억원'));
        svg.append(rect);
      }
      svg.append(svgEl('line',{x1:x(0),x2:x(0),y1:y+16,y2:y+26,stroke:'var(--fi74-chart-axis)'}));
    });
    return svg;
  }
  function formulaLink(card,label,id) {
    const button=make('button',label);
    button.type='button';
    button.setAttribute('aria-controls',id);
    button.addEventListener('click',()=>{
      const detail=byId(id);
      if(!detail)return;
      detail.open=true;
      detail.querySelector('summary').focus();
      detail.scrollIntoView({block:'center'});
    });
    card.append(button);
  }
  let lastVal=null;
  function renderValuation() {
    const output=byId('valOutput'), anchor=byId('valCards');
    if(!output||!anchor)return;
    const r=typeof valResult==='object'?valResult:null;
    let container=byId('fiPreviewValCharts');
    if(output.hidden||!r) {container?.remove();lastVal=null;return;}
    if(lastVal===r&&container)return;
    if(!container){container=make('div',null,'fi-preview-analysis-grid');container.id='fiPreviewValCharts';anchor.after(container);}
    container.replaceChildren();
    lastVal=r;
    const source=byId('valSource')?.textContent||'';
    const meta=byId('valMeta')?.textContent||'';
    const note='단위: 억원 · 사용자 가정 기반 산출';
    const context=make('p',meta+' · '+source.split(' · ')[0],'fi-preview-val-context');
    container.append(context);
    if(Array.isArray(r.forecast)&&r.forecast.length&&r.forecast.every(f=>finite(f.fcff))) {
      const card=panel('예측 FCFF',note);
      card.dataset.fiPreviewForecast='true';
      const rows=r.forecast.map(f=>({label:f.i+'년 차',from:0,to:f.fcff,value:f.fcff,color:f.fcff<0?'var(--fi74-chart-neg)':'var(--fi74-chart-primary)'}));
      plot(card,drawSteps(rows,'예측 FCFF, 단위 억원'));
      formulaLink(card,'FCFF 산식 보기','fi743Year1');
      container.append(card);
    }
    if([r.pv,r.tv,r.ev].every(finite)) {
      const rows=[{label:'FCFF PV',from:0,to:r.pv,value:r.pv,color:'var(--fi74-chart-secondary)'},
        {label:'영구가치 PV',from:r.pv,to:r.ev,value:r.tv,color:'var(--fi74-chart-primary)',connect:true},
        {label:'영업가치',from:0,to:r.ev,value:r.ev,color:'var(--fi74-ink)'}];
      if(r.bridge&&[r.p?.debt,r.p?.nonop,r.p?.claims,r.equity].every(finite)){
        const afterDebt=r.ev-r.p.debt, afterAssets=afterDebt+r.p.nonop;
        if([afterDebt,afterAssets].every(finite))rows.push(
          {label:'이자부채',from:r.ev,to:afterDebt,value:-r.p.debt,color:'var(--fi74-chart-neg)',connect:true},
          {label:'비영업자산',from:afterDebt,to:afterAssets,value:r.p.nonop,color:'var(--fi74-chart-primary)',connect:true},
          {label:'기타 청구권',from:afterAssets,to:r.equity,value:-r.p.claims,color:'var(--fi74-chart-neg)',connect:true},
          {label:'지분가치',from:0,to:r.equity,value:r.equity,color:'var(--fi74-ink)'});
      }
      const card=panel('DCF 누적 가치 브리지',note+' · '+(rows.length===3?'지분가치 브리지 미입력 또는 표시 불가':'차감·가산 항목과 소계'));
      card.dataset.fiPreviewBridge='true';
      plot(card,drawSteps(rows,'DCF 누적 가치 브리지, 단위 억원'));
      const list=make('dl',null,'fi-preview-bridge-values');
      for(const row of rows){const dt=make('dt',row.label);const dd=make('dd',fmt(row.value)+' 억원');dd.title=String(row.value)+' 억원';list.append(dt,dd);}
      card.append(list);
      formulaLink(card,'영업가치 산식 보기','fi743EV');
      container.append(card);
    }
  }
  let lastCmp=null;
  function renderComparison() {
    const output=byId('cmpContent'),anchor=byId('cmpChart');
    if(!output||!anchor)return;
    const state=typeof cmpData==='object'?cmpData:null;
    let container=byId('fiPreviewCmpCharts');
    if(output.hidden||!state){container?.remove();lastCmp=null;return;}
    if(lastCmp===state&&container)return;
    if(!container){container=make('section',null,'fi-preview-analysis-card');container.id='fiPreviewCmpCharts';anchor.after(container);}
    container.replaceChildren();lastCmp=state;
    container.append(make('h3','핵심 지표 동시 비교'),make('p',(state.sample?'가상 데이터 · 실제 공시 아님':'기존 비교 결과 · 원본 출처는 아래 표 참조')+' · '+state.year+'년 · '+state.fs+' · 지표별 독립 축','fi-preview-chart-note'));
    const grid=make('div',null,'fi-preview-analysis-grid');
    for(const key of ['rev','op','m2','m0','m1','m4']){
      const d=trendDefs.find(x=>x.key===key);if(!d)continue;
      const values=[cmpVal(state.a,d),cmpVal(state.b,d)];
      const cur=cmpCurrency(),unit=d.kind==='ratio'?'%':cur==='KRW'?'억원 (KRW)':cur||'통화 비교 불가';
      const cell=panel(d.label,unit);
      const max=Math.max(1,...values.filter(finite).map(Math.abs));
      for(const [i,item] of [state.a,state.b].entries()){
        const row=make('div',null,'fi-preview-compare-row');
        const track=make('div',null,'fi-preview-compare-track');
        const v=values[i];const val=finite(v)?cmpFmt(v,d):'—';
        if(finite(v)){
          const bar=make('i',null,i?'fi-preview-bar-b':'fi-preview-bar-a');
          const w=Math.abs(v)/max*50;
          bar.style.left=(v<0?50-w:50)+'%';bar.style.width=w+'%';track.append(bar);
        }
        track.setAttribute('aria-hidden','true');
        row.append(make('span',item.name),track,make('strong',val));cell.append(row);
      }
      grid.append(cell);
    }
    container.append(grid);
  }
  function watch(id,fn,options) {
    const el=byId(id);if(!el)return;
    new MutationObserver(fn).observe(el,options);
  }
  watch('valCards',renderValuation,{childList:true});
  watch('valOutput',renderValuation,{attributes:true,attributeFilter:['hidden']});
  watch('cmpTable',renderComparison,{childList:true});
  watch('cmpContent',renderComparison,{attributes:true,attributeFilter:['hidden']});
  renderValuation();renderComparison();
})();
