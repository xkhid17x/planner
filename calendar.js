(function(){
 const ok=r=>{if(r&&r.error)throw r.error;return r?r.data:null};
 let events=[], year=(new Date()).getFullYear(), month=(new Date()).getMonth(), selected=null;
 const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const DOW=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const pad=n=>String(n).padStart(2,'0');
 const toDate=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
 const parseISODate=s=>{const m=String(s||'').match(/^(\d{4})(\d{2})(\d{2})/); if(!m) return null; return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));};
 const addDays=(d,n)=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()); x.setDate(x.getDate()+n); return x;};
 const sameDay=(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();
 const monthKey=(y,m)=>y+'-'+pad(m+1);
 const esc=s=>String(s||'');

 function unfold(text){
  return String(text||'').replace(/\r\n[ \t]/g,'').replace(/\n[ \t]/g,'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
 }
 function parseICS(text){
  const lines=unfold(text).split('\n');
  const out=[]; let cur=null;
  for(const raw of lines){
    const line=raw.trimEnd(); if(!line) continue;
    if(line==='BEGIN:VEVENT'){ cur={}; continue; }
    if(line==='END:VEVENT'){ if(cur) out.push(cur); cur=null; continue; }
    if(!cur) continue;
    const idx=line.indexOf(':'); if(idx<0) continue;
    const left=line.slice(0,idx); const value=line.slice(idx+1);
    const parts=left.split(';'); const name=parts[0].toUpperCase();
    const params={};
    for(let i=1;i<parts.length;i++){ const p=parts[i]; const eq=p.indexOf('='); if(eq<0) params[p.toUpperCase()]=true; else params[p.slice(0,eq).toUpperCase()]=p.slice(eq+1); }
    // keep first unless multiple (EXDATE can repeat)
    if(name==='EXDATE'){
      cur.EXDATE = (cur.EXDATE||[]).concat({params,value});
    } else if(!(name in cur)) {
      cur[name]={params,value};
    } else {
      // preserve additional values for rare repeated props
      const k=name+'__EXTRA'; cur[k]=(cur[k]||[]).concat({params,value});
    }
  }
  return out;
 }
 function decodeText(v){
  return String(v||'').replace(/\\n/ig,'\n').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\');
 }
 function parseDateValue(prop){
  if(!prop) return null;
  const v=String(prop.value||'').trim();
  const p=prop.params||{};
  // all-day date
  if(p.VALUE==='DATE' || /^\d{8}$/.test(v)){
    const d=parseISODate(v); if(!d) return null;
    return {type:'date', date:d, local:toDate(d)};
  }
  // date-time
  const m=v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if(m){
    const y=+m[1], mo=+m[2]-1, da=+m[3], h=+m[4], mi=+m[5], s=+m[6], z=!!m[7];
    let dt;
    if(z) dt=new Date(Date.UTC(y,mo,da,h,mi,s));
    else {
      // floating / TZID: treat as local wall-clock (best for personal planner)
      dt=new Date(y,mo,da,h,mi,s);
    }
    return {type:'datetime', dt, localDate:toDate(dt)};
  }
  // fallback YYYYMMDD
  const d=parseISODate(v);
  if(d) return {type:'date', date:d, local:toDate(d)};
  return null;
 }

 function parseRRULE(v){
  const out={};
  for(const part of String(v||'').split(';')){
    const eq=part.indexOf('='); if(eq<0) continue;
    out[part.slice(0,eq).toUpperCase()]=part.slice(eq+1);
  }
  if(out.INTERVAL) out.INTERVAL=Math.max(1,parseInt(out.INTERVAL,10)||1); else out.INTERVAL=1;
  if(out.COUNT) out.COUNT=Math.max(1,parseInt(out.COUNT,10)||1);
  if(out.UNTIL) out.UNTIL=parseDateValue({params:{},value:out.UNTIL});
  if(out.BYDAY) out.BYDAY=out.BYDAY.split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);
  if(out.BYMONTHDAY) out.BYMONTHDAY=out.BYMONTHDAY.split(',').map(x=>parseInt(x,10)).filter(x=>!isNaN(x));
  if(out.BYMONTH) out.BYMONTH=out.BYMONTH.split(',').map(x=>parseInt(x,10)).filter(x=>!isNaN(x));
  return out;
 }
 const WD={SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
 function parseByDay(list){
  const out=[];
  for(const tok of (list||[])){
    const m=tok.match(/^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/);
    if(m) out.push({nth:m[1]?parseInt(m[1],10):0, wd:WD[m[2]]});
  }
  return out;
 }
 function daysInMonth(y,m){ return new Date(y,m+1,0).getDate(); }
 function nthWeekday(y,m,wd,nth){
  if(nth>0){ const first=new Date(y,m,1); const delta=(wd-first.getDay()+7)%7; return new Date(y,m,1+delta+(nth-1)*7); }
  const last=new Date(y,m,daysInMonth(y,m)); const delta=(last.getDay()-wd+7)%7; return new Date(y,m,last.getDate()-delta-( -nth-1)*7);
 }

 function exdateSet(ev){
  const set=new Set();
  for(const ex of (ev.EXDATE||[])){
    const vals=String(ex.value||'').split(',');
    for(const v of vals){
      const pv=parseDateValue({params:ex.params||{}, value:v.trim()});
      if(!pv) continue;
      if(pv.type==='date') set.add('D:'+pv.local);
      else set.add('T:'+pv.dt.toISOString());
    }
  }
  return set;
 }
 function isExcluded(ex, occ, allDay){
  if(allDay) return ex.has('D:'+toDate(occ.startDate));
  // match by instant; also be lenient by local minute key
  if(ex.has('T:'+occ.startDt.toISOString())) return true;
  const k = occ.startDt.toISOString().slice(0,16);
  for(const v of ex){ if(v.startsWith('T:') && v.slice(2,18)===k) return true; }
  return false;
 }

 function eventOccurrences(ev, rangeStart, rangeEnd){
  const status=String(ev.STATUS?.value||'').toUpperCase();
  if(status==='CANCELLED') return [];
  const dtStart=parseDateValue(ev.DTSTART); if(!dtStart) return [];
  const allDay = dtStart.type==='date';
  const dtEnd=parseDateValue(ev.DTEND);
  let durationMs=0, durationDays=0;
  let baseStartDate, baseEndDate, baseStartDt, baseEndDt;
  if(allDay){
    baseStartDate=dtStart.date;
    baseEndDate = dtEnd ? dtEnd.date : addDays(baseStartDate,1); // DTEND exclusive
    if(!(baseEndDate>baseStartDate)) baseEndDate=addDays(baseStartDate,1);
    durationDays = Math.round((baseEndDate-baseStartDate)/86400000);
  } else {
    baseStartDt=dtStart.dt;
    baseEndDt = dtEnd ? dtEnd.dt : new Date(baseStartDt.getTime()+60*60*1000);
    if(!(baseEndDt>baseStartDt)) baseEndDt=new Date(baseStartDt.getTime()+60*60*1000);
    durationMs = baseEndDt - baseStartDt;
  }

  const ex = exdateSet(ev);
  const rrule = ev.RRULE ? parseRRULE(ev.RRULE.value) : null;
  const occs=[];
  const pushOcc=(startDateObj,startDtObj, occIdDate)=>{
    let occ;
    if(allDay){
      const s=startDateObj; const e=addDays(s,durationDays);
      occ={allDay:true, startDate:s, endDate:e, startDt:new Date(s.getFullYear(),s.getMonth(),s.getDate()), endDt:new Date(e.getFullYear(),e.getMonth(),e.getDate())};
    } else {
      const s=startDtObj; const e=new Date(s.getTime()+durationMs);
      occ={allDay:false, startDate:new Date(s.getFullYear(),s.getMonth(),s.getDate()), endDate:new Date(e.getFullYear(),e.getMonth(),e.getDate()), startDt:s, endDt:e};
    }
    // range overlap
    const occEndExclusive = occ.allDay ? occ.endDate : occ.endDt;
    const occStart = occ.allDay ? occ.startDate : occ.startDt;
    if(occEndExclusive <= rangeStart || occStart >= rangeEnd) return;
    if(isExcluded(ex, occ, allDay)) return;
    occs.push(occ);
  };

  if(!rrule){
    pushOcc(baseStartDate, baseStartDt);
    return finalizeOccs(ev, occs, allDay);
  }

  const freq=String(rrule.FREQ||'').toUpperCase();
  const interval=rrule.INTERVAL||1;
  const until = rrule.UNTIL ? (rrule.UNTIL.type==='date' ? new Date(rrule.UNTIL.date.getFullYear(),rrule.UNTIL.date.getMonth(),rrule.UNTIL.date.getDate(),23,59,59) : rrule.UNTIL.dt) : null;
  const count = rrule.COUNT || Infinity;
  let produced=0;

  const withinUntil = (d)=> !until || d <= until;
  const startLimit = rangeEnd;
  const maxIter = 5000; let iter=0;

  const makeTimed=(d)=> new Date(d.getFullYear(),d.getMonth(),d.getDate(), baseStartDt.getHours(), baseStartDt.getMinutes(), baseStartDt.getSeconds());

  if(freq==='DAILY'){
    let cur = allDay ? new Date(baseStartDate) : new Date(baseStartDt);
    // fast-forward
    while(iter++<maxIter && produced<count && withinUntil(cur) && cur < startLimit){
      const occStart = allDay? new Date(cur.getFullYear(),cur.getMonth(),cur.getDate()) : new Date(cur);
      const occEndEx = allDay? addDays(occStart,durationDays) : new Date(occStart.getTime()+durationMs);
      if(occEndEx > rangeStart) { pushOcc(allDay?occStart:null, allDay?null:occStart); produced++; }
      else { produced++; /* still counts as occurrence in series */ }
      if(allDay) cur=addDays(cur, interval); else cur=new Date(cur.getTime()+interval*86400000);
    }
  } else if(freq==='WEEKLY'){
    const byDays = parseByDay(rrule.BYDAY);
    const days = byDays.length ? byDays.map(x=>x.wd) : [ (allDay?baseStartDate:baseStartDt).getDay() ];
    // week anchor: Monday of base week
    const base = allDay?baseStartDate:baseStartDt;
    const baseDow=(base.getDay()+6)%7; // Mon=0
    let week0 = addDays(new Date(base.getFullYear(),base.getMonth(),base.getDate()), -baseDow);
    let w=0;
    outer: while(iter++<maxIter && produced<count){
      const weekStart = addDays(week0, w*7*interval);
      // generate selected days in this week (Mon..Sun order)
      const dayList = days.map(wd=>{ const idx=(wd+6)%7; return addDays(weekStart, idx); }).sort((a,b)=>a-b);
      let anyInRange=false;
      for(const d of dayList){
        const occStartDate = new Date(d.getFullYear(),d.getMonth(),d.getDate());
        const occStartDt = allDay? null : makeTimed(occStartDate);
        const actualStart = allDay?occStartDate:occStartDt;
        // skip occurrences before series start
        const seriesStart = allDay?baseStartDate:baseStartDt;
        if(actualStart < seriesStart) continue;
        if(!withinUntil(actualStart)) break outer;
        produced++;
        const occEndEx = allDay? addDays(occStartDate,durationDays) : new Date(occStartDt.getTime()+durationMs);
        if(occEndEx > rangeStart && actualStart < rangeEnd){ pushOcc(allDay?occStartDate:null, allDay?null:occStartDt); anyInRange=true; }
        if(produced>=count) break outer;
      }
      // stop if we're far past range and no until/count
      if(weekStart > rangeEnd && !until && count===Infinity && w>520) break;
      w++;
      if(w>520 && !until && count===Infinity) break;
    }
  } else if(freq==='MONTHLY'){
    const base = allDay?baseStartDate:baseStartDt;
    let mIndex=0;
    while(iter++<maxIter && produced<count){
      const y = base.getFullYear();
      const m0 = base.getMonth() + mIndex*interval;
      const ty = y + Math.floor(m0/12);
      const tm = ((m0%12)+12)%12;
      let dates=[];
      if(rrule.BYDAY && rrule.BYDAY.length){
        const bds=parseByDay(rrule.BYDAY);
        for(const bd of bds){
          if(bd.nth===0){
            // every that weekday in month
            for(let day=1; day<=daysInMonth(ty,tm); day++){ const d=new Date(ty,tm,day); if(d.getDay()===bd.wd) dates.push(d); }
          } else {
            const d=nthWeekday(ty,tm,bd.wd,bd.nth); if(d.getMonth()===tm) dates.push(d);
          }
        }
      } else if(rrule.BYMONTHDAY && rrule.BYMONTHDAY.length){
        for(const md of rrule.BYMONTHDAY){ const dim=daysInMonth(ty,tm); const day = md>0?md:dim+1+md; if(day>=1&&day<=dim) dates.push(new Date(ty,tm,day)); }
      } else {
        const dim=daysInMonth(ty,tm); const day=Math.min(base.getDate(), dim); dates.push(new Date(ty,tm,day));
      }
      dates = dates.filter(d=>d.getMonth()===tm).sort((a,b)=>a-b);
      // unique
      const seen=new Set(); dates=dates.filter(d=>{const k=toDate(d); if(seen.has(k))return false; seen.add(k); return true;});
      for(const d of dates){
        const occStartDate=new Date(d.getFullYear(),d.getMonth(),d.getDate());
        const occStartDt = allDay?null:makeTimed(occStartDate);
        const actualStart=allDay?occStartDate:occStartDt;
        if(actualStart < (allDay?baseStartDate:baseStartDt)) continue;
        if(!withinUntil(actualStart)) return finalizeOccs(ev, occs, allDay);
        produced++;
        const occEndEx = allDay? addDays(occStartDate,durationDays) : new Date(occStartDt.getTime()+durationMs);
        if(occEndEx > rangeStart && actualStart < rangeEnd) pushOcc(allDay?occStartDate:null, allDay?null:occStartDt);
        if(produced>=count) return finalizeOccs(ev, occs, allDay);
      }
      mIndex++;
      if(mIndex>240 && !until && count===Infinity) break;
    }
  } else if(freq==='YEARLY'){
    const base = allDay?baseStartDate:baseStartDt;
    let yIndex=0;
    while(iter++<maxIter && produced<count){
      const ty=base.getFullYear()+yIndex*interval;
      const months = (rrule.BYMONTH && rrule.BYMONTH.length) ? rrule.BYMONTH.map(m=>m-1) : [base.getMonth()];
      for(const tm of months){
        let dates=[];
        if(rrule.BYDAY && rrule.BYDAY.length){
          const bds=parseByDay(rrule.BYDAY);
          for(const bd of bds){ if(bd.nth===0){ for(let day=1; day<=daysInMonth(ty,tm); day++){ const d=new Date(ty,tm,day); if(d.getDay()===bd.wd) dates.push(d);} } else { const d=nthWeekday(ty,tm,bd.wd,bd.nth); if(d.getMonth()===tm) dates.push(d);} }
        } else if(rrule.BYMONTHDAY && rrule.BYMONTHDAY.length){
          for(const md of rrule.BYMONTHDAY){ const dim=daysInMonth(ty,tm); const day=md>0?md:dim+1+md; if(day>=1&&day<=dim) dates.push(new Date(ty,tm,day)); }
        } else {
          const dim=daysInMonth(ty,tm); const day=Math.min(base.getDate(),dim); dates.push(new Date(ty,tm,day));
        }
        dates = dates.filter(d=>d.getMonth()===tm).sort((a,b)=>a-b);
        const seen=new Set(); dates=dates.filter(d=>{const k=toDate(d); if(seen.has(k))return false; seen.add(k); return true;});
        for(const d of dates){
          const occStartDate=new Date(d.getFullYear(),d.getMonth(),d.getDate());
          const occStartDt=allDay?null:makeTimed(occStartDate);
          const actualStart=allDay?occStartDate:occStartDt;
          if(actualStart < (allDay?baseStartDate:baseStartDt)) continue;
          if(!withinUntil(actualStart)) return finalizeOccs(ev, occs, allDay);
          produced++;
          const occEndEx = allDay? addDays(occStartDate,durationDays) : new Date(occStartDt.getTime()+durationMs);
          if(occEndEx > rangeStart && actualStart < rangeEnd) pushOcc(allDay?occStartDate:null, allDay?null:occStartDt);
          if(produced>=count) return finalizeOccs(ev, occs, allDay);
        }
      }
      yIndex++; if(yIndex>100 && !until && count===Infinity) break;
    }
  } else {
    // unsupported freq: at least include base
    pushOcc(baseStartDate, baseStartDt);
  }

  return finalizeOccs(ev, occs, allDay);
 }

 function finalizeOccs(ev, occs, allDay){
  const uid=String(ev.UID?.value||'').trim();
  const title=decodeText(ev.SUMMARY?.value || '(No title)');
  const description=decodeText(ev.DESCRIPTION?.value || '') || null;
  const location=decodeText(ev.LOCATION?.value || '') || null;
  return occs.map(occ=>{
    const startDate = toDate(occ.startDate);
    // DTEND for all-day is exclusive; store exclusive end_date (matches Google) but also keep sensible
    const endDate = toDate(occ.endDate);
    const occurrence_key = uid + '|' + (allDay ? startDate : occ.startDt.toISOString());
    return {
      source:'google-ics',
      uid,
      occurrence_key,
      title: title || '(No title)',
      description,
      location,
      start_at: allDay ? null : occ.startDt.toISOString(),
      end_at: allDay ? null : occ.endDt.toISOString(),
      start_date: startDate,
      end_date: endDate,
      all_day: !!allDay
    };
  });
 }

 function expandEvents(vevents, y){
  const rangeStart=new Date(y,0,1,0,0,0);
  const rangeEnd=new Date(y+1,0,1,0,0,0);
  const rows=[];
  for(const ev of vevents){
    // skip recurrence-id overrides handling complexity? basic: include them as own events
    // RECURRENCE-ID instances: treat as normal single override occurrence
    try{
      const occs = eventOccurrences(ev, rangeStart, rangeEnd);
      for(const r of occs){ if(r.uid) rows.push(r); }
    }catch(e){ /* skip bad event */ }
  }
  // dedupe by occurrence_key (RECURRENCE-ID override may collide with generated one; prefer last)
  const map=new Map();
  for(const r of rows) map.set(r.occurrence_key, r);
  return [...map.values()];
 }

 // ---------- UI ----------
 function build(){
  const root=$('calendar-plan'); if(!root||root.dataset.ready) return; root.dataset.ready='1';
  root.replaceChildren();
  const head=el('div','','n-head');
  const left=el('div'); left.append(el('h3','Yearly calendar plan'), el('small','Imported Google Calendar events for the year.'));
  const yr=el('div','','g-year');
  const prev=el('button','\u2039'); prev.type='button'; prev.id='cal-prev'; prev.setAttribute('aria-label','Previous year');
  const label=el('b',String(year)); label.id='cal-year';
  const next=el('button','\u203A'); next.type='button'; next.id='cal-next'; next.setAttribute('aria-label','Next year');
  yr.append(prev,label,next);
  head.append(left,yr);
  const grid=el('div','','cal-grid'); grid.id='cal-grid';
  const dayPanel=el('div','','cal-day'); dayPanel.id='cal-day';
  root.append(head,grid,dayPanel);
  prev.onclick=()=>{year--; selected=null; sync(); load();};
  next.onclick=()=>{year++; selected=null; sync(); load();};
  sync();
 }
 function sync(){ const y=$('cal-year'); if(y) y.textContent=String(year); }

 function eventsForDate(dateStr){
  // all-day: start_date <= d < end_date (end exclusive). timed: local date match on start.
  return events.filter(ev=>{
    if(ev.all_day) return ev.start_date <= dateStr && dateStr < (ev.end_date||ev.start_date);
    if(ev.start_date===dateStr) return true;
    if(ev.start_at){ const d=toDate(new Date(ev.start_at)); if(d===dateStr) return true; }
    return false;
  }).sort((a,b)=>{
    const ta=a.all_day?'':(a.start_at||''); const tb=b.all_day?'':(b.start_at||'');
    return ta.localeCompare(tb) || String(a.title||'').localeCompare(String(b.title||''));
  });
 }

 function render(){
  const grid=$('cal-grid'); if(!grid) return; grid.replaceChildren();
  const todayStr=toDate(new Date());
  for(let m=0;m<12;m++){
    const card=el('div','','cal-month');
    const mh=el('div','','cal-mhead'); mh.append(el('b',MONTHS[m]));
    // count events touching this month
    const mStart=monthKey(year,m)+'-01';
    const y2=m===11?year+1:year; const m2=m===11?0:m+1; const mEndDate = toDate(new Date(y2,m2,1));
    const count = events.filter(ev=>{
      const s=ev.start_date; const e=ev.end_date || ev.start_date; if(!s) return false;
      return s < mEndDate && e > mStart;
    }).length;
    mh.append(el('small', count? (count+' event'+(count===1?'':'s')) : ''));
    card.append(mh);
    const dow=el('div','','cal-dow'); for(const d of DOW) dow.append(el('span',d)); card.append(dow);
    const cells=el('div','','cal-cells');
    const first=new Date(year,m,1); const offset=(first.getDay()+6)%7; const dim=daysInMonth(year,m);
    for(let i=0;i<offset;i++) cells.append(el('span','','cal-empty'));
    for(let day=1; day<=dim; day++){
      const dateStr=year+'-'+pad(m+1)+'-'+pad(day);
      const b=el('button',String(day)); b.type='button'; b.className='cal-cell';
      const has=eventsForDate(dateStr).length>0;
      if(has) b.classList.add('has');
      if(dateStr===todayStr) b.classList.add('today');
      if(dateStr===selected) b.classList.add('sel');
      b.onclick=()=>{ selected=dateStr; render(); renderDay(); };
      cells.append(b);
    }
    card.append(cells); grid.append(card);
  }
  renderDay();
 }

 function fmtTime(ev){
  if(ev.all_day) return 'All day';
  if(!ev.start_at) return '';
  try{
    const s=new Date(ev.start_at); const e=ev.end_at?new Date(ev.end_at):null;
    const opts={hour:'numeric',minute:'2-digit'};
    return e ? s.toLocaleTimeString([],opts)+' \u2013 '+e.toLocaleTimeString([],opts) : s.toLocaleTimeString([],opts);
  }catch(_){ return ''; }
 }

 function renderDay(){
  const box=$('cal-day'); if(!box) return; box.replaceChildren();
  if(!selected){ box.append(el('p','Tap a day to see its imported events.','empty')); return; }
  const list=eventsForDate(selected);
  const d=new Date(selected+'T00:00:00');
  box.append(el('h3', d.toLocaleDateString([], {weekday:'long', year:'numeric', month:'long', day:'numeric'})));
  if(!list.length){ box.append(el('p','No imported events for this day.','empty')); return; }
  const ul=el('ul','','cal-events');
  for(const ev of list){
    const li=el('li','','cal-event');
    const top=el('div','','cal-evtop');
    top.append(el('b',ev.title||'(No title)'));
    const t=fmtTime(ev); if(t) top.append(el('span',t,'badge'));
    li.append(top);
    const meta=el('div','','meta');
    if(ev.all_day && ev.end_date && ev.end_date!==ev.start_date){
      // show range end as inclusive for humans
      const endIncl = addDays(parseISODate(ev.end_date), -1);
      if(endIncl && toDate(endIncl)!==ev.start_date) meta.append(el('span','Until '+toDate(endIncl),'badge'));
    }
    if(ev.location) meta.append(el('span',ev.location,'badge'));
    if(meta.childNodes.length) li.append(meta);
    if(ev.description) li.append(el('small',ev.description,'note'));
    ul.append(li);
  }
  box.append(ul);
 }

 async function load(){
  if(!DB) return; build(); sync();
  const yStart=year+'-01-01'; const yEnd=(year+1)+'-01-01';
  // fetch events that overlap the year
  const {data,error}=await DB.from('calendar_events').select('*').lt('start_date', yEnd).gte('end_date', yStart).order('start_date',{ascending:true}).order('start_at',{ascending:true});
  if(error){ say(error.message,true); return; }
  events=data||[]; render();
 }

 async function importICS(file){
  if(!DB || !file) return;
  const status=$('cal-import-status');
  const setStatus=(m,err)=>{ if(status){ status.textContent=m; status.className='n-status'+(err?' err':''); status.style.display=m?'block':'none'; } };
  try{
    setStatus('Reading file...');
    const text=await file.text();
    setStatus('Parsing calendar...');
    const vevents=parseICS(text);
    if(!vevents.length){ setStatus('No events found in that file.',true); return; }
    // determine years present, but always include selected year
    const years=new Set([year]);
    for(const ev of vevents){ const ds=parseDateValue(ev.DTSTART); if(ds){ const d=ds.type==='date'?ds.date:ds.dt; years.add(d.getFullYear()); } }
    let allRows=[];
    for(const y of [...years]){ allRows=allRows.concat(expandEvents(vevents,y)); }
    // keep only rows within a reasonable range (selected year and years found) and dedupe
    const map=new Map(); for(const r of allRows) map.set(r.occurrence_key,r); allRows=[...map.values()];
    if(!allRows.length){ setStatus('No events to import for the selected year.',true); return; }
    setStatus('Importing '+allRows.length+' event occurrence'+(allRows.length===1?'':'s')+'...');
    // attach user_id
    const {data:{user}} = await DB.auth.getUser();
    if(!user) throw new Error('Not signed in.');
    for(const r of allRows) r.user_id=user.id;
    // upsert in chunks
    const chunk=200;
    for(let i=0;i<allRows.length;i+=chunk){
      const part=allRows.slice(i,i+chunk);
      const {error}=await DB.from('calendar_events').upsert(part,{onConflict:'user_id,occurrence_key'});
      if(error) throw error;
      setStatus('Imported '+Math.min(i+chunk,allRows.length)+' / '+allRows.length+'...');
    }
    setStatus('Imported '+allRows.length+' event occurrence'+(allRows.length===1?'':'s')+'. Re-importing the same file will update them (no duplicates).');
    say('Calendar imported.');
    await load();
  }catch(e){ console.error(e); setStatus('Import failed: '+(e.message||e),true); say('Import failed: '+(e.message||e),true); }
 }

 async function clearImported(){
  if(!DB) return;
  if(!confirm('Remove all imported Google Calendar events? Your own tasks will not be touched.')) return;
  const status=$('cal-import-status');
  try{
    const {error}=await DB.from('calendar_events').delete().eq('source','google-ics');
    if(error) throw error;
    if(status){ status.textContent='Imported calendar events removed.'; status.className='n-status'; status.style.display='block'; }
    say('Imported events removed.'); await load();
  }catch(e){ say(e.message,true); }
 }

 function init(){ build(); load(); }
 window.CalendarPlan={init,load,importICS,clearImported};
})();
