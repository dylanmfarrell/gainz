const API_BASE_URL = '__BACKEND_URL__'.replace(/\/$/, '');
const apiUrl = path => `${API_BASE_URL}${path}`;
const app = document.getElementById('app');
const toast = document.getElementById('toast');
let data = { program:null, progress:{sets:{},days:{},weeks:{}} };
let view = 'today';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key = (...parts) => parts.join('::');
const setCount = value => {
  let total = 0;
  for (const chunk of String(value || '').split(',')) {
    const m = chunk.trim().match(/(\d+)x/i);
    total += m ? Number(m[1]) : (/^\d+$/.test(chunk.trim()) ? 1 : 0);
  }
  return total || 1;
};
function allDays(){ return (data.program?.weeks || []).flatMap(w => w.days.map(d => ({...d,week:w}))); }
function dayStatus(w,d){
  const k=key(w.id,d.id);
  if(data.progress.days[k]) return 'complete';
  const done=d.exercises.reduce((n,e)=>n+Array.from({length:setCount(e.setsReps)},(_,i)=>data.progress.sets[key(w.id,d.id,e.id,i)]?1:0).reduce((a,b)=>a+b,0),0);
  return done ? 'progress' : 'not-started';
}
function weekStatus(w){ const statuses=w.days.map(d=>dayStatus(w,d)); return statuses.every(s=>s==='complete') ? 'complete' : statuses.some(s=>s!=='not-started') ? 'progress' : 'not-started'; }
function current(){ const days=allDays(); return days.find(x=>dayStatus(x.week,x)!=='complete') || days[days.length-1]; }
function statusBadge(status){ const label=status==='not-started'?'Not started':status==='progress'?'In progress':'Complete'; return '<span class="badge '+status+'">'+label+'</span>'; }
function progressForDay(w,d){ let total=0,done=0; d.exercises.forEach(e=>{const n=setCount(e.setsReps); total+=n; for(let i=0;i<n;i++) if(data.progress.sets[key(w.id,d.id,e.id,i)]) done++;}); return {total,done}; }
function renderToday(){
  if(!data.program) { app.innerHTML='<div class="empty"><h2>No program loaded</h2><p>Choose the standardized <code>NEW_PROGRAM_WITH_WEIGHTS.md</code> file above to load the program.</p></div>'; return; }
  const c=current(), p=progressForDay(c.week,c), pct=p.total?Math.round(p.done/p.total*100):0, complete=dayStatus(c.week,c)==='complete';
  app.innerHTML='<div class="hero"><div class="card"><div class="eyebrow">Current day</div><h2>Week '+esc(c.week.number)+' · '+esc(c.title)+'</h2><div class="status-line"><span class="dot '+(complete?'complete':p.done?'progress':'')+'"></span>'+statusBadge(complete?'complete':p.done?'progress':'not-started')+' <span>'+p.done+' of '+p.total+' sets checked</span></div><div class="progress-bar"><div class="progress-fill" style="width:'+pct+'%"></div></div></div><div class="card"><div class="eyebrow">Block progress</div><div class="stat">'+data.program.weeks.filter(w=>weekStatus(w)==='complete').length+' / '+data.program.weeks.length+'</div><div class="muted">weeks complete</div></div></div><div class="day-heading"><div><div class="eyebrow">Session details</div><h2>'+esc(c.title)+'</h2></div><button class="button" id="complete-day" '+(complete?'disabled':'')+'>'+ (complete?'Day complete':'Mark day complete') +'</button></div><div class="exercise-list">'+c.exercises.map(e=>{const n=setCount(e.setsReps); return '<article class="exercise"><div class="exercise-top"><div><h3>'+esc(e.lift)+'</h3><div class="exercise-meta"><span>'+esc(e.setsReps)+'</span><span>'+esc(e.details)+'</span></div></div><div class="weight">'+esc(e.weight)+'</div></div><div class="sets">'+Array.from({length:n},(_,i)=>{const checked=!!data.progress.sets[key(c.week.id,c.id,e.id,i)]; return '<label class="set '+(checked?'done':'')+'"><input type="checkbox" data-set="'+esc(key(c.week.id,c.id,e.id,i))+'" '+(checked?'checked':'')+' /> Set '+(i+1)+'</label>';}).join('')+'</div></article>';}).join('')+'</div>';
  document.querySelectorAll('[data-set]').forEach(el=>el.addEventListener('change', async e=>{data.progress.sets[e.target.dataset.set]=e.target.checked; await save(); render();}));
  document.getElementById('complete-day').addEventListener('click', async()=>{data.progress.days[key(c.week.id,c.id)]=true; c.exercises.forEach(e=>{for(let i=0;i<setCount(e.setsReps);i++) data.progress.sets[key(c.week.id,c.id,e.id,i)]=true;}); if(c.week.days.every(d=>data.progress.days[key(c.week.id,d.id)])) data.progress.weeks[c.week.id]=true; await save(); render();});
}
function renderList(){
  if(!data.program){renderToday();return;}
  app.innerHTML='<div class="card"><div class="eyebrow">Program map</div><h2>Weeks and days</h2><p class="muted" style="margin-top:7px">The next incomplete day is highlighted. Set progress rolls up into day and week status.</p></div><div class="list" style="margin-top:16px">'+data.program.weeks.map(w=>'<section class="week"><div class="week-head"><strong>Week '+esc(w.number)+'</strong>'+statusBadge(weekStatus(w))+'</div>'+w.days.map(d=>{const c=current(); const is=c?.id===d.id&&c?.week.id===w.id; return '<div class="day-row '+(is?'current':'')+'"><div><strong>'+esc(d.title)+'</strong><div class="muted">'+progressForDay(w,d).done+' / '+progressForDay(w,d).total+' sets</div></div>'+statusBadge(dayStatus(w,d))+'</div>';}).join('')+'</section>').join('')+'</div>';
}
function render(){document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===view)); view==='today'?renderToday():renderList();}
async function save(){const r=await fetch(apiUrl('/api/progress'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data.progress)}); if(!r.ok) flash('Could not save progress');}
function flash(message){toast.textContent=message;toast.style.display='block';setTimeout(()=>toast.style.display='none',2200);}
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{view=t.dataset.view;render();}));
document.getElementById('file-input').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const text=await f.text();const r=await fetch(apiUrl('/api/import'),{method:'POST',headers:{'content-type':'text/plain'},body:text});if(!r.ok){flash('Import failed');return;}data=await r.json();view='today';render();flash('Program loaded and saved');});
fetch(apiUrl('/api/app')).then(r=>r.json()).then(x=>{data=x;render();}).catch(()=>{app.innerHTML='<div class="empty">Unable to load saved program data.</div>';});
