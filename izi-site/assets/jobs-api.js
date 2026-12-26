/* Связь с сервером для инструкций в работе. JOBAPI.real: настоящий кабинет, JOBAPI.demo: пример в браузере, на сервер ничего не уходит. */
(()=>{
const U='/api/?a=', CH=2*1048576;
const js=r=>r.json().then(j=>{ if(!j.ok) throw new Error(j.error||'Не получилось. Попробуйте ещё раз.'); return j; });
const real={
  get:(a,p={})=>fetch(U+a+'&'+new URLSearchParams(p),{credentials:'same-origin'}).then(js),
  post:(a,d={})=>fetch(U+a,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Izi':'1'},body:JSON.stringify(d)}).then(js),
  async upload(job,file,o={},prog){ let off=0, id=0; do{ const q=new URLSearchParams({job,off,...(id?{file:id}:{name:file.name,size:file.size,fix:o.fix||0,shot:o.shot?1:''})});
      const j=await fetch(U+'job_upload&'+q,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-Izi':'1'},body:file.slice(off,off+CH)}).then(js); id=j.file; off=j.off; prog&&prog(off/file.size); }while(off<file.size); return id; },
  file:id=>U+'job_file&id='+id
};
// ---------- демо ----------
const KEY='izi-demo-jobs2', now=()=>new Date().toISOString(), ago=d=>new Date(Date.now()-d*864e5).toISOString();
const seed=()=>({n:50,jobs:[
  {id:1,title:'Угольный гриль на колёсах',status:'review',slug:'gril',steps:9,round:2,created:ago(9),updated:ago(1),company:'Пример',files:[{id:11,name:'Инструкция гриль.pdf',size:4823000,fix_id:0},{id:12,name:'Гриль сборка.step',size:18340000,fix_id:0},{id:13,name:'Фото шасси.jpg',size:2210000,fix_id:0}],
    msgs:[{role:'brand',text:'Крепёж в коробке в двух пакетах, A и B. Покажите это на первом шаге.',created:ago(9)},{role:'sys',text:'Взяли в работу',created:ago(8)},{role:'admin',text:'В PDF нет размера болтов для ручки. Какие они?',created:ago(7)},{role:'brand',text:'M6 × 30, две штуки.',created:ago(7)},{role:'sys',text:'3D-инструкция готова к проверке',created:ago(4)},{role:'sys',text:'Отправлены правки: 1',created:ago(3)},{role:'sys',text:'Правки внесены, проверьте изменённые шаги',created:ago(1)}],
    oks:[1,3,4,5],fixes:[{id:21,step:2,round:1,part:'',kind:'text',text:'Напишите, что гриль удобнее положить на бок.',view:'',status:'done',reply:'Добавили в текст шага.',created:ago(3)}]},
  {id:2,title:'Теплица‑арка 3 × 4 м',status:'work',slug:'',steps:0,round:0,created:ago(2),updated:ago(2),company:'Пример',files:[{id:14,name:'Паспорт теплицы.pdf',size:7120000,fix_id:0}],msgs:[{role:'sys',text:'Взяли в работу',created:ago(1)}],oks:[],fixes:[]}]});
let S=null; const blobs={};
const load=()=>S||(S=JSON.parse(sessionStorage.getItem(KEY)||'null')||seed()), save=()=>{ try{ sessionStorage.setItem(KEY,JSON.stringify(S)); }catch(e){} };
const J=id=>{ const j=load().jobs.find(x=>x.id===+(id==='demo'?1:id)); if(!j) throw new Error('Инструкция не найдена'); return j; }, sys=(j,t,role='sys')=>{ j.msgs.push({role,text:t,created:now()}); j.updated=now(); };
const D={
  jobs:()=>({jobs:load().jobs.filter(j=>j.status!=='draft').map(j=>({...j,files:j.files.length,oks:j.oks.length,fixes:j.fixes.filter(f=>/open|draft/.test(f.status)).length,unread:0}))}),
  job:d=>{ const j=J(d.id); return {role:'brand',job:j,files:j.files,msgs:j.msgs,oks:j.oks,fixes:j.fixes}; },
  job_new:d=>{ const id=++load().n; S.jobs.unshift({id,title:d.title,status:'draft',slug:'',steps:0,round:0,created:now(),updated:now(),company:'Пример',files:[],msgs:d.note?[{role:'brand',text:d.note,created:now()}]:[],oks:[],fixes:[]}); return {id}; },
  job_send:d=>{ J(d.id).status='new'; return {id:+d.id}; },
  job_msg:d=>{ sys(J(d.id),d.text,'brand'); },
  job_file_del:d=>{ load().jobs.forEach(j=>j.files=j.files.filter(f=>f.id!==+d.id)); },
  job_ok:d=>{ const j=J(d.id); j.oks=j.oks.filter(x=>x!==d.step); if(d.on){ j.oks.push(d.step); j.fixes.forEach(f=>{ if(f.step===d.step&&f.status==='done') f.status='closed'; }); } },
  job_fix:d=>{ const j=J(d.id), id=++S.n; j.fixes.push({id,step:d.step,round:j.round,part:d.part||'',kind:d.kind,text:d.text,view:JSON.stringify(d.view||''),status:'draft',reply:'',created:now()}); j.oks=j.oks.filter(x=>x!==d.step); return {id}; },
  job_fix_del:d=>{ const j=J(d.id); j.fixes=j.fixes.filter(f=>f.id!==d.fix); },
  job_return:d=>{ const j=J(d.id), n=j.fixes.filter(f=>f.status==='draft'); n.forEach(f=>f.status='open'); j.status='fix'; sys(j,'Отправлены правки: '+n.length); },
  job_approve:d=>{ const j=J(d.id); if((d.name||'').trim().length<5) throw new Error('Напишите имя, фамилию и должность'); j.status='approved'; j.ok_name=d.name; j.ok_at=now(); j.product_id=0; sys(j,'Инструкция согласована: '+d.name); }
};
const run=(a,d)=>new Promise((ok,no)=>setTimeout(()=>{ try{ load(); const r=D[a](d)||{}; save(); ok(JSON.parse(JSON.stringify({ok:true,...r}))); }catch(e){ no(e); } },120));
const demo={demo:true,get:run,post:run,async upload(job,file,o={},prog){ const j=J(job), id=++S.n; for(let i=1;i<=4;i++){ await new Promise(r=>setTimeout(r,90)); prog&&prog(i/4); } j.files.push({id,name:file.name,size:file.size,fix_id:o.fix||0,shot:o.shot?1:0}); blobs[id]=URL.createObjectURL(file); save(); return id; },
  file:id=>blobs[id]||'', reset(){ S=seed(); save(); }};
window.JOBAPI={real,demo};
})();
