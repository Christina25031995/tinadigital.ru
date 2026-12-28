/* Проверка инструкции прямо в 3D: «Всё верно» или правка на каждом шаге. Подключается только по ссылке ?review=<номер>. */
import './jobs-api.js';
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KIND=[['part','Деталь'],['hw','Крепёж'],['order','Порядок'],['text','Текст'],['view','Вид'],['other','Другое']];
export async function review(v,ref,fixId){
  const demo=ref.startsWith('demo-'), id=ref.replace('demo-',''), api=demo?JOBAPI.demo:JOBAPI.real, $=i=>document.getElementById(i);
  const back=(demo?'/3d-instrukcii/brand/':'/lk/')+'#job-'+id, T=v.N-1;
  document.body.classList.add('rev','port'); v.resize();
  const top=document.querySelector('.vtop a'); top.href=back; top.textContent='← В кабинет'; top.style.cssText='font-size:14px;font-weight:700;letter-spacing:0;background:#fff;border-radius:999px;padding:9px 14px;margin:-6px 0 0 -6px;box-shadow:0 0 0 1px rgba(22,25,27,.16)';
  const box=document.createElement('section'); box.className='rv'; document.querySelector('.vside .card').after(box); box.innerHTML='<p>Загружаем проверку…</p>';
  let r, form=null, busy=false;
  const load=async()=>{ r=await api.get('job',{id,quiet:1}); };
  try{ await load(); }catch(e){ box.innerHTML=`<p>${/вход|войд|доступ/i.test(e.message)?'Войдите в кабинет, чтобы проверить инструкцию.':E(e.message)}</p><a class="b1" href="${demo?back:'/vhod/#login'}">${demo?'В кабинет':'Войти'}</a>`; if(!demo) try{ sessionStorage.setItem('izi-job',id); }catch(x){} return; }
  const can=()=>r.role==='brand'&&r.job.status==='review';
  const okOf=s=>r.oks.includes(s), drafts=()=>r.fixes.filter(f=>f.status==='draft'), seen=s=>okOf(s)||drafts().some(f=>+f.step===s);
  const nSeen=()=>{ let n=0; for(let s=1;s<=T;s++) if(seen(s)) n++; return n; }, nextOpen=from=>{ for(let i=1;i<=T;i++){ const s=(from+i-1)%T+1; if(!seen(s)) return s; } return 0; };
  const partOf=k=>{ const c=k&&[...$('vparts').children].find(e=>e.dataset.k===k); if(!c) return ''; const mk=c.querySelector('.mk'), nm=c.querySelector('.nm'); return [mk&&mk.textContent,nm&&nm.textContent].filter(Boolean).join(', '); };
  const fail=e=>{ busy=false; const m=box.querySelector('.er'); if(m) m.textContent=e.message&&!/fetch|JSON/i.test(e.message)?e.message:'Нет связи. Попробуйте ещё раз.'; box.querySelectorAll('button').forEach(b=>b.disabled=false); };
  const run=fn=>async e=>{ e&&e.preventDefault(); if(busy) return; busy=true; box.querySelectorAll('button').forEach(b=>b.disabled=true); try{ await fn(); busy=false; }catch(x){ fail(x); } };
  const paint=()=>[...$('vscrub').children].forEach((el,i)=>{ el.classList.toggle('rok',okOf(i)); el.classList.toggle('rfx',r.fixes.some(f=>+f.step===i&&/draft|open/.test(f.status))); });
  function fixes(s){ return r.fixes.filter(f=>+f.step===s&&f.status!=='closed').map(f=>`<div class="rf ${f.status}"><b>${{draft:'Ваша правка',open:'Правка в работе',done:'Исправили'}[f.status]}</b><p>${E(f.part?f.part+': ':'')}${E(f.text)}</p>${f.reply?`<p class="an">${E(f.reply)}</p>`:''}<div>${/\d/.test(f.view||'')?`<button type="button" class="lk" data-look="${f.id}">Показать место</button>`:''}${f.status==='draft'&&can()?`<button type="button" class="lk" data-del="${f.id}">Удалить</button>`:''}</div></div>`).join(''); }
  function draw(){ const s=v.cur(), n=nSeen(), d=drafts().length; paint();
    let h='';
    if(!can()) h=`<p><b>${{fix:'Правки отправлены',approved:'Инструкция согласована'}[r.job.status]||'Просмотр'}</b></p>${s?fixes(s):''}<a class="b2" href="${back}">Вернуться в кабинет</a>`;
    else if(form) h=`<form><b>Что поправить на шаге ${s}</b><div class="kd">${KIND.map(([k,t])=>`<button type="button" data-kd="${k}" class="${form.kind===k?'on':''}">${t}</button>`).join('')}</div><p class="pt">${form.part?`Место: <b>${E(form.part)}</b>`:'Нажмите деталь на модели, если правка про неё.'}</p><textarea maxlength="1500" rows="3" placeholder="Как должно быть">${E(form.text)}</textarea><label class="ph"><input type="file" accept="image/*"><span>${form.photo?E(form.photo.name):'Прикрепить фото'}</span></label><div class="rw"><button class="b1">Сохранить правку</button><button type="button" class="b2" data-x>Отмена</button></div><p class="er" role="alert"></p></form>`;
    else if(!s) h=`<p><b>Проверено ${n} из ${T} шагов.</b> На каждом шаге нажмите «Всё верно» или напишите, что поправить.</p><button type="button" class="b1" data-go>${n?'Продолжить':'Начать'}</button>`;
    else h=`${fixes(s)}${okOf(s)?`<div class="rw"><span class="okd">✓ Шаг принят</span><button type="button" class="lk" data-un>Отменить</button></div>`:`<div class="rw">${drafts().some(f=>+f.step===s)?'<button type="button" class="b1" data-go>Дальше</button>':'<button type="button" class="b1 g" data-ok>Всё верно</button>'}<button type="button" class="b2" data-fix>${drafts().some(f=>+f.step===s)?'Ещё правка':'Есть правка'}</button></div>`}`;
    if(can()&&!form) h+=`<div class="ft"><span>Проверено ${n} из ${T}${d?`, правок: ${d}`:''}</span>${n>=T?(d?`<button type="button" class="b1" data-send>Отправить правки (${d})</button>`:`<a class="b1" href="${back}">Согласовать инструкцию</a>`):''}</div><p class="er" role="alert"></p>`;
    box.innerHTML=`<p class="rj">Вы проверяете: <b>${E(r.job.title)}</b>${s?`, шаг ${s} из ${T}`:''}</p>`+h; wire(s); }
  function wire(s){ const on=(q,fn)=>{ const b=box.querySelector(q); if(b) b.onclick=fn; };
    const forward=()=>{ const n=nextOpen(s); if(n) v.go(n); else draw(); };
    on('[data-go]',()=>{ const n=nextOpen(s); v.go(n||1); });
    on('[data-ok]',run(async()=>{ await api.post('job_ok',{id,step:s,on:1}); await load(); forward(); }));
    on('[data-un]',run(async()=>{ await api.post('job_ok',{id,step:s,on:0}); await load(); draw(); }));
    on('[data-fix]',()=>{ form={kind:'',text:'',part:partOf(v.pin()),view:v.pose(),photo:null}; if(form.part) form.kind=v.pin()[0]==='h'?'hw':'part'; draw(); box.scrollIntoView({block:'nearest'}); });
    on('[data-send]',run(async()=>{ await api.post('job_return',{id}); await load(); draw(); }));
    box.querySelectorAll('[data-look]').forEach(b=>b.onclick=()=>look(+b.dataset.look));
    box.querySelectorAll('[data-del]').forEach(b=>b.onclick=run(async()=>{ await api.post('job_fix_del',{id,fix:+b.dataset.del}); await load(); draw(); }));
    const f=box.querySelector('form'); if(!f) return; const t=f.querySelector('textarea'); t.oninput=()=>{ form.text=t.value; };
    f.querySelectorAll('[data-kd]').forEach(b=>b.onclick=()=>{ form.kind=b.dataset.kd; f.querySelectorAll('[data-kd]').forEach(x=>x.classList.toggle('on',x===b)); });
    f.querySelector('[data-x]').onclick=()=>{ form=null; draw(); };
    f.querySelector('input[type=file]').onchange=e=>{ form.photo=e.target.files[0]||null; f.querySelector('.ph span').textContent=form.photo?form.photo.name:'Прикрепить фото'; };
    f.onsubmit=run(async()=>{ if(!form.kind) throw new Error('Выберите, что не так: деталь, крепёж, порядок…'); if(!form.text.trim()) throw new Error('Напишите, как должно быть.');
      if(!form.saved) form.saved=(await api.post('job_fix',{id,step:s,kind:form.kind,text:form.text,part:form.part,view:form.view})).id;
      if(form.photo) await api.upload(id,form.photo,{fix:form.saved,shot:1}); form=null; await load(); draw(); }); }
  function look(x){ const f=r.fixes.find(q=>+q.id===x); let p; try{ p=JSON.parse(f.view); if(typeof p==='string') p=JSON.parse(p); }catch(e){} if(Array.isArray(p)&&p.length===6) v.look(p); }
  v.on.step=()=>{ form=null; draw(); document.querySelector('.vside').scrollTop=0; };
  v.on.pin=k=>{ if(!form) return; const t=partOf(k); if(!t) return; form.part=t; if(!form.kind) form.kind=k[0]==='h'?'hw':'part'; form.view=null; draw(); clearTimeout(form.t); const g=form; g.t=setTimeout(()=>{ g.view=v.pose(); },900); };
  // ракурс запоминаем и тогда, когда модель просто повернули рукой
  v.on.turn=()=>{ if(form) form.view=v.pose(); };
  draw(); if(fixId) setTimeout(()=>look(+fixId),1200);
}
