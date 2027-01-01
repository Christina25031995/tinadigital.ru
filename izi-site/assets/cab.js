/* Кабинеты izi. Один и тот же экран рисует и демо (пример данных), и настоящий кабинет. */
(()=>{
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const D=s=>{ if(!s) return ''; const d=new Date(s); return isNaN(d)?'':d.toLocaleDateString('ru-RU'); };
const N=n=>Number(n||0).toLocaleString('ru-RU');
const T=s=>!s?'нет':s<60?s+' с':s<3600?Math.floor(s/60)+' мин'+(s%60&&s<600?' '+(s%60)+' с':''):Math.floor(s/3600)+' ч '+Math.round(s%3600/60)+' мин';
const pl=(n,a,b,c)=>{ n=Math.abs(n)%100; const k=n%10; return n>10&&n<20?c:k===1?a:k>1&&k<5?b:c; };
const stars=v=>{ const k=Math.round(v); return '★'.repeat(k)+'☆'.repeat(5-k); };
const WAY={cdek:['Пункт СДЭК','Адрес пункта выдачи','СДЭК пункт выдачи'],post:['Почта России','Индекс и адрес','Почта России отделение'],yandex:['Пункт Яндекс Доставки','Адрес пункта выдачи','Яндекс Маркет пункт выдачи'],wb:['Пункт Wildberries (WB&nbsp;Track)','Адрес пункта выдачи','Wildberries пункт выдачи'],ozon:['Пункт Ozon (посылка)','Адрес пункта выдачи','Ozon пункт выдачи'],door:['Курьер до&nbsp;двери','Улица, дом, квартира, подъезд','']};
const dlv=r=>r.way&&WAY[r.way]?`${WAY[r.way][0]}, ${E([r.city,r.addr].filter(Boolean).join(', '))}`:'';
const ST={new:'Новая',sent:'Отправлена',done:'Закрыта'};
const PER=[[7,'7 дней'],[30,'30 дней'],[90,'90 дней'],[365,'Год']];
const until=(b,m)=>{ if(!b||!+m) return ''; const d=new Date(b+'T00:00:00'); d.setMonth(d.getMonth()+ +m); return D(d); };
const links=t=>String(t||'').split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(l=>l[0]&&/^(https?:\/\/|\/)/.test(l[1]||''));
const empty=(cols,txt)=>`<tr><td colspan="${cols}" class="muted emp">${txt}</td></tr>`;

/* ---------- график открытий ---------- */
function series(from,days,daily){
  const out=[], s=new Date(from+'T00:00:00');
  for(let i=0;i<days;i++){ const d=new Date(s); d.setDate(s.getDate()+i); const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); out.push([d,+(daily[k]||0)]); }
  if(days<=30) return out;
  const w=days>90?30:7, g=[]; for(let i=0;i<out.length;i+=w){ const c=out.slice(i,i+w); g.push([c[0][0],c.reduce((a,x)=>a+x[1],0)]); } return g;
}
function chart(pts){
  const W=600,H=220,l=34,b=24,top=Math.max(4,...pts.map(p=>p[1])), st=[1,2,5,10,20,50,100,200,500,1000,2000,5000].find(x=>top/x<=5)||10000, mx=Math.ceil(top/st)*st;
  const x=i=>l+i*(W-l-10)/Math.max(1,pts.length-1), y=v=>H-b-(v/mx)*(H-b-10); let s='';
  for(let v=0;v<=mx;v+=st) s+=`<line x1="${l}" x2="${W-10}" y1="${y(v)}" y2="${y(v)}" stroke="#ece9e3"/><text x="${l-6}" y="${y(v)+4}" font-size="11" fill="#8a877f" text-anchor="end">${v}</text>`;
  const p=pts.map((q,i)=>x(i)+','+y(q[1])).join('L');
  s+=`<path d="M${p}L${x(pts.length-1)},${y(0)}L${x(0)},${y(0)}Z" fill="rgba(255,107,26,.12)"/><path d="M${p}" fill="none" stroke="#ff6b1a" stroke-width="2.2" stroke-linejoin="round"/>`;
  [0,Math.floor((pts.length-1)/2),pts.length-1].forEach((i,k)=>{ s+=`<text x="${x(i)}" y="${H-6}" font-size="11" fill="#8a877f" text-anchor="${['start','middle','end'][k]}">${pts[i][0].toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'})}</text>`; });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="График открытий инструкций">${s}</svg>`;
}

/* ---------- кабинет производителя ---------- */
let tab='', prod=0;
function brand(root,j,o){
  const P=j.products, inf=o.info||{}, name=(p,n)=>(((inf[p.slug]||{}).steps||[])[n-1])||(p.names||[])[n-1]||'';
  const opens=P.reduce((s,p)=>s+p.opens,0), fin=P.reduce((s,p)=>s+p.finished,0), clicks=j.clicks.reduce((s,c)=>s+ +c.n,0), nreq=j.requests.filter(r=>r.status==='new').length;
  const since=new Date(j.from+'T00:00:00'), reg=j.regTotal??j.buyers.filter(b=>new Date(b.created)>=since).length, per=(PER.find(p=>p[0]===j.days)||PER[1]);
  const inPer=j.days===365?'за год':'за '+per[1];
  const cur=P[prod]||P[0];
  const kpi=(t,v,n)=>`<div class="kpi"><span>${t}</span><b>${v}</b><em>${n}</em></div>`;
  // «Инструкции» есть только там, где передан модуль загрузки и согласования (assets/jobs.js)
  if(!tab||(tab==='in'&&!o.jobs)||(tab==='dc'&&!o.docs)) tab=o.jobs?'in':'ov';
  const tabs=[...(o.jobs?[['in','Инструкции',o.jobs.need]]:[]),...(o.docs?[['dc','Документы']]:[]),['ov','Обзор'],['st','Время сборки'],['rv','Оценки шагов'],['ap','Обращения'],['rq','Заявки покупателей',nreq],['cu','Покупатели'],['up','Допродажи'],['fk','Серийные номера',j.auth.length]];
  const perTabs=['ov','st','rv','ap','up'];
  // сначала выбираем инструкцию, ниже показываем шаги и комментарии только по ней
  const avg=p=>{ const v=p.steps.reduce((a,s)=>a+ +s.votes,0); return v?(p.steps.reduce((a,s)=>a+s.score*s.votes,0)/v).toFixed(1).replace('.',',')+' из 5':'нет оценок'; };
  const pick=sub=>P.length?`<div class="pki"><h2>${P.length>1?'Выберите инструкцию':'Инструкция'}</h2><div class="pkg">${P.map((p,i)=>`<button type="button" data-prod="${i}" class="${p===cur?'on':''}" aria-pressed="${p===cur}"><b>${E(p.title)}</b><em>${sub(p)}</em></button>`).join('')}</div></div>`:'';
  const comm=cur?j.comments.filter(c=>c.product===cur.title):[];
  const none=`<p class="muted emp">Инструкций пока нет. После публикации первой здесь появятся шаги, время и&nbsp;оценки.</p>`;
  const slow=cur&&cur.steps.length?[...cur.steps].sort((a,b)=>b.median_s-a.median_s)[0]:null;
  let drop=null; if(cur&&cur.opens>=10) cur.steps.forEach((s,i)=>{ const d=(i?cur.steps[i-1].reached:cur.opens)-s.reached; if(d>0&&(!drop||d>drop.d)) drop={d,s}; });
  const steps=cur&&cur.steps.length?cur.steps:null, base=cur?Math.max(1,cur.opens):1;
  const st=steps?`<div class="drop2"><div class="r h"><span>Шаг</span><span>Открыли шаг</span><span></span><span>Время</span></div>${steps.map(s=>`<div class="r${drop&&drop.s===s?' hot':''}"><span>${s.step}. ${E(name(cur,s.step))||'Шаг '+s.step}</span><div class="bar"><i style="width:${Math.round(s.reached/base*100)}%"></i></div><b>${Math.round(s.reached/base*100)}%</b><span class="tm">${T(s.median_s)}</span></div>`).join('')}</div>
    <p class="note2">${drop?`Чаще всего не&nbsp;открывают шаг ${drop.s.step}: ${N(drop.d)}. `:''}${slow&&slow.median_s?`Дольше всего идёт шаг ${slow.step}, ${T(slow.median_s)}. `:''}Время на&nbsp;шаг считаем по&nbsp;медиане.</p>`:none;
  const rated=steps?steps.filter(s=>s.votes):[], worst=rated.filter(s=>s.score<4).sort((a,b)=>a.score-b.score)[0];
  const rv=steps?`<table class="t"><tr><th>Шаг</th><th>Оценка</th><th>Голосов</th></tr>${steps.map(s=>`<tr><td>${s.step}. ${E(name(cur,s.step))||'Шаг '+s.step}</td><td>${s.votes?`<span class="stars">${stars(s.score)}</span> ${String(s.score).replace('.',',')}`:'<span class="muted">нет оценок</span>'}</td><td>${s.votes}</td></tr>`).join('')}</table>${worst?`<p class="note2">Хуже всего понятен шаг ${worst.step}. Его стоит переделать первым.</p>`:''}`:none;
  // обращения: заявки покупателей всех видов и оценки шага 1–2
  const KN=[['part','Нет детали'],['defect','Брак'],['help','Вопрос по&nbsp;сборке'],['low','Непонятный шаг']], A=j.appeals||{rows:[],parts:[]};
  const sum=r=>KN.reduce((s,[k])=>s+(+r[k]||0),0), apAll=A.rows.reduce((s,r)=>s+sum(r),0), apOpen=A.rows.reduce((s,r)=>s+r.opens,0);
  const per100=(n,o)=>o?(n/o*100).toFixed(1).replace('.',',').replace(',0',''):'нет данных';
  const topK=KN.map(([k,t])=>[A.rows.reduce((s,r)=>s+(+r[k]||0),0),t]).sort((a,b)=>b[0]-a[0])[0];
  const ever=A.rows.reduce((s,r)=>s+sum(r.all||{}),0), everOpen=A.rows.reduce((s,r)=>s+(r.opens_all||0),0);
  const ap=`<div class="kpis">${kpi('Обращений',N(apAll),inPer)}${kpi('На&nbsp;100 открытий',per100(apAll,apOpen),apOpen?N(apOpen)+' '+pl(apOpen,'открытие','открытия','открытий'):'открытий не&nbsp;было')}${kpi('Чаще всего',apAll?topK[1]:'нет',apAll?N(topK[0])+' из&nbsp;'+N(apAll):'обращений не&nbsp;было')}${kpi('За&nbsp;всё время',N(ever),everOpen?per100(ever,everOpen)+' на&nbsp;100 открытий':'с&nbsp;первой публикации')}</div>
    <div class="panel"><h2>Обращения по&nbsp;товарам</h2><div class="ox"><table class="t apt"><tr><th>Товар</th><th>Всего</th><th>На&nbsp;100 открытий</th>${KN.map(k=>`<th>${k[1]}</th>`).join('')}<th>Открыли</th></tr>${A.rows.map(r=>`<tr><td>${E(r.title)}</td><td><b>${N(sum(r))}</b></td><td>${r.opens?per100(sum(r),r.opens):'<span class="muted">нет данных</span>'}</td>${KN.map(([k])=>`<td>${+r[k]?N(r[k]):'<span class="muted">0</span>'}</td>`).join('')}<td>${N(r.opens)}</td></tr>`).join('')||empty(8,'Товары появятся после публикации первой инструкции')}</table></div>
    <p class="note2">Обращение: заявка покупателя из&nbsp;кабинета (нет детали, брак, вопрос по&nbsp;сборке) или оценка шага 1–2&nbsp;звезды. Чем меньше обращений на&nbsp;100 открытий, тем спокойнее товар.</p></div>
    <div class="panel" style="margin-top:16px"><h2>Какие детали просят чаще</h2><table class="t"><tr><th>Деталь</th><th>Товар</th><th>Заявок</th><th>Штук</th></tr>${A.parts.map(p=>`<tr><td>${E(p.part)}</td><td>${E(p.product)}</td><td>${N(p.n)}</td><td>${N(p.q)}</td></tr>`).join('')||empty(4,'Заявок на&nbsp;детали пока не&nbsp;было')}</table><p class="note2">За&nbsp;всё время. Если одну и&nbsp;ту&nbsp;же деталь просят часто, проверьте комплектацию на&nbsp;упаковке.</p></div>`;
  root.innerHTML=`${(j.holds||[]).map(h=>`<div class="panel ban"><b>Инструкция «${E(h.title)}» временно снята.</b> ${E(h.note)} Покупатель по&nbsp;QR видит просьбу остановиться.</div>`).join('')}${j.pending?'<div class="panel ban"><b>Заявка на&nbsp;проверке.</b> Откроем кабинет в&nbsp;течение рабочего дня. Файлы инструкций можно отправить уже сейчас.</div>':''}${o.banner||''}
  <div class="bl"><nav class="side">${tabs.map(([k,t,n])=>`<button type="button" data-t="${k}" class="${k===tab?'on':''}">${t}${n?` <i>${n}</i>`:''}</button>`).join('')}</nav><div>
  <div class="per" ${perTabs.includes(tab)?'':'hidden'}>${PER.map(([d,t])=>`<button type="button" data-d="${d}" class="${d===j.days?'on':''}">${t}</button>`).join('')}</div>
  <section class="tab" data-s="in"></section><section class="tab" data-s="dc"></section>
  <section class="tab" data-s="ov">
    <div class="kpis">${kpi('Открыли инструкцию',N(opens),inPer)}${kpi('Закончили сборку',opens?Math.round(fin/opens*100)+'%':'0%',N(fin)+' '+pl(fin,'сборка','сборки','сборок'))}${kpi('Зарегистрировали товар',N(reg),inPer)}${kpi('Переходы в&nbsp;магазин',N(clicks),'из допродаж')}</div>
    <div class="grid2"><div class="panel chart"><h2>Открытия инструкций</h2>${chart(series(j.from,j.days,j.daily))}<p class="note2">${j.days>90?'По месяцам':j.days>30?'По неделям':'По дням'}. Закончили сборку те, кто дошёл до&nbsp;последнего шага и&nbsp;открыл не&nbsp;меньше половины.</p></div>
    <div class="panel"><h2>По товарам</h2><table class="t"><tr><th>Товар</th><th>Открыли</th><th>Закончили</th></tr>${P.map(p=>`<tr><td>${E(p.title)}</td><td>${N(p.opens)}</td><td>${p.opens?Math.round(p.finished/p.opens*100)+'%':'0%'}</td></tr>`).join('')||empty(3,'Товары появятся после публикации первой инструкции')}</table>
    <h2 style="margin-top:18px">По городам</h2><table class="t">${cities(j.buyers)||empty(2,'Появятся, когда покупатели зарегистрируют товар')}</table></div></div></section>
  <section class="tab" data-s="st">${pick(p=>p.total_s?'сборка '+T(p.total_s):'нет данных')}<div class="panel"><h2>${cur?E(cur.title)+': ':''}время и&nbsp;прохождение шагов</h2>${cur&&cur.total_s?`<p class="big">${T(cur.total_s)} <span class="muted">на&nbsp;всю сборку</span></p>`:''}${st}</div></section>
  <section class="tab" data-s="rv">${pick(avg)}<div class="panel"><h2>${cur?E(cur.title)+': ':''}насколько понятен каждый шаг</h2>${rv}</div>
    <div class="panel" style="margin-top:16px"><h2>${cur?E(cur.title)+': ':''}комментарии сборщиков</h2><table class="t"><tr><th>Оценка</th><th>Шаг</th><th>Комментарий</th></tr>${comm.map(c=>`<tr><td class="stars">${stars(c.score)}</td><td>${c.step}. ${E(name(cur,c.step))||'Шаг '+c.step}</td><td>${E(c.comment)}</td></tr>`).join('')||empty(3,'После каждого шага сборщик может поставить оценку и&nbsp;написать, что было непонятно')}</table></div></section>
  <section class="tab" data-s="ap">${ap}</section>
  <section class="tab" data-s="rq"><div class="panel"><h2>Заявки покупателей</h2><div class="ox"><table class="t"><tr><th>Дата</th><th>Товар</th><th>Деталь</th><th class="hm">Покупатель</th><th>Статус</th></tr>${j.requests.map(r=>rqRow(r,{...o,ship:o.cdek?j.ship:null})).join('')||empty(5,'Заявок нет')}</table></div></div>${j.ship&&o.cdek?shp(j.ship):''}</section>
  <section class="tab" data-s="cu"><div class="panel"><div class="hd"><h2>Покупатели · ${N(j.regTotal??j.buyers.length)}</h2>${j.regTotal?'<span class="muted">последние 5</span>':''}${j.buyers.length&&o.exportHref?`<a class="btn2 ghost" href="${o.exportHref}">Выгрузить CSV</a>`:''}</div><div class="ox"><table class="t"><tr><th>Покупатель</th><th>Товар</th><th class="hm">Город</th><th class="hm">Гарантия</th><th>Рассылки</th></tr>${j.buyers.map(b=>`<tr><td>${E(b.email)}<br><span class="muted">${E(b.phone)}</span></td><td>${E(b.product)}${b.serial?`<br><span class="muted">${E(b.serial)}</span>`:''}</td><td class="hm">${E(b.city)}</td><td class="hm">${b.bought?(until(b.bought,b.warranty_m)?'до '+until(b.bought,b.warranty_m):'куплен '+D(b.bought)):'<span class="muted">дата не&nbsp;указана</span>'}</td><td><span class="tag ${b.mail_ok?'':'n'}">${b.mail_ok?'Да':'Нет'}</span></td></tr>`).join('')||empty(5,'Покупатели появятся, когда зарегистрируют товар после сборки')}</table></div><p class="note2">Писать о&nbsp;новинках можно только тем, у&nbsp;кого «Рассылки: да».</p></div></section>
  <section class="tab" data-s="up"><div class="panel"><h2>Переходы к&nbsp;товарам из&nbsp;инструкций</h2><table class="t"><tr><th>Что предлагаем</th><th>Где</th><th>Переходы</th></tr>${j.clicks.map(c=>`<tr><td>${E(c.item)}</td><td>${E(c.product)}, шаг ${c.step}</td><td>${N(c.n)}</td></tr>`).join('')||empty(3,'Пришлите, что подходит к&nbsp;товару: чехол, запчасти, вторую модель. Добавим в&nbsp;инструкцию и&nbsp;посчитаем переходы')}</table></div></section>
  <section class="tab" data-s="fk"><div class="panel"><h2>Серийные номера</h2><p class="muted" style="font-size:14px;margin:0 0 12px">Номеров в&nbsp;базе: ${N(j.serials)}</p><table class="t"><tr><th>Дата</th><th>Номер</th><th>Что случилось</th><th class="hm">Город</th></tr>${j.auth.map(a=>`<tr><td>${D(a.created)}</td><td>${E(a.serial)}</td><td><span class="tag w">${a.kind==='repeat'?'Зарегистрирован повторно':'Номера нет в&nbsp;базе'}</span></td><td class="hm">${E(a.city)}</td></tr>`).join('')||empty(4,'Подозрительных номеров нет')}</table><p class="note2">Неизвестный номер может означать подделку, повторная регистрация: перепродажу или копию наклейки.</p></div></section>
  </div></div>`;
  if(o.jobs) root.querySelector('[data-s=in]').append(o.jobs.el);
  if(o.docs) root.querySelector('[data-s=dc]').append(o.docs.el);
  const show=()=>{ root.querySelectorAll('.side button').forEach(b=>b.classList.toggle('on',b.dataset.t===tab)); root.querySelectorAll('.tab').forEach(s=>s.classList.toggle('on',s.dataset.s===tab)); root.querySelector('.per').hidden=!perTabs.includes(tab); };
  show();
  root.querySelectorAll('.side button').forEach(b=>b.onclick=()=>{ tab=b.dataset.t; show(); });
  root.querySelectorAll('.per button').forEach(b=>b.onclick=()=>o.period&&o.period(+b.dataset.d));
  root.querySelectorAll('[data-prod]').forEach(b=>b.onclick=()=>{ prod=+b.dataset.prod; brand(root,j,o); });
  root.querySelectorAll('select[data-id]').forEach(s=>s.onchange=()=>o.status&&o.status(+s.dataset.id,s.value));
  const again=()=>o.period&&o.period(j.days);
  root.querySelectorAll('[data-cdek]').forEach(x=>{ const b=x.querySelector('button'), m=x.querySelector('.msg'); b.onclick=async()=>{ const w=+x.querySelector('input').value; if(!(w>0)){ m.textContent='Впишите вес посылки в граммах'; return; } b.disabled=true; m.textContent='Оформляем…'; const r=await o.cdek('cdek_create',{id:+x.dataset.cdek,weight:w}).catch(()=>0); if(r&&r.ok) again(); else { b.disabled=false; m.textContent=(r&&r.error)||'Не получилось, попробуйте ещё раз.'; } }; });
  root.querySelectorAll('[data-cdekw]').forEach(b=>b.onclick=async()=>{ b.disabled=true; await o.cdek('cdek_create',{id:+b.dataset.cdekw}).catch(()=>0); again(); });
  const sf=root.querySelector('#shf'); if(sf){ const m=sf.querySelector('.msg'), fp=sf.from_point, fc=sf.from_city;
    const load=async()=>{ const c=fc.value.trim(); if(c.length<2) return; m.textContent='Ищем пункты…'; const r=await o.cdekGet('ship_points&city='+encodeURIComponent(c)).catch(()=>0); m.textContent=''; if(!r||!r.ok){ m.textContent=(r&&r.error)||'Не получилось, попробуйте ещё раз.'; return; } if(!r.points.length){ m.textContent='В этом городе пунктов приёма не нашли. Проверьте название.'; return; } const was=fp.value; fp.innerHTML='<option value="">Выберите пункт</option>'+r.points.map(p=>`<option value="${E(p.code)}" data-a="${E(p.addr)}">${E(p.addr)}</option>`).join(''); fp.value=was; if(fp.selectedIndex<0) fp.value=''; };
    if(fc){ fc.onchange=load; if(fc.value) load(); }
    sf.onsubmit=async e=>{ e.preventDefault(); const d=Object.fromEntries(new FormData(sf)); d.test=sf.test.checked; if(fp){ const op=fp.selectedOptions[0]; d.from_addr=op&&fp.value?op.dataset.a||'':''; } m.textContent='Проверяем…'; const r=await o.cdek('ship_save',d).catch(()=>0); if(r&&r.ok) again(); else m.textContent=(r&&r.error)||'Не получилось, попробуйте ещё раз.'; };
    const off=sf.querySelector('#shoff'); if(off) off.onclick=async()=>{ if(!confirm('Отключить СДЭК? Ключи будут удалены, заявки останутся.')) return; await o.cdek('ship_save',{off:true}).catch(()=>0); again(); }; }
  root.querySelectorAll('[data-trk]').forEach(x=>x.onchange=async()=>{ const r=await Promise.resolve(o.track(+x.dataset.trk,x.value.trim())).catch(()=>0); x.style.borderColor=r&&r.ok?'#1c8a4a':'#d33'; const s=root.querySelector(`select[data-id="${x.dataset.trk}"]`); if(r&&r.ok&&s&&s.value==='new'&&x.value.trim()) s.value='sent'; });
}
// подключение СДЭК на ключах производителя: только в настоящем кабинете
const shp=s=>`<div class="panel shp" style="margin-top:16px"><h2>Отправка через СДЭК</h2>
  <p class="muted sm">Подключите свой договор со&nbsp;СДЭК, и&nbsp;отправление будет создаваться кнопкой прямо в&nbsp;заявке: трек‑номер появится сам, останется распечатать наклейку и&nbsp;сдать посылку. Отправление оформляется от&nbsp;вашего имени и&nbsp;по&nbsp;вашему договору. Ключ создаётся в&nbsp;личном кабинете СДЭК, раздел «Интеграция».</p>
  ${s.on?`<p class="shok">${s.ready?'СДЭК подключён':'Ключи приняты. Выберите пункт, куда сдаёте посылки'}${s.test?', тестовый режим':''}. Идентификатор ${E(s.id)}</p>`:''}
  <form id="shf"><div class="g2s"><div><label for="sh1">${s.on?'Новый идентификатор, если меняете':'Идентификатор (Account)'}</label><input id="sh1" name="id" autocomplete="off" ${s.on?'':'required'}></div><div><label for="sh2">${s.on?'Новый пароль, если меняете':'Пароль (Secure password)'}</label><input id="sh2" name="secret" type="password" autocomplete="new-password" ${s.on?'':'required'}></div></div>
  <label class="ck"><input type="checkbox" name="test" ${s.test?'checked':''}> Тестовый режим СДЭК, без настоящих отправлений</label>
  ${s.on?`<div class="g2s"><div><label for="sh3">Город отправки</label><input id="sh3" name="from_city" value="${E(s.from_city)}" placeholder="Например, Гатчина"></div><div><label for="sh4">Пункт, куда сдаёте посылки</label><select id="sh4" name="from_point"><option value="${E(s.from_point)}" data-a="${E(s.from_addr)}">${s.from_point?E(s.from_addr):'Сначала впишите город'}</option></select></div></div>
  <label for="sh5">Код тарифа СДЭК</label><input id="sh5" name="tariff" inputmode="numeric" value="${s.tariff}" style="max-width:140px"><p class="muted sm" style="margin:6px 0 0">136: посылка от&nbsp;пункта до&nbsp;пункта по&nbsp;договору интернет‑магазина. Если у&nbsp;вас другой договор, код подскажет менеджер СДЭК.</p>`:''}
  <p class="msg"></p><div class="acts2"><button class="btn2">${s.on?'Сохранить':'Подключить'}</button>${s.on?'<button type="button" class="btn2 ghost" id="shoff">Отключить</button>':''}</div></form></div>`;
// строка заявки на деталь: одна и та же у производителя и в админке
const rqRow=(r,o)=>`<tr><td>${D(r.created)}</td><td>${E(r.product)}</td><td><b>${r.kind==='help'?'Вопрос по&nbsp;сборке':E(r.part)+' × '+r.qty}</b>${r.kind==='defect'?' <span class="tag w kt">брак</span>':''}${dlv(r)||r.note?`<div class="dl">${dlv(r)?dlv(r)+'<br>':''}${E([r.fio,r.phone].filter(Boolean).join(', '))}${r.note?`<br>${E(r.note)}`:''}</div>`:''}</td><td class="hm">${E(r.email)}<br><span class="muted">${E([r.phone,r.city].filter(Boolean).join(', '))}</span></td><td><select data-id="${r.id}">${Object.entries(ST).map(([k,v])=>`<option value="${k}" ${k===r.status?'selected':''}>${v}</option>`).join('')}</select>${o.track?`<input class="trk" data-trk="${r.id}" value="${E(r.track||'')}" placeholder="Трек‑номер" aria-label="Трек‑номер" maxlength="40">`:''}${o.ship&&o.ship.ready&&r.way==='cdek'&&r.point&&!r.track&&!r.cdek?`<div class="cdk" data-cdek="${r.id}"><input type="number" inputmode="numeric" min="1" max="30000" placeholder="Вес, г" aria-label="Вес посылки в граммах"><button type="button" class="btn2">Оформить в&nbsp;СДЭК</button><p class="msg"></p></div>`:''}${o.ship&&r.cdek?(r.track?`<a class="link lbl2" href="/api/?a=cdek_label&id=${r.id}" target="_blank" rel="noopener">Наклейка СДЭК</a>`:`<button type="button" class="btn2 ghost lbl2" data-cdekw="${r.id}">Узнать трек</button>`):''}</td></tr>`;
function cities(b){ const c={}; b.forEach(x=>{ if(x.city) c[x.city]=(c[x.city]||0)+1; }); const n=Object.values(c).reduce((a,x)=>a+x,0);
  return Object.entries(c).sort((a,x)=>x[1]-a[1]).slice(0,6).map(([k,v])=>`<tr><td>${E(k)}</td><td>${Math.round(v/n*100)}%</td></tr>`).join(''); }

/* ---------- кабинет покупателя ---------- */
function buyer(root,j,o){
  const B=o.base, inf=o.info||{};
  const card=i=>{ const kept=+i.scan&&!i.bought, name=i.title||i.product_text||'Товар', w=until(i.bought,i.warranty_m), docs=[...(i.files||[]).map(f=>[f.title,f.u||'/d/?'+i.pid+'&f='+f.id]),...links(i.docs)], shop=links(i.shop);
    const tags=[i.hold?'<span class="tag w">Остановитесь: инструкция временно снята</span>':'',+i.verified?`<span class="tag">✓ Номер есть в&nbsp;базе${i.company?', '+E(i.company):''}</span>`:i.serial?'<span class="tag w">Номера нет в&nbsp;базе производителя</span>':'', w?`<span class="tag">Гарантия до&nbsp;${w}</span>`:i.bought?`<span class="tag n">Куплен ${D(i.bought)}</span>`:''].join('');
    return `<article class="panel prod" data-item="${i.id}"><div class="ph">${i.slug?`<img src="${o.img(i.slug)}" alt="${E(name)}" onerror="this.remove()">`:''}</div><div>
      <h3>${E(name)}</h3><div class="meta">${i.serial?'Серийный номер '+E(i.serial)+' · ':''}${kept?'сохранён по&nbsp;QR':'добавлен'} ${D(i.created)}</div><div class="tags">${tags}</div>
      <div class="acts">${i.slug?`<a class="btn2" href="${B}${E(i.slug)}/${i.serial?'?sn='+encodeURIComponent(i.serial):''}">Инструкция</a>`:''}<button type="button" class="btn2 acc" data-miss="${i.id}">Сообщить о&nbsp;проблеме</button>${i.bought?'':`<button type="button" class="btn2 ghost" data-war="${i.id}">Активировать гарантию</button>`}${o.demo?'':`<button type="button" class="btn2 ghost" data-del="${i.id}">Убрать</button>`}${i.care?`<button type="button" class="btn2 ghost" data-care="${i.id}">Уход</button>`:''}</div>
      ${docs.length?`<div class="lst"><b>Документы</b>${docs.map(d=>`<a class="link" href="${E(d[1])}" target="_blank" rel="noopener">${E(d[0])}</a>`).join('')}</div>`:''}${shop.length?`<div class="lst"><b>Подойдёт к&nbsp;товару</b>${shop.map(d=>`<a class="link" href="${E(d[1])}" target="_blank" rel="noopener">${E(d[0])}</a>`).join('')}</div>`:''}</div></article>`; };
  root.innerHTML=`${o.demo?'':'<div class="scn"><button type="button" class="btn2 acc" id="scan">Отсканируйте QR</button><span>Наведите камеру на&nbsp;код с&nbsp;коробки, и&nbsp;инструкция появится здесь.</span></div>'}<div class="prods">${j.items.map(card).join('')||'<div class="panel"><h2>Товаров пока нет</h2><p class="muted" style="margin:0">Отсканируйте QR‑код на&nbsp;коробке, и&nbsp;товар появится здесь сам.</p></div>'}</div>
  <div class="two2"><section class="panel chk2"><h2>Добавить товар</h2><p class="muted sm">Если нет QR‑кода, впишите серийный номер с&nbsp;наклейки или название.</p><form id="addf"><input name="serial" placeholder="Серийный номер" autocomplete="off"><input name="product" placeholder="Название товара"><button class="btn2">Добавить</button></form><p class="msg"></p></section>
  <section class="panel chk2"><h2>Проверить серийный номер</h2><p class="muted sm">Номер на&nbsp;наклейке рядом с&nbsp;QR‑кодом.${o.demo?' Попробуйте TP‑24‑08812 или любой другой.':''}</p><form id="chk"><input name="serial" placeholder="Например, TP‑24‑08812" autocomplete="off" required><button class="btn2">Проверить</button></form><div class="res"></div></section></div>
  <section class="panel" style="margin-top:16px"><h2>Мои заявки</h2><ul class="reqs">${j.requests.map(r=>`<li><span>${r.kind==='help'?'Вопрос по&nbsp;сборке':(r.kind==='defect'?'Брак: ':'')+E(r.part)+', '+r.qty+'&nbsp;шт'} · ${E(r.product)}${r.kind==='help'&&r.note?`<small>${E(r.note)}</small>`:''}${dlv(r)?`<small>${dlv(r)}</small>`:''}${r.track?`<small>Трек‑номер: <b>${E(r.track)}</b></small>`:''}</span><span class="tag ${r.status==='new'?'w':''}">${ST[r.status]||E(r.status)}, ${D(r.created)}</span></li>`).join('')||'<li class="muted">Заявок нет</li>'}</ul></section>
  <label class="ag3"><input type="checkbox" id="mailok" ${j.mail_ok?'checked':''}> Получать письма об&nbsp;уходе, запчастях и&nbsp;аксессуарах</label>
  <div class="mod" role="dialog" aria-modal="true"><div class="box"></div></div>`;
  let off=null; const mod=root.querySelector('.mod'), box=mod.querySelector('.box'), close=()=>{ mod.classList.remove('on'); if(off){ off(); off=null; } }, item=id=>j.items.find(i=>+i.id===+id);
  const open=h=>{ box.innerHTML=h; mod.classList.add('on'); box.querySelectorAll('[data-close]').forEach(b=>b.onclick=close); };
  mod.onclick=e=>{ if(e.target===mod) close(); };
  const send=(f,fn)=>f.onsubmit=async e=>{ e.preventDefault(); const m=f.querySelector('.msg')||f.parentNode.querySelector('.msg'); m.textContent=''; const r=await fn(Object.fromEntries(new FormData(f))).catch(()=>0); if(r&&r.ok){ close(); o.reload(); } else m.textContent=(r&&r.error)||'Не получилось, попробуйте ещё раз.'; };
  root.querySelectorAll('[data-miss]').forEach(b=>b.onclick=()=>{ const i=item(b.dataset.miss), ps=(inf[i.slug]||{}).parts||[], p0=j.requests.find(r=>r.way)||{}, U=j.user||{}, L={way:p0.way||'cdek',city:p0.city||U.city||'',addr:p0.addr||'',fio:p0.fio||U.name||'',phone:p0.phone||U.phone||''};
    open(`<form><h3>Сообщить о&nbsp;проблеме</h3><p class="muted sm" style="margin:0">Обращение увидит производитель. Он&nbsp;свяжется с&nbsp;вами по&nbsp;телефону или почте.</p>
      <label>Что случилось</label><div class="ways kds">${[['part','Не&nbsp;хватает детали'],['defect','Деталь с&nbsp;браком'],['help','Не&nbsp;могу собрать']].map(([k,v],n)=>`<label><input type="radio" name="kind" value="${k}" ${n?'':'checked'}><span>${v}</span></label>`).join('')}</div><div class="kd">${ps.length?`<label>Выберите деталь</label><div class="parts2">${ps.map(p=>`<button type="button" data-v="${E((p[0]?p[0]+', ':'')+p[1])}"><b>${E(p[0]||'•')}</b>${E(p[1])}</button>`).join('')}</div>`:''}<div class="g3"><div><label for="rq1">Какая деталь</label><input id="rq1" name="part" required placeholder="Номер или название"></div><div><label for="rq2">Штук</label><input id="rq2" name="qty" type="number" inputmode="numeric" min="1" max="99" value="1"></div></div>
      <label>Как получить</label><div class="ways">${Object.entries(WAY).map(([k,v])=>`<label><input type="radio" name="way" value="${k}" ${k===L.way?'checked':''} required><span>${v[0]}</span></label>`).join('')}</div>
      <label for="rq3">Город</label><input id="rq3" name="city" autocomplete="address-level2" required value="${E(L.city)}">
      <label for="rq4" class="al">Адрес</label><input id="rq4" name="addr" required autocomplete="off" value="${E(L.addr)}"><input type="hidden" name="point"><select class="pts" hidden aria-label="Пункт СДЭК из списка"></select><a class="link pv" target="_blank" rel="noopener">Найти пункт на&nbsp;карте</a></div>
      <div class="g2"><div><label for="rq5">Получатель</label><input id="rq5" name="fio" autocomplete="name" required placeholder="Имя и фамилия" value="${E(L.fio)}"></div><div><label for="rq6">Телефон</label><input id="rq6" name="phone" type="tel" autocomplete="tel" required value="${E(L.phone)}"></div></div>
      <label for="rq7" class="nl">Комментарий, если нужен</label><input id="rq7" name="note" maxlength="300">
      <p class="muted sm dn" style="margin:12px 0 0">Срок и&nbsp;стоимость доставки подтвердит производитель.</p><p class="msg"></p><div class="row2"><button type="button" class="btn2 ghost" data-close>Отмена</button><button class="btn2">Отправить</button></div></form>`);
    const f=box.querySelector('form'); f.querySelectorAll('[data-v]').forEach(x=>x.onclick=()=>{ f.part.value=x.dataset.v; f.querySelectorAll('[data-v]').forEach(y=>y.classList.toggle('on',y===x)); });
    const kd=f.querySelector('.kd'), kn=()=>{ const h=f.kind.value==='help'; kd.hidden=h; kd.querySelectorAll('input,select').forEach(x=>x.disabled=h); f.querySelector('.dn').hidden=h; f.querySelector('.nl').textContent=h?'Что не получается':f.kind.value==='defect'?'Что с деталью':'Комментарий, если нужен'; f.note.required=h; };
    f.querySelectorAll('[name=kind]').forEach(x=>x.addEventListener('change',kn)); kn();
    const wy=()=>{ const w=WAY[f.way.value]||WAY.cdek, m=f.querySelector('.pv'); f.querySelector('.al').textContent=w[1]; f.addr.placeholder=w[1]; m.hidden=!w[2]; m.href='https://yandex.ru/maps/?text='+encodeURIComponent((w[2]+' '+f.city.value).trim()); };
    f.querySelectorAll('[name=way]').forEach(x=>x.onchange=()=>{ if(p0.way!==f.way.value&&f.addr.value===p0.addr) f.addr.value=''; else if(p0.way===f.way.value&&!f.addr.value) f.addr.value=p0.addr||''; wy(); }); const pts=f.querySelector('.pts'); let pt=0;
    const lp=()=>{ clearTimeout(pt); f.point.value=''; pts.hidden=true; pts.required=false; f.addr.hidden=false; f.addr.required=true; if(f.way.value!=='cdek'||!o.points||f.city.value.trim().length<2) return;
      pt=setTimeout(async()=>{ const c=f.city.value.trim(), r=await o.points(+i.id,c).catch(()=>0); if(!r||!r.on||!r.points.length||c!==f.city.value.trim()||f.way.value!=='cdek') return;
        pts.innerHTML='<option value="">Выберите пункт из списка</option>'+r.points.map(p=>`<option value="${E(p.code)}" data-a="${E(p.addr)}">${E(p.addr)}${p.time?', '+E(p.time):''}</option>`).join(''); pts.hidden=false; pts.required=true; f.addr.hidden=true; f.addr.required=false; f.querySelector('.pv').hidden=true;
        const m=r.points.find(p=>p.addr===f.addr.value); if(m){ pts.value=m.code; f.point.value=m.code; } },500); };
    pts.onchange=()=>{ f.point.value=pts.value; if(pts.value) f.addr.value=pts.selectedOptions[0].dataset.a; }; f.addr.oninput=()=>{ f.point.value=''; pts.value=''; };
    f.querySelectorAll('[name=way]').forEach(x=>x.addEventListener('change',lp)); f.city.oninput=()=>{ wy(); lp(); }; wy(); lp();
    send(f,d=>o.post('request',{...d,item:+i.id})); });
  root.querySelectorAll('[data-war]').forEach(b=>b.onclick=()=>{ const i=item(b.dataset.war);
    open(`<form><h3>Активировать гарантию</h3><p class="muted sm" style="margin:0">Гарантия считается с&nbsp;даты покупки. Сохраните чек: по&nbsp;нему подтверждают дату. Производитель увидит товар, дату и&nbsp;ваши контакты.</p><label>Когда купили</label><input type="date" name="bought" required max="${new Date().toLocaleDateString('sv')}"><p class="msg"></p><div class="row2"><button type="button" class="btn2 ghost" data-close>Отмена</button><button class="btn2">Активировать</button></div></form>`);
    send(box.querySelector('form'),d=>o.post('warranty',{...d,item:+i.id})); });
  root.querySelectorAll('[data-care]').forEach(b=>b.onclick=()=>open(`<h3>Уход</h3><ul>${item(b.dataset.care).care.split('\n').filter(Boolean).map(x=>`<li>${E(x)}</li>`).join('')}</ul><div class="row2"><button type="button" class="btn2" data-close>Понятно</button></div>`));
  root.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ const i=item(b.dataset.del);
    open(`<form><h3>Убрать товар?</h3><p class="muted sm" style="margin:0">«${E(i.title||i.product_text)}» пропадёт из&nbsp;кабинета вместе с&nbsp;датой гарантии. Вернуть можно по&nbsp;QR‑коду.</p><p class="msg"></p><div class="row2"><button type="button" class="btn2 ghost" data-close>Отмена</button><button class="btn2">Убрать</button></div></form>`);
    send(box.querySelector('form'),()=>o.post('del_item',{item:+i.id})); });
  const sb=root.querySelector('#scan'); if(sb) sb.onclick=async()=>{
    open(`<h3>Отсканируйте QR</h3><div class="cam"><video playsinline muted></video><i></i></div><p class="muted sm st" style="margin:10px 0 0" role="status">Включаем камеру…</p><div class="row2"><button type="button" class="btn2 ghost" data-close>Закрыть</button><label class="btn2 ph1">Выбрать фото кода<input type="file" accept="image/*" hidden></label></div>`);
    const say=t=>{ const p=box.querySelector('.st'); if(p) p.innerHTML=t; }, vid=box.querySelector('video'); let busy=false, live=true, last=''; off=()=>{ live=false; };
    const got=t=>{ if(busy) return false; const c=IZISCAN.parse(t); if(!c){ if(t!==last) say('Это QR‑код другого сервиса. Нужен код izi с&nbsp;коробки или вкладыша.'); last=t; return false; }
      busy=true; say('Код найден, добавляем…'); o.post('add_item',{...c,qr:1}).catch(()=>0).then(r=>{ if(r&&r.ok){ close(); o.reload(r.new===false?'Этот товар уже в&nbsp;кабинете.':'Готово, товар в&nbsp;кабинете.'); } else { busy=false; say(E((r&&r.error)||'Не получилось. Проверьте интернет и попробуйте ещё раз.')); } }); return false; };
    try{ if(!window.IZISCAN) await new Promise((y,n)=>{ const s=document.createElement('script'); s.src=B+'assets/scan.js?v='+(o.ver||''); s.onload=y; s.onerror=n; document.head.append(s); }); }catch(e){ return say('Сканер не&nbsp;загрузился. Проверьте интернет.'); }
    box.querySelector('input[type=file]').onchange=async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f) return; say('Ищем код на&nbsp;фото…'); const t=await IZISCAN.photo(f).catch(()=>null); if(t) got(t); else say('Код на&nbsp;фото не&nbsp;найден. Снимите ближе и&nbsp;ровнее.'); };
    const no=()=>{ box.querySelector('.cam')?.remove(); say('Камера недоступна. Разрешите доступ в&nbsp;настройках браузера или сфотографируйте код кнопкой ниже.'); };
    if(!live) return; if(!navigator.mediaDevices?.getUserMedia) return no();
    try{ const stop=await IZISCAN.start(vid,got); if(!live) return stop(); off=()=>{ live=false; stop(); }; say('Держите код внутри рамки.'); }catch(e){ if(live) no(); } };
  send(root.querySelector('#addf'),d=>o.post('add_item',{...d,slug:o.slug||''}));
  root.querySelector('#chk').onsubmit=async e=>{ e.preventDefault(); const r=await o.check(e.target.serial.value), q=root.querySelector('.res');
    q.innerHTML=!r.ok?E(r.error):r.found?`<span class="tag">✓ Номер есть в&nbsp;базе производителя</span><p>${E(r.product)}${r.brand?', '+E(r.brand):''}. Сверьте, тот&nbsp;ли это товар.</p>`:'<span class="tag w">Номер не&nbsp;найден</span><p>Такого номера нет в&nbsp;базе производителя. Проверьте, нет ли опечатки, или спросите продавца.</p>'; };
  root.querySelector('#mailok').onchange=e=>o.post('mail_pref',{on:e.target.checked});
}

/* ---------- подвалы ---------- */
const TG='<a class="link" href="https://t.me/tina_digital" target="_blank" rel="noopener">Telegram</a>';
const buyerFoot=()=>`<section class="bfoot"><div class="cwrap2"><h2>Всё о&nbsp;покупке в&nbsp;одном месте</h2><div class="g4">
  <div><h3>Активируйте гарантию</h3><p>Укажите дату покупки в&nbsp;карточке товара, и&nbsp;срок гарантии всегда будет перед глазами.</p></div>
  <div><h3>Закажите деталь</h3><p>Потерялся болт или сломалась ножка? Отправьте заявку из&nbsp;кабинета, производитель увидит ваш товар и&nbsp;номер детали.</p></div>
  <div><h3>Храните документы здесь</h3><p>3D‑инструкция не&nbsp;потеряется при переезде. Паспорт и&nbsp;гарантия лежат в&nbsp;карточке товара, если производитель их&nbsp;добавил.</p></div>
  <div><h3>Докупите то, что подойдёт</h3><p>Чехлы, запчасти и&nbsp;аксессуары именно к&nbsp;вашей модели, без поиска по&nbsp;маркетплейсам.</p></div>
  </div><p class="ask">Купили ещё один товар с&nbsp;QR‑кодом izi? Отсканируйте код, и&nbsp;он&nbsp;добавится в&nbsp;этот&nbsp;же кабинет. Вопрос по&nbsp;кабинету: ${TG}.</p></div></section>`;
const brandFoot=()=>`<section class="bfoot"><div class="cwrap2"><h2>Что можно добавить к&nbsp;инструкции</h2><div class="g4">
  <div><h3>Следующий товар</h3><p>Загрузите бумажную инструкцию или чертёж в&nbsp;разделе «Инструкции», соберём 3D‑модель и&nbsp;QR‑код.</p></div>
  <div><h3>Серийные номера</h3><p>Пришлите список номеров, и&nbsp;покупатель сможет проверить номер с&nbsp;наклейки.</p></div>
  <div><h3>Документы и&nbsp;уход</h3><p>Загрузите паспорт и&nbsp;гарантию в&nbsp;разделе «Документы». Покупатель откроет их&nbsp;по&nbsp;QR‑коду без регистрации.</p></div>
  <div><h3>Допродажи</h3><p>Назовите товары, которые подходят к&nbsp;модели, и&nbsp;мы&nbsp;покажем их&nbsp;после сборки.</p></div>
  </div><p class="ask">Остальное присылайте прямо здесь: в&nbsp;файлах и&nbsp;переписке по&nbsp;инструкции.</p></div></section>`;
window.IZI={E,D,N,rqRow,brand,buyer,buyerFoot,brandFoot,setTab:t=>{tab=t;},badge:n=>{ const b=document.querySelector('.side [data-t=in]'); if(b) b.innerHTML='Инструкции'+(n?` <i>${n}</i>`:''); }};
})();
