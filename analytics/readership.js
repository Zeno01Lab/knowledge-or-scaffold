(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const stats = window.B10Counter;
  const positions = window.B10_REGIONS || {};
  const digits = new Intl.NumberFormat('en');
  const date = new Intl.DateTimeFormat('en', {month:'short', day:'numeric', timeZone:'UTC'});
  const time = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:'UTC'});
  const year = new Intl.DateTimeFormat('en', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const names = typeof Intl.DisplayNames==='function' ? new Intl.DisplayNames(['en'],{type:'region'}) : null;
  const format = n => digits.format(n);
  const word = (n,s) => format(n)+' '+s+(n===1?'':'s');
  const label = (cc) => cc==='XX' ? 'Unassigned' : names?.of(cc) || cc;
  const svg = (tag,attributes) => {
    const x = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attributes)) x.setAttribute(k,v);
    return x;
  };
  const make = (tag,text) => {
    const x = document.createElement(tag);
    if (text != null) x.textContent=text;
    return x;
  };
  let state,range=7,expanded=false,requestId=0;
  const rank = el('rank'), map = el('dots'), place = el('place');
  const marks = new Map();
  let pinned='';
  const position = cc => {
    const xy=positions[cc];
    place.hidden=!(xy && marks.has(cc));
    if (place.hidden) return;
    const rect=map.getBoundingClientRect(), x=xy[0]*rect.width/960, y=xy[1]*rect.height/450;
    place.textContent=marks.get(cc).description;
    place.style.left='0px';
    place.style.top='0px';
    const w=place.offsetWidth,h=place.offsetHeight;
    place.style.left=Math.max(0,Math.min(x-w/2,rect.width-w))+'px';
    place.style.top=(y-h>18?y-h-15:y+14)+'px';
  };
  function select(cc){
    for (const [key,item] of marks) {
      item.dot?.classList.toggle('selected',key===cc);
      item.row.classList.toggle('selected',key===cc);
      if(item.dot)item.row.setAttribute('aria-pressed',String(pinned===key));
    }
    position(cc);
  }
  function bind(node,cc){
    node.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')select(cc)});
    node.addEventListener('pointerleave',()=>select(pinned));
    node.addEventListener('focus',()=>select(cc));
    node.addEventListener('blur',()=>select(pinned));
    node.addEventListener('click',()=>{
      pinned=pinned===cc?'':cc;
      select(pinned);
    });
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){pinned='';select('')}});
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.origins')){pinned='';select('')}
  });
  window.addEventListener('resize',()=>select(pinned));
  function geography(){
    rank.replaceChildren(); map.replaceChildren(); marks.clear();pinned='';place.hidden=true;
    const entries=state.regions.filter(r=>r.views>0).sort((a,b)=>b.views-a.views||a.code.localeCompare(b.code));
    const known=entries.filter(r=>positions[r.code]), max=known[0]?.views||1;
    el('map-title').textContent=known.length ? 'Views from '+word(known.length,'region') : 'Where readers are';
    el('empty').hidden=!!entries.length;
    el('partial').hidden=!state.partial;
    el('caption').textContent='Each stone marks a country or region. Larger stones represent more views.';
    if(entries.length!==known.length)el('caption').textContent+=' Unmapped views appear in the list only.';
    const shown=expanded?entries:entries.slice(0,7);
    for(const item of entries){
      const {code,views}=item, description=label(code)+' · '+word(views,'view'), xy=positions[code];
      const li=make('li'),row=make(xy?'button':'span');
      if(xy){
        row.type='button';
        row.setAttribute('aria-label',description);
        row.setAttribute('aria-pressed','false');
        row.style.setProperty('--part',(100*views/entries[0].views).toFixed(2)+'%');
        bind(row,code);
      }else row.className='place-row';
      row.append(make('span',label(code)),make('b',format(views)));
      li.append(row);
      if(shown.includes(item))rank.append(li);
      let dot;
      if(xy){
        const r=5+10*Math.sqrt(views/max);
        dot=svg('g',{transform:'translate('+xy.join(' ')+')'});
        dot.append(svg('circle',{r:Math.max(17,r+3),fill:'transparent'}),svg('circle',{class:'halo',r:r+3}),svg('circle',{class:'stone',r}));
        bind(dot,code);
        map.append(dot);
      }
      marks.set(code,{row,dot,description});
    }
    el('more').hidden=entries.length<=7;
    el('more').textContent=expanded?'Show fewer':'Show all '+format(entries.length);
    el('more').setAttribute('aria-expanded',String(expanded));
  }
  el('more').addEventListener('click',()=>{expanded=!expanded;geography()});
  const dayOf = d => new Date(d+'T00:00:00Z');
  const compact=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
  async function timeline(){
    const id=++requestId;
    const bars=el('bars'),scales=el('scales');
    for(const b of el('ranges').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.days)===range));
    el('readout').textContent='Loading daily counts…';
    const days=await stats.history(state.asOf,range,state.todayViews);
    if(id!==requestId)return;
    bars.replaceChildren();scales.replaceChildren();
    bars.dataset.span=range;
    const peak=Math.max(2,...days.map(d=>d.views));
    const unit=10**Math.max(0,Math.floor(Math.log10(peak))-1);
    const top=2*Math.ceil(peak/(2*unit))*unit;
    for(const count of [0,top/2,top]){
      const line=make('i');line.style.bottom=100*count/top+'%';
      line.append(make('span',compact.format(count)));
      scales.append(line);
    }
    const buttons=[];
    let current;
    const highlight=i=>{
      if(current){current.classList.remove('current');current.tabIndex=-1;}
      current=buttons[i];current.classList.add('current');current.tabIndex=0;
      el('readout').textContent=current.getAttribute('aria-label');
    };
    days.forEach(({day,views},i)=>{
      const b=make('button');b.type='button';b.tabIndex=-1;
      const before=day<state.since;
      const desc=before?'Before counting began':views===null?'Count unavailable':word(views,'view');
      if(before||views===null)b.className='untracked';
      b.setAttribute('aria-label',date.format(dayOf(day))+' · '+desc);
      b.style.setProperty('--views',100*views/top+'%');
      for(const evt of ['pointerenter','focus','click'])b.addEventListener(evt,()=>highlight(i));
      b.addEventListener('keydown',e=>{
        const j={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:days.length-1}[e.key];
        if(!Number.isInteger(j))return;
        e.preventDefault();buttons[Math.max(0,Math.min(j,days.length-1))].focus()
      });
      bars.append(b);buttons.push(b);
    });
    highlight(days.length-1);
    el('start').textContent=date.format(dayOf(days[0].day));
    el('last').textContent=date.format(dayOf(days[days.length-1].day));
    el('since').textContent='Counting since '+year.format(dayOf(state.since))+'. Days begin at midnight UTC.';
  }
  el('ranges').addEventListener('click',e=>{
    if(!state||!e.target.matches('[data-days]'))return;
    range=Number(e.target.dataset.days);timeline()
  });
  function render(){
    el('people').hidden=state.visitors===null;
    el('visitors').textContent=format(state.visitors);
    el('visit-label').textContent=state.visitors===1?'visitor':'visitors';
    el('views').textContent=format(state.views);
    el('view-label').textContent=state.views===1?'view':'views';
    el('today').textContent=state.todayViews===null?'':word(state.todayViews,'view')+' today';
    geography();timeline();
    el('updated').textContent='Updated '+time.format(new Date(state.asOf))+' UTC';
  }
  async function refresh(){
    el('refresh').disabled=true;
    try{
      state=await stats.read();
      el('content').hidden=false;
      el('unavailable').hidden=true;
      render();
    }catch{
      el('updated').textContent=state?'Showing the last update':'No update available';
      el('unavailable').hidden=false;
    }finally{el('refresh').disabled=false}
  }
  function preference(){
    const mode=stats.preference();
    el('opt').hidden=!['in','out'].includes(mode);
    el('opt').textContent=mode==='out'?'Allow counting':'Exclude this browser';
    el('preference').textContent=({signal:'Your browser has requested no tracking.',storage:'Storage is disabled. To opt out, enable Do Not Track or Global Privacy Control.',out:'This browser is excluded.',in:''})[mode];
  }
  el('opt').addEventListener('click',()=>{stats.opt(stats.preference()!=='out');preference()});
  el('refresh').addEventListener('click',refresh);
  window.addEventListener('storage',preference);
  function openInfo(){
    if(location.hash==='#privacy'){
      el('privacy').open=true;
      el('privacy').scrollIntoView({block:'start'});
    }
  }
  window.addEventListener('hashchange',openInfo);
  preference();openInfo();refresh().then(openInfo);
})();
