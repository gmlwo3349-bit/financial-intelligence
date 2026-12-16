import { chromium, webkit } from 'playwright';
const urls=process.argv.slice(2);
if(urls.length!==2||urls.some(s=>!/^http:\/\/127\.0\.0\.1:\d+$/u.test(s)))throw Error('Expected baseline and candidate loopback origins');
const widths=(process.env.FI_WIDTHS||'1440,390').split(',').map(Number);
const diag=process.env.FI_PROFILE==='1';
const n=24, warm=4;
const sum=x=>x.reduce((a,b)=>a+b,0);
const q=(v)=>Object.fromEntries([.5,.75,.95].map(p=>['p'+p*100,+[...v].sort((a,b)=>a-b)[Math.ceil(p*v.length)-1].toFixed(3)]));
const data=[];
const sample=i=>[
 {sj_div:'IS',account_id:'ifrs-full_Revenue',account_nm:'매출액',thstrm_amount:String(1000+i),frmtrm_amount:'870'},
 {sj_div:'IS',account_id:'dart_OperatingIncomeLoss',account_nm:'영업이익',thstrm_amount:String(110+i),frmtrm_amount:'95'},
 ...Array.from({length:110},(_,j)=>({sj_div:'BS',account_id:'fixture_'+j,account_nm:'가상 세부계정 '+j,thstrm_amount:'10',frmtrm_amount:'8'})),
].map(x=>({...x,currency:'USD',bsns_year:'2025',reprt_code:'11011',fs_div:'CFS'}));
for(const [name,type] of [['chromium',chromium],['webkit',webkit]]){
 if(process.env.FI_PERF_ENGINE&&name!==process.env.FI_PERF_ENGINE)continue;
 const browser=await type.launch(name==='chromium'&&process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});
 try{
  for(const width of widths){
   const cases=[];
   for(const [version,url] of urls.entries()){
    const context=await browser.newContext({viewport:{width,height:width<500?844:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'});
    let blocked=0;
    await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===url&&!u.pathname.startsWith('/api/'))return r.continue();blocked++;return r.abort();});
    const page=await context.newPage();
    await page.addInitScript(profile=>{
     let active=null;
     const native=MutationObserver;
     if(profile){
      const running=(part,fn)=>{
       const x=active;if(!x)return fn();
       const t=performance.now();
       try{return fn();}finally{x[part]+=performance.now()-t;x[part+'Calls']++;}
      };
      window.MutationObserver=class extends native{constructor(fn){super((records,observer)=>running('observer',()=>fn(records,observer)));}};
      for(const [proto,key] of [[Element.prototype,'innerHTML'],[Node.prototype,'textContent'],[Element.prototype,'className']]){
       const d=Object.getOwnPropertyDescriptor(proto,key);
       if(d?.set)Object.defineProperty(proto,key,{...d,set(v){return running('domWrite',()=>d.set.call(this,v));}});
      }
      for(const [proto,key] of [[Element.prototype,'replaceChildren'],[Element.prototype,'setAttribute'],[Node.prototype,'appendChild']]){
       const fn=proto[key];if(fn)proto[key]=function(...a){return running('domWrite',()=>fn.apply(this,a));};
      }
     }
     window.fiProfileSample=amount=>{
      if(!window.fiProbeAnalyzed){
       let y=0;const f=analyze;
       analyze=function(...a){y++;return f.apply(this,a);};window.fiProbeAnalyzed=()=>y;
      }
      window.fiProfileResult=new Promise((resolve,reject)=>{
       const field=document.getElementById('file');
       const selector='[data-fi74-kpi-row=op] .fi74-ledger-curr-val';
       const timer=setTimeout(()=>reject(Error('No updated cell: '+amount)),12000);
       field.addEventListener('change',()=>{
        const start=performance.now(),from=window.fiProbeAnalyzed();
        active={observer:0,observerCalls:0,domWrite:0,domWriteCalls:0};
        const mo=new native(()=>{
         const output=document.querySelector(selector);
         if(output?.textContent!==String(amount))return;
         mo.disconnect();
         const dom=performance.now()-start;
         requestAnimationFrame(()=>{
          const frame=performance.now()-start;
          let layoutRead=0;
          if(profile){const lt=performance.now();output.getBoundingClientRect();document.documentElement.scrollWidth;layoutRead=performance.now()-lt;}
          requestAnimationFrame(()=>{
           const paint=performance.now()-start, x=active;active=null;clearTimeout(timer);
           resolve({...x,dom,frameWait:frame-dom,frameInterval:paint-frame,layoutRead,paint,engineCalls:window.fiProbeAnalyzed()-from});
          });
         });
        });
        mo.observe(document.querySelector('#fi74OvLedgerBody'),{childList:true,characterData:true,subtree:true});
       },{capture:true,once:true});
      });
     };
    },diag);
    const cdp=diag&&name==='chromium'?await context.newCDPSession(page):null;
    if(cdp)await cdp.send('Performance.enable');
    await page.goto(url);await page.locator('#fi74OvLedgerBody tr').first().waitFor();
    cases.push({version:version?'candidate':'baseline',page,cdp,getBlocked:()=>blocked,context,rows:[]});
   }
   for(let i=0;i<n+warm;i++){
    // Alternate access order each paired round: AB BA AB BA.
    for(const c of i%2===0?cases:[...cases].reverse()){
     const {page,cdp}=c;await page.bringToFront();
     const metric=async()=>cdp?Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])):{};
     const before=await metric(),blocked=c.getBlocked();
     await page.evaluate(x=>{window.fiProfileSample(x);},110+i);
     await page.locator('#file').setInputFiles({name:'fi-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample(i)))});
     const x=await page.evaluate(()=>window.fiProfileResult),after=await metric();
     if(i>=warm)c.rows.push({...x,blocked:c.getBlocked()-blocked,...Object.fromEntries(
      ['LayoutDuration','RecalcStyleDuration','ScriptDuration','LayoutCount'].filter(k=>k in after).map(k=>[k,(after[k]-before[k])*(k==='LayoutCount'?1:1000)])
     )});
    }
   }
   for(const {rows,version,context} of cases){
    data.push({engine:name,version,width,browserVersion:browser.version(),n:rows.length,profile:diag,
     ...Object.fromEntries(Object.keys(rows[0]).map(k=>[k,q(rows.map(r=>r[k]))])),blockedTotal:sum(rows.map(r=>r.blocked)),rows});
    await context.close();
   }
  }
 }finally{await browser.close();}
}
console.log(JSON.stringify({ordering:'AB/BA paired warm runs; each round same new local JSON',data},null,2));
