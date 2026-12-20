(() => {
  'use strict';
  // Public Count API prefix. It distinguishes this project, not a visitor or a secret.
  const prefix='b10_36cff4cee6e34530be4f_';
  const api='https://countapi.mileshilliard.com/api/v1/';
  const launch='2026-12-20';
  const exclusion='b10.readership.excluded.v1', seen='b10.readership.seen.v1';
  const link=document.getElementById('readership');
  const live=location.origin==='https://zeno01lab.github.io';
  const main=/^\/knowledge-or-scaffold\/(?:index\.html)?$/.test(location.pathname);
  const report=/^\/knowledge-or-scaffold\/analytics\/(?:index\.html)?$/.test(location.pathname);
  const day = t=>new Date(t).toISOString().slice(0,10);
  const browserSignal=()=>navigator.globalPrivacyControl===true || [navigator.doNotTrack,window.doNotTrack].some(v=>v==='1'||v==='yes');
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  function preference(){
    if(browserSignal())return 'signal';
    try{return localStorage.getItem(exclusion)==='1'?'out':'in'}catch{return 'storage'}
  }
  function opt(value){
    try{if(value)localStorage.setItem(exclusion,'1');else localStorage.removeItem(exclusion)}catch{}
  }

  // No query parameters from the project, page referrers, identifiers or cookies are sent.
  async function json(url,missing=false,keepalive=false){
    const ctrl=new AbortController(), timeout=setTimeout(()=>ctrl.abort(),6500);
    try {
      const r=await fetch(url,{cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',
        redirect:'error',mode:'cors',signal:ctrl.signal,keepalive});
      if(missing && r.status===404){
        const absent=await r.json();
        if(absent.error==='Key not found')return {value:0};
      }
      if(!r.ok)throw Error('Count unavailable');
      return await r.json();
    }finally{clearTimeout(timeout)}
  }
  async function number(method,key,value){
    if(!live||!(report||main)||(!main&&method!=='get'))throw Error('Outside project');
    const name=prefix+key;
    const data=await json(api+method+'/'+name+(method==='set'?'?value='+value:''),method==='get',main);
    const n=Number(data.value);
    if(!integer(n)||data.value==null||(data.key&&data.key!==name))throw Error('Invalid count');
    return n;
  }
  const get=key=>number('get',key);
  const hit=key=>number('hit',key);
  const set=(key,n)=>number('set',key,n);
  const digit=cc=>(cc.charCodeAt(0)-65)*26+cc.charCodeAt(1)-64;
  const decode=n=>String.fromCharCode(65+Math.floor((n-1)/26),65+(n-1)%26);
  const maxSlots=320;
  async function regionCode(){
    // Discard every response field except the two-letter country/region.
    const code=(await json('https://api.country.is/',false,true)).country;
    return typeof code==='string'&&/^[A-Z]{2}$/.test(code)&&code!=='XX'?code:null;
  }
  // Register each region once so the map only reads regions with actual traffic.
  // Slots contain just a numeric encoding of a country code. They carry no visit data.
  async function recordRegion(code){
    if(!code||preference()==='out'||browserSignal())return;
    const n=await hit('geo_'+code);
    if(n!==1){
      // Sparse repair after an interrupted first load. Duplicate slots are de-duplicated on read.
      if(n!==2 && n!==3 && (n<8 || !Number.isInteger(Math.log2(n))))return;
      if(await get('listed_'+code))return;
    }
    const slot=await hit('regions');
    if(slot<1||slot>maxSlots)return;
    const id=digit(code);
    if(await set('slot_'+slot,id)===id)await set('listed_'+code,slot);
  }
  const quiet=work=>work.catch(()=>null);
  async function readers(){
    if(preference()==='out'||browserSignal())return null;
    let first=false;
    try{
      first=localStorage.getItem(seen)!=='1';
      if(first)localStorage.setItem(seen,'1');
    }catch{first=false}
    // On a failed write the response may just have been lost. Never retry the increment.
    return first ? hit('visitors') : get('visitors');
  }
  function display(views,visitors){
    const unit=(n,s)=>n.toLocaleString('en')+' '+s+(n===1?'':'s');
    const parts=[];
    if(integer(visitors)&&visitors<=views)parts.push(unit(visitors,'visitor'));
    if(integer(views))parts.push(unit(views,'view'));
    if(!parts.length)return;
    const text=parts.join(' · ');
    link.querySelector('span').textContent=text;
    link.setAttribute('aria-label',text+'. Open readership map and trends');
  }
  async function count(){
    if(!live||!main||browserSignal()||preference()==='out')return;
    const place=quiet(regionCode());
    const view=await quiet(hit('views'));
    if(!integer(view))return;
    const estimate=navigator.locks?.request ? navigator.locks.request('b10.readership',readers) : readers();
    // A new hash, replay, chart interaction or page restoration is never a second view.
    quiet(hit('day_'+day(Date.now())));
    quiet(place.then(recordRegion));
    display(view,await quiet(estimate));
  }
  async function limited(items,task,workers=4){
    let cursor=0;
    const out=Array(items.length);
    const next=async()=>{while(cursor<items.length){
      const index=cursor++;
      out[index]=await quiet(task(items[index]));
    }};
    await Promise.all(Array.from({length:Math.min(workers,items.length)},next));
    return out;
  }
  // Only public, aggregated counters are read on the dashboard. Never call /hit here.
  const slotCache=new Map(), past=new Map();
  async function read(){
    if(!live||!report)throw Error('Outside report');
    const now=Date.now(),today=day(now);
    const [views,visitors,numberOfSlots,todayViews]=await Promise.all([get('views'),quiet(get('visitors')),quiet(get('regions')),quiet(get('day_'+today))]);
    const total=Math.min(numberOfSlots||0,views,maxSlots);
    const slots=await limited(Array.from({length:total},(_,n)=>n+1),async i=>{
      if(slotCache.has(i))return slotCache.get(i);
      const value=await get('slot_'+i);
      if(value<1||value>676)return null;
      const key=decode(value);
      if(!Object.hasOwn(window.B10_REGIONS||{},key))return null;
      slotCache.set(i,key);
      return key;
    });
    const regions=await limited([...new Set(slots.filter(Boolean))],async code=>({code,views:await get('geo_'+code)}));
    const valid=regions.filter(item=>item && item.views>0 && item.views<=views);
    const mapped=valid.reduce((sum,r)=>sum+r.views,0);
    const partial=numberOfSlots===null||numberOfSlots>total||slots.includes(null)||regions.includes(null)||mapped>views;
    if(mapped<views)valid.push({code:'XX',views:views-mapped});
    return {asOf:new Date(now).toISOString(),since:launch,visitors:visitors<=views?visitors:null,views,todayViews,regions:valid,partial};
  }
  async function history(asOf,n,todayViews){
    const current=asOf.slice(0,10),end=Date.parse(current+'T00:00:00Z');
    const dates=Array.from({length:n},(_,i)=>day(end-86400000*(n-i-1)));
    const rows=await limited(dates,async d=>{
      if(d===current)return {day:d,views:todayViews};
      if(d<launch)return {day:d,views:null};
      if(!past.has(d))past.set(d,await get('day_'+d));
      return {day:d,views:past.get(d)};
    },3);
    return rows.map((r,i)=>r||{day:dates[i],views:null});
  }
  if(!link){window.B10Counter={read,history,preference,opt};return}
  if(!live||!main){link.hidden=true;return}
  let started=false;
  function visible(){
    if(started||document.visibilityState!=='visible'||document.prerendering)return;
    started=true;
    document.removeEventListener('visibilitychange',visible);
    document.removeEventListener('prerenderingchange',visible);
    quiet(count());
  }
  document.addEventListener('visibilitychange',visible);
  document.addEventListener('prerenderingchange',visible);
  visible();
})();
