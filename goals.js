(function(){
 const ok=r=>{if(r&&r.error)throw r.error;return r?r.data:null};
 let goals=[], year=(new Date()).getFullYear(), editing=null, saving=false;
 const quarterOf=d=>{const m=(d instanceof Date?d:new Date(String(d||'')+'T00:00:00')).getMonth(); return Math.floor(m/3)+1;};
 const quarterLabel=q=>({1:'Q1 (Jan\u2013Mar)',2:'Q2 (Apr\u2013Jun)',3:'Q3 (Jul\u2013Sep)',4:'Q4 (Oct\u2013Dec)'}[q]||('Q'+q));
 const esc=s=>String(s||'');

 function build(){
  const root=$('goals'); if(!root||root.dataset.ready) return; root.dataset.ready='1';
  root.replaceChildren();
  const head=el('div','','n-head');
  const left=el('div');
  left.append(el('h2','Goals'), el('small','Yearly goals, grouped by quarter.'));
  const yr=el('div','','g-year');
  const prev=el('button','\u2039'); prev.type='button'; prev.id='g-prev'; prev.title='Previous year'; prev.setAttribute('aria-label','Previous year');
  const label=el('b',String(year),''); label.id='g-year';
  const next=el('button','\u203A'); next.type='button'; next.id='g-next'; next.title='Next year'; next.setAttribute('aria-label','Next year');
  yr.append(prev,label,next);
  head.append(left,yr);

  const form=el('form','','g-form'); form.id='g-form';
  form.append(el('h3','Add / Edit goal'));
  const t=el('label','Goal title'); const tIn=el('input'); tIn.id='g-title'; tIn.required=true; tIn.maxLength=160; tIn.placeholder='What do you want to accomplish?'; t.append(tIn);
  const n=el('label','Notes (optional)'); const nIn=el('textarea'); nIn.id='g-notes'; nIn.maxLength=1500; nIn.placeholder='Details, steps, prayer points...'; n.append(nIn);
  const row=el('div','','row2');
  const d=el('label','Start date'); const dIn=el('input'); dIn.type='date'; dIn.id='g-date'; dIn.required=true; d.append(dIn);
  const q=el('label','Quarter (auto)'); const qIn=el('input'); qIn.id='g-quarter'; qIn.readOnly=true; qIn.tabIndex=-1; q.append(qIn);
  row.append(d,q);
  const btns=el('div','','btns');
  const save=el('button','Add goal','p'); save.type='submit'; save.id='g-save';
  const cancel=el('button','Cancel'); cancel.type='button'; cancel.id='g-cancel'; cancel.hidden=true;
  btns.append(save,cancel);
  form.append(t,n,row,btns);

  const list=el('div','','g-groups'); list.id='g-groups';
  root.append(head, form, list);

  prev.onclick=()=>{year--; syncYear(); load();};
  next.onclick=()=>{year++; syncYear(); load();};
  dIn.onchange=()=>syncQuarter();
  cancel.onclick=reset;
  form.onsubmit=submit;
  reset();
 }

 function syncYear(){ const y=$('g-year'); if(y) y.textContent=String(year); }
 function syncQuarter(){ const d=$('g-date').value; const q=d?quarterOf(d):quarterOf(new Date()); $('g-quarter').value=quarterLabel(q); return q; }
 function reset(){
  editing=null; const f=$('g-form'); if(f) f.reset();
  const today=new Date();
  const y=today.getFullYear();
  const d=$('g-date');
  if(d) d.value=(year===y?iso(today):year+'-01-01');
  syncQuarter();
  const s=$('g-save'); if(s) s.textContent='Add goal';
  const c=$('g-cancel'); if(c) c.hidden=true;
 }
 function edit(g){
  editing=g;
  $('g-title').value=g.title||'';
  $('g-notes').value=g.notes||'';
  $('g-date').value=g.start_date||iso(new Date());
  $('g-quarter').value=quarterLabel(g.quarter||quarterOf(g.start_date));
  $('g-save').textContent='Save changes';
  $('g-cancel').hidden=false;
  $('g-title').focus();
 }
 async function load(){
  if(!DB) return;
  build(); syncYear();
  const {data,error}=await DB.from('goals').select('*').eq('year',year).order('quarter',{ascending:true}).order('start_date',{ascending:true}).order('id',{ascending:true});
  if(error){ say(error.message,true); return; }
  goals=data||[]; render();
 }
 function render(){
  const wrap=$('g-groups'); if(!wrap) return;
  wrap.replaceChildren();
  for(let q=1;q<=4;q++){
    const sec=el('section','','g-quarter');
    const items=goals.filter(g=>Number(g.quarter)===q);
    const head=el('div','','g-qhead');
    head.append(el('h3',quarterLabel(q)), el('small',items.length+" goal"+(items.length===1?"":"s")));
    sec.append(head);
    if(!items.length){ sec.append(el('p','No goals for this quarter yet.','empty')); wrap.append(sec); continue; }
    const ul=el('ul','','g-list');
    for(const g of items) ul.append(item(g));
    sec.append(ul); wrap.append(sec);
  }
 }
 function item(g){
  const li=el('li');
  const box=el('input'); box.type='checkbox'; box.checked=!!g.done; box.setAttribute('aria-label','Mark goal done: '+(g.title||''));
  box.onchange=async()=>{
    try{
      const done=box.checked;
      ok(await DB.from('goals').update({done, done_at: done ? iso(new Date()) : null}).eq('id',g.id));
      g.done=done; g.done_at=done?iso(new Date()):null; render();
    }catch(e){ box.checked=!!g.done; say(e.message,true); }
  };
  const body=el('div','','task-body');
  body.append(el('div',g.title||'','task-title'));
  if(g.notes) body.append(el('small',g.notes,'note'));
  const meta=el('div','','meta');
  if(g.start_date) meta.append(el('span','Start: '+g.start_date,'badge'));
  if(g.done && g.done_at) meta.append(el('span','Done: '+g.done_at,'badge'));
  if(meta.childNodes.length) body.append(meta);
  body.tabIndex=0; body.title='Tap to edit';
  body.onclick=()=>edit(g); body.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();edit(g);}};

  const del=el('button','\u2715','del'); del.type='button'; del.setAttribute('aria-label','Delete goal');
  let armed=false,timer=null;
  del.onclick=async()=>{
    if(!armed){ armed=true; del.classList.add('armed'); say('Tap \u2715 again to delete.'); timer=setTimeout(()=>{armed=false;del.classList.remove('armed');},3000); return; }
    clearTimeout(timer);
    try{ ok(await DB.from('goals').delete().eq('id',g.id)); goals=goals.filter(x=>x.id!==g.id); if(editing&&editing.id===g.id) reset(); say('Goal deleted.'); render(); }
    catch(e){ say(e.message,true); }
  };
  li.append(box,body,del);
  return li;
 }
 async function submit(e){
  e.preventDefault(); if(saving) return;
  const title=$('g-title').value.trim(); if(!title) return;
  const start=$('g-date').value; if(!start) return;
  const q=quarterOf(start);
  const yr=(new Date(start+'T00:00:00')).getFullYear();
  const row={title, notes:$('g-notes').value.trim()||null, start_date:start, quarter:q, year:yr};
  saving=true; const btn=$('g-save'); if(btn) btn.disabled=true;
  try{
    if(editing){
      ok(await DB.from('goals').update(row).eq('id',editing.id));
      say('Goal saved.');
    } else {
      ok(await DB.from('goals').insert(row));
      say('Goal added.');
    }
    year=yr; syncYear(); reset(); await load();
  }catch(e){ say(e.message,true); }
  finally{ saving=false; if(btn) btn.disabled=false; }
 }

 async function init(){ build(); syncYear(); await load(); }
 window.Goals={init,load};
})();
