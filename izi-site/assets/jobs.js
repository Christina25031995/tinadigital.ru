/* Инструкции в работе: загрузка файлов, переписка, правки, согласование, QR. Один экран для производителя, админки izi и демо. */
(()=>{
const {E,D}=IZI, R=JOBAPI, nb=s=>s;
const EXT=/\.(pdf|jpe?g|png|webp|heic|tiff?|dwg|dxf|dwf|step|stp|iges|igs|stl|obj|3mf|3ds|skp|sldprt|sldasm|slddrw|ipt|iam|idw|prt|asm|par|psm|m3d|a3d|cdw|frw|f3d|x_t|sat|zip|rar|7z|docx?|xlsx?)$/i;
const KIND={part:'Деталь',hw:'Крепёж',order:'Порядок',text:'Текст',view:'Вид',other:'Другое'};
const pl=(n,a,b,c)=>{ n=Math.abs(n)%100; const k=n%10; return n>10&&n<20?c:k===1?a:k>1&&k<5?b:c; };
const sz=b=>b>1048576?(b/1048576).toFixed(b>1e7?0:1).replace('.',',')+' МБ':Math.max(1,Math.round(b/1024))+' КБ';
const when=s=>new Date(s).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).replace(' в ',', ');
const ST={brand:{new:['Файлы у нас','n'],work:['Делаем 3D','n'],review:['Ждёт вашей проверки','w'],fix:['Вносим правки','n'],approved:['Согласовано','']},
  admin:{new:['Новая','w'],work:['Делаем 3D','w'],review:['Проверяет клиент','n'],fix:['Нужно внести правки','w'],approved:['Согласовано','']}};
const PATH=[['new','Файлы'],['work','Делаем 3D'],['review','Проверка по шагам'],['approved','QR‑код']];

window.IZIJOBS=(o)=>{ // o: role, demo, base, info, products, badge(n)
  const api=o.demo?R.demo:R.real, adm=o.role==='admin', el=document.createElement('div'); el.className='jobs';
  let flt='all', find=''; const shut={}; // админка: фильтр, поиск и свёрнутые производители
  let list=[], turn=0, open=0, files=[], pend=0, busy=false;
  const $=s=>el.querySelector(s), $$=s=>[...el.querySelectorAll(s)];
  const say=(m,e)=>{ if(m) m.textContent=e&&e.message?(/fetch|JSON|token|pattern/i.test(e.message)?'Нет связи. Попробуйте ещё раз.':e.message):(e||''); };
  const act=(b,fn)=>async e=>{ e&&e.preventDefault(); if(busy) return; busy=true; if(b) b.disabled=true; const m=(b&&(b.closest('form,.panel')||el).querySelector('.msg')); say(m,''); try{ await fn(); }catch(x){ say(m,x); } busy=false; if(b) b.disabled=false; };
  const tag=j=>{ const [t,c]=ST[adm?'admin':'brand'][j.status]||[j.status,'n']; return `<span class="tag ${c}">${t}</span>`; };
  const revUrl=(j,q='')=>`${o.base}${encodeURIComponent(j.slug)}/?review=${o.demo?'demo-':''}${j.id}${q}`;
  const hash=h=>history.replaceState(history.state,'',location.pathname+location.search+(h?'#'+h:''));

  const needs=j=>+j.unread||(adm?/new|work|fix/.test(j.status):j.status==='review');
  async function load(){ const r=await api.get('jobs'); list=r.jobs; const need=list.filter(needs).length; o.badge&&o.badge(need); if(!open) drawList(); }

  // ---------- список и окно загрузки ----------
  const upBox=()=>`<form class="panel upl" id="jnew"><h2>Отправьте инструкцию в&nbsp;работу</h2>
    <label class="dz" id="dz"><input type="file" multiple><b><span class="dm">Перетащите файлы сюда или&nbsp;</span><u><span class="dm">выберите</span><span class="tm2">Выберите файлы или фото</span></u></b><span>Бумажная инструкция в&nbsp;PDF или фото JPG, PNG. Чертежи CAD: DWG, DXF, STEP, IGES, SolidWorks, Компас, Inventor. Можно архивом ZIP. Один файл до&nbsp;200&nbsp;МБ.</span></label>
    <ul class="fl" id="fl"></ul>
    <div class="uf"><div>${(o.products||[]).length?`<label for="jp">Это новый товар или новая версия?</label><select class="field" id="jp" name="product"><option value="0">Новый товар</option>${o.products.map(p=>`<option value="${+p.id}">Новая версия: ${E(p.title)}</option>`).join('')}</select>`:''}<label for="jt">Название товара</label><input class="field" id="jt" name="title" maxlength="150" placeholder="Например, угольный гриль 90 см" required></div>
    <div><label for="jn">Что важно знать</label><textarea class="field" id="jn" name="note" rows="3" maxlength="3000" placeholder="Где чаще ошибаются, чего нет в бумажной инструкции"></textarea></div></div>
    <button class="btn2 acc big2">Отправить в&nbsp;работу</button><p class="msg" role="alert"></p>${o.demo?'<p class="note2">Это демо: файлы остаются в&nbsp;вашем браузере, на&nbsp;сервер ничего не&nbsp;уходит.</p>':'<p class="note2">Файлы видите только вы и&nbsp;команда izi.</p>'}</form>`;
  const hintOf=j=>{ if(adm) return `Обновлено ${D(j.updated)} · файлов: ${j.files}${j.status==='review'?` · принято ${j.oks} из ${j.steps}`:j.status==='fix'?` · правок: ${j.fixes}`:''}`;
    return {new:'Скоро начнём. Напишем сюда и на почту, если что‑то понадобится.',work:'Собираем модель по вашим файлам.',review:`Проверено шагов: ${j.oks} из ${j.steps}${+j.fixes?`, правок: ${j.fixes}`:''}. Откройте, чтобы продолжить`,fix:'Исправим и вернём вам только изменённые шаги.',approved:'Опубликовано, QR‑код готов.'}[j.status]||''; };
  // производитель: сначала то, что ждёт его проверки, потом наша работа, потом готовое
  const PART=[['Ждут вашей проверки',j=>j.status==='review'],['В&nbsp;работе у&nbsp;izi',j=>!/review|approved/.test(j.status)],['Готовые',j=>j.status==='approved']];
  const parts=row=>PART.map(([t,f])=>{ const L=list.filter(f); return L.length?`<h3 class="jh3">${t} · ${L.length}</h3>${L.map(row).join('')}`:''; }).join('');
  function drawList(){ open=0; turn++; hash('');
    if(!o.demo&&!adm) list.forEach(j=>{ if(j.status==='approved'&&+j.product_id&&!o.products.some(p=>+p.id===+j.product_id)) o.products.push({id:j.product_id,title:j.title}); });
    const row=j=>`<button type="button" class="jr" data-open="${j.id}"><span class="jt"><b>${E(j.title)}</b><em>${hintOf(j)}</em></span>${+j.unread?`<span class="tag w">Новое сообщение</span>`:''}${tag(j)}</button>`, rows=adm?'':parts(row);
    if(adm&&list.length) return drawGroups(row);
    el.innerHTML=(adm?'':upBox())+`<div class="panel jl"><h2>${adm?'Инструкции в&nbsp;работе':'Ваши инструкции'}</h2>${rows||`<p class="muted emp">${adm?'Пока никто не&nbsp;загрузил файлы.':'Здесь появится всё, что вы отправите: на&nbsp;каком этапе работа и&nbsp;что нужно от&nbsp;вас.'}</p>`}</div>`;
    $$('[data-open]').forEach(b=>b.onclick=()=>show(+b.dataset.open,true)); if(!adm) wireUp(); }
  // админка: инструкции собраны по производителям, сверху те, где ждут нас
  const FLT=[['all','Все',()=>true],['us','Ждут нас',needs],['them','У клиента',j=>j.status==='review'&&!+j.unread],['ok','Готовые',j=>j.status==='approved'&&!+j.unread]];
  function drawGroups(row){
    const all=new Map(); list.forEach(j=>{ const k=+j.brand_id; if(!all.has(k)) all.set(k,{k,name:j.company||j.brand_email||'Без названия',mail:j.brand_email||'',jobs:[]}); all.get(k).jobs.push(j); });
    const test=FLT.find(f=>f[0]===flt)[2], q=find.trim().toLowerCase();
    const G=[...all.values()].map(g=>({...g,need:g.jobs.filter(needs).length,show:g.jobs.filter(j=>test(j)&&(!q||(g.name+' '+g.mail+' '+j.title).toLowerCase().includes(q))).sort((a,b)=>!!needs(b)-!!needs(a))})).filter(g=>g.show.length)
      .sort((a,b)=>!!b.need-!!a.need||a.name.localeCompare(b.name,'ru'));
    el.innerHTML=`<div class="gf"><div class="per" role="group" aria-label="Показать">${FLT.map(([k,t,f])=>`<button type="button" data-f="${k}" class="${k===flt?'on':''}" aria-pressed="${k===flt}">${t} · ${list.filter(f).length}</button>`).join('')}</div>${list.length>5||all.size>3?`<input class="field" id="gq" type="search" placeholder="Производитель или товар" aria-label="Найти производителя или товар" value="${E(find)}">`:''}</div>
      ${G.map(g=>`<details class="panel jl gr" data-g="${g.k}" ${shut[g.k]&&!q?'':'open'}><summary><span class="jt"><b>${E(g.name)}</b><em>${g.jobs.length} ${pl(g.jobs.length,'инструкция','инструкции','инструкций')}${g.mail?` · ${E(g.mail)}`:''}</em></span>${g.need?`<span class="tag w">Ждут нас: ${g.need}</span>`:''}</summary>${g.show.map(row).join('')}</details>`).join('')||'<div class="panel"><p class="muted emp">Ничего не&nbsp;нашли. Измените фильтр или запрос.</p></div>'}`;
    $$('[data-open]').forEach(b=>b.onclick=()=>show(+b.dataset.open,true));
    $$('[data-f]').forEach(b=>b.onclick=()=>{ flt=b.dataset.f; drawGroups(row); });
    $$('.gr>summary').forEach(s=>s.onclick=()=>{ const d=s.parentNode; shut[d.dataset.g]=d.open; });
    const i=$('#gq'); if(i) i.oninput=()=>{ find=i.value; const p=i.selectionStart; drawGroups(row); const n=$('#gq'); n.focus(); n.setSelectionRange(p,p); }; }
  function drawFiles(){ const u=$('#fl'); if(!u) return; u.innerHTML=files.map((f,i)=>`<li><span>${E(f.name)}</span><em>${f.err?`<b>${E(f.err)}</b>`:f.p!=null&&f.p<1?Math.round(f.p*100)+'%':f.id?'загружен':sz(f.size)}</em>${busy?'':`<button type="button" data-rm="${i}" aria-label="Убрать ${E(f.name)}">×</button>`}<i style="width:${Math.round((f.p||0)*100)}%"></i></li>`).join('');
    $$('[data-rm]').forEach(b=>b.onclick=()=>{ const f=files[+b.dataset.rm]; files.splice(+b.dataset.rm,1); if(f.id) api.post('job_file_del',{id:f.id}).catch(()=>{}); drawFiles(); }); }
  const pick=(fs)=>{ [...fs].forEach(f=>{ const bad=!EXT.test(f.name)?'формат не подходит':f.size>200*1048576?'больше 200 МБ':!f.size?'файл пустой':''; if(!files.some(x=>x.name===f.name&&x.size===f.size)) files.push({name:f.name,size:f.size,file:f,err:bad}); });
    const t=$('#jt'); if(t&&!t.value&&files[0]) t.value=files[0].name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').slice(0,150); drawFiles(); };
  function drop(z,fn){ const inp=z.querySelector('input'); inp.onchange=()=>{ fn(inp.files); inp.value=''; }; ['dragenter','dragover'].forEach(k=>z.addEventListener(k,e=>{ e.preventDefault(); z.classList.add('on'); })); ['dragleave','drop'].forEach(k=>z.addEventListener(k,e=>{ e.preventDefault(); z.classList.remove('on'); })); z.addEventListener('drop',e=>fn(e.dataTransfer.files)); }
  function wireUp(){ drop($('#dz'),pick); drawFiles(); const f=$('#jnew'), b=f.querySelector('.btn2'), m=f.querySelector('.msg'), sel=$('#jp');
    if(sel) sel.onchange=()=>{ const p=o.products.find(x=>+x.id===+sel.value); if(p) f.title.value=p.title; };
    f.onsubmit=async e=>{ e.preventDefault(); if(busy) return; say(m,''); if(files.some(x=>x.err)) return say(m,'Уберите из списка файлы, которые не подходят.'); if(!files.length) return say(m,'Добавьте хотя бы один файл.');
      const d=Object.fromEntries(new FormData(f)); busy=true; b.disabled=true; b.textContent='Загружаем…'; drawFiles();
      try{ if(!pend) pend=(await api.post('job_new',d)).id;
        for(const x of files) if(!x.id){ x.id=await api.upload(pend,x.file,{},p=>{ x.p=p; drawFiles(); }); drawFiles(); }
        const id=pend; await api.post('job_send',{id,count:files.length,title:d.title,note:d.note}); files=[]; pend=0; busy=false; await show(id,true); load(); return;
      }catch(x){ say(m,x); } busy=false; b.disabled=false; b.innerHTML='Отправить ещё раз'; drawFiles(); }; }

  // ---------- одна инструкция ----------
  async function show(id,top){ const my=++turn; let r; try{ r=await api.get('job',{id}); }catch(e){ if(my!==turn) return; open=0; return drawList(); } if(my!==turn) return; // пока грузилось, ушли на другой экран
    open=+id; hash('job-'+id); draw(r); if(top) el.closest('.bl,#lkBody,#body')?.scrollIntoView({block:'start'}); }
  const reload=async()=>{ await show(open); load(); };
  function draw(r){ const j=r.job, F=r.files.filter(f=>!+f.fix_id), X=r.fixes, dr=X.filter(x=>x.status==='draft'), steps=+j.steps, names=((o.info||{})[j.slug]||{}).steps||[], ok=r.oks.filter(s=>s<=steps).length;
    const nm=s=>`Шаг ${s}${names[s-1]?'. '+E(names[s-1]):''}`, at=PATH.findIndex(p=>p[0]===(j.status==='fix'?'review':j.status));
    const next=(()=>{ for(let s=1;s<=steps;s++) if(!r.oks.includes(s)&&!dr.some(x=>+x.step===s)) return s; return 1; })();
    const files1=(fs)=>fs.map(f=>`<a class="link" href="${E(api.file(f.id))}" target="_blank" rel="noopener">${E(f.name)}</a>`).join(', ');
    const fixRow=x=>`<li class="fx ${x.status}"><div><b>${nm(x.step)}</b><span class="tag n">${KIND[x.kind]||''}</span>${x.part?`<span class="muted">${E(x.part)}</span>`:''}${{draft:'<span class="tag w">Не отправлена</span>',open:`<span class="tag w">${adm?'Исправить':'Вносим'}</span>`,done:`<span class="tag">${j.status==='review'&&!adm?'Исправили, проверьте':'Исправлено'}</span>`,closed:'<span class="tag">Принято</span>'}[x.status]||''}</div><p>${E(x.text)}</p>${r.files.some(f=>+f.fix_id===+x.id)?`<p class="sm2">Фото: ${files1(r.files.filter(f=>+f.fix_id===+x.id))}</p>`:''}${x.reply&&!(adm&&j.status==='fix')?`<p class="rp">Ответ izi: ${E(x.reply)}</p>`:''}
      ${j.slug&&j.status!=='approved'?`<a class="link sm2" href="${revUrl(j,'&step='+x.step+'&fix='+x.id)}">Показать на&nbsp;модели</a>`:''}${adm&&j.status==='fix'?`<form class="af" data-fix="${x.id}"><input class="field" name="reply" maxlength="1000" placeholder="Что исправили, клиент это увидит" value="${E(x.reply)}"><button class="btn2 ${x.status==='done'?'ghost':''}">${x.status==='done'?'Вернуть в работу':'Исправлено'}</button></form>`:''}</li>`;
    let A='';
    if(!adm){
      if(j.status==='new') A='<h2>Файлы у&nbsp;нас</h2><p>Посмотрим их и&nbsp;начнём делать 3D. Если чего‑то не&nbsp;хватит, спросим в&nbsp;переписке ниже.</p>';
      if(j.status==='work') A='<h2>Делаем 3D</h2><p>Когда инструкция будет готова, здесь появится проверка по&nbsp;шагам. Напишем вам на&nbsp;почту.</p>';
      if(j.status==='review'){ const all=ok>=steps&&!dr.length;
        A=`<h2>${all?'Все шаги приняты':'Проверьте инструкцию по&nbsp;шагам'}</h2><div class="pg"><i style="width:${ok/steps*100}%"></i></div><p><b>Принято ${ok} из&nbsp;${steps}</b>${dr.length?`, правок: ${dr.length}`:''}. ${all?'Осталось согласовать, и&nbsp;мы сразу дадим QR‑код для коробки.':+j.round>1?'Принятые шаги проверять снова не&nbsp;нужно, остались только изменённые.':'На&nbsp;каждом шаге нажмите «Всё верно» или напишите, что поправить.'}</p>
          ${all?`<form id="apr"><label for="an">Кто согласует: имя, фамилия, должность</label><input class="field" id="an" name="name" required minlength="5" maxlength="120" autocomplete="name"><button class="btn2 acc big2">Согласовать инструкцию</button> <a class="btn2 ghost" href="${revUrl(j,'&step=1')}">Посмотреть ещё раз</a></form>`:`<a class="btn2 ${dr.length&&ok+new Set(dr.map(x=>+x.step)).size>=steps?'ghost':'acc'} big2" href="${revUrl(j,'&step='+next)}">${ok||dr.length?'Продолжить проверку':'Начать проверку'}</a>${dr.length?` <button type="button" class="btn2 ${ok+new Set(dr.map(x=>+x.step)).size>=steps?'acc':'ghost'} big2" id="ret">Отправить правки (${dr.length})</button>`:''}`}`; }
      if(j.status==='fix') A='<h2>Вносим ваши правки</h2><p>Вернём только изменённые шаги. Остальные уже приняты.</p>';
    }else{
      if(j.status==='new') A='<h2>Новая инструкция</h2><p>Проверьте файлы. Если чего‑то не&nbsp;хватает, спросите в&nbsp;переписке.</p><button type="button" class="btn2 acc" id="take">Взять в&nbsp;работу</button>';
      if(j.status==='work'||j.status==='fix'){ const left=X.filter(x=>x.status==='open').length, I=o.info||{};
        A=`<h2>${j.status==='fix'?(left?`Осталось исправить: ${left}`:'Все правки внесены'):'Когда 3D готова'}</h2><form id="rev"><label for="rs">Готовая 3D‑инструкция</label><select class="field" id="rs" name="slug" required><option value="">Выберите</option>${Object.entries(I).map(([k,v])=>`<option value="${E(k)}" ${k===j.slug?'selected':''}>/${E(k)}/, шагов: ${(v.steps||[]).length}</option>`).join('')}</select>${j.status==='fix'?'<label for="rc">Какие ещё шаги изменились, кроме шагов с&nbsp;правками</label><input class="field" id="rc" name="recheck" inputmode="numeric" placeholder="Например: 4, 7">':''}<button class="btn2 acc" ${left?'disabled':''}>${j.status==='fix'?'Вернуть на&nbsp;проверку':'Отправить на&nbsp;проверку'}</button></form>`; }
      if(j.status==='review') A=`<h2>Клиент проверяет</h2><div class="pg"><i style="width:${ok/steps*100}%"></i></div><p>Принято ${ok} из&nbsp;${steps}. Круг проверки: ${j.round}. <a class="link" href="${revUrl(j,'&step=1')}">Открыть 3D</a></p>`;
    }
    if(j.status==='approved'){ const u=+j.product_id?'https://izi-3d.ru/q/?'+j.product_id:'https://izi-3d.ru/'+j.slug+'/';
      A=`<div class="qr"><div id="qr">${IZIQR.svg(u)}</div><div><h2>Согласовано, QR‑код готов</h2><p>${E(j.ok_name)}, ${D(j.ok_at)}. Печатайте код на&nbsp;коробке или вкладыше от&nbsp;2&nbsp;×&nbsp;2&nbsp;см, белое поле вокруг оставьте.</p><p>Если выйдет новая версия инструкции, код на&nbsp;коробке останется тем&nbsp;же.</p><div class="bts"><button type="button" class="btn2 acc" id="qrd">Скачать QR для&nbsp;печати</button><a class="btn2 ghost" href="${o.base}${E(j.slug)}/" target="_blank" rel="noopener">Открыть инструкцию</a></div></div></div>`; }
    const live=X.filter(x=>x.status!=='closed'), old=X.filter(x=>x.status==='closed'), kept=el.querySelector('#mt')?.value||'';
    el.innerHTML=`<button type="button" class="btn2 ghost" id="back">← Все инструкции</button><div class="jh"><h2>${E(j.title)}</h2>${tag(j)}${adm?`<span class="muted">${E(j.company)}, ${E(j.brand_email)}</span>`:''}</div>
      <ol class="path">${PATH.map((p,i)=>`<li class="${i<at||j.status==='approved'?'ok':i===at?'cur':''}">${p[1]}</li>`).join('')}</ol>
      <div class="jg"><div><section class="panel ac">${A}<p class="msg" role="alert"></p></section>
      ${live.length||old.length?`<section class="panel"><h2>Правки</h2><ul class="fxs">${live.map(fixRow).join('')}</ul>${old.length?`<details><summary>Принятые правки: ${old.length}</summary><ul class="fxs">${old.map(fixRow).join('')}</ul></details>`:''}<p class="msg"></p></section>`:''}
      <section class="panel"><h2>Переписка</h2><div class="ms">${r.msgs.map(m=>m.role==='sys'?`<p class="sys">${E(m.text)}, ${when(m.created)}</p>`:`<div class="m ${m.role===(adm?'admin':'brand')?'me':''}"><p>${E(m.text)}</p><em>${m.role==='admin'?'izi':adm?E(j.company):'Вы'}, ${when(m.created)}</em></div>`).join('')||'<p class="muted emp">Вопросы и&nbsp;ответы по&nbsp;этой инструкции будут здесь.</p>'}</div><form id="mf"><textarea class="field" id="mt" name="text" rows="2" maxlength="3000" placeholder="Сообщение" aria-label="Сообщение" required>${E(kept)}</textarea><button class="btn2">Отправить</button><p class="msg"></p></form></section></div>
      <section class="panel"><h2>Файлы</h2><ul class="fl fl2">${F.map(f=>`<li><a class="link" href="${E(api.file(f.id))}" target="_blank" rel="noopener">${E(f.name)}</a><em>${sz(+f.size)}</em></li>`).join('')||'<li class="muted">Файлов нет</li>'}</ul>${j.status==='approved'?'':`<label class="dz sm3" id="dz2"><input type="file" multiple><b><u>Добавить файлы</u></b></label><p class="msg"></p>`}</section></div>`;
    $('#back').onclick=()=>{ open=0; drawList(); load(); };
    const on=(s,fn)=>{ const b=$(s); if(b) b.onclick=act(b,fn); }, sub=(s,fn)=>{ const f=$(s); if(f) f.onsubmit=act(f.querySelector('button'),()=>fn(Object.fromEntries(new FormData(f)))); }, id=+j.id;
    on('#take',async()=>{ await api.post('job_take',{id}); await reload(); });
    on('#ret',async()=>{ const seenN=ok+new Set(dr.map(x=>+x.step)).size; if(seenN<steps&&!confirm(`Вы посмотрели ${seenN} из ${steps} шагов. Отправить правки сейчас?`)) return; await api.post('job_return',{id}); await reload(); });
    sub('#apr',async d=>{ await api.post('job_approve',{id,name:d.name}); await reload(); });
    sub('#rev',async d=>{ const st=((o.info||{})[d.slug]||{}).steps||[]; if('recheck' in d&&!d.recheck.trim()&&!confirm('Кроме шагов с правками ничего не менялось? Остальные шаги останутся принятыми, производитель их не перепроверит.')) return; await api.post('job_review',{id,slug:d.slug,steps:st.length,recheck:(d.recheck||'').split(/\D+/).filter(Boolean).map(Number)}); await reload(); });
    sub('#mf',async d=>{ await api.post('job_msg',{id,text:d.text}); $('#mt').value=''; await reload(); });
    $$('.af').forEach(f=>f.onsubmit=act(f.querySelector('button'),async()=>{ const x=X.find(y=>+y.id===+f.dataset.fix); await api.post('job_fix_done',{id,fix:+x.id,on:x.status!=='done',reply:f.reply.value}); await reload(); }));
    on('#qrd',async()=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([$('#qr').innerHTML],{type:'image/svg+xml'})); a.download=`izi-qr-${j.slug}.svg`; a.click(); });
    const z=$('#dz2'); if(z) drop(z,async fs=>{ const m=z.parentNode.querySelector('.msg'), L=[...fs], bad=L.find(f=>!EXT.test(f.name)); if(busy||!L.length) return; if(bad) return say(m,`Файл «${bad.name}» не подходит по формату.`); busy=true;
      try{ for(const f of L) await api.upload(id,f,{},p=>{ z.querySelector('b').textContent=`${f.name}: ${Math.round(p*100)}%`; }); await api.post('job_msg',{id,text:'Добавлены файлы: '+L.map(f=>f.name).join(', ')}); busy=false; await reload(); }catch(x){ busy=false; z.querySelector('b').textContent='Добавить файлы'; say(m,x); } });
  }
  const h=(location.hash.match(/^#job-(\d+)$/)||[])[1];
  const ready=(h?show(+h):Promise.resolve()).then(load).catch(()=>{ el.innerHTML='<div class="panel"><p class="muted emp">Не&nbsp;удалось загрузить инструкции. Обновите страницу.</p></div>'; });
  // вернулись из проверки кнопкой «назад» или из другой вкладки: показываем свежее
  addEventListener('pageshow',e=>{ if(e.persisted&&open&&!busy) reload(); });
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&!busy&&el.isConnected&&!el.querySelector('form input:focus,form textarea:focus')&&!files.length){ if(open&&!el.querySelector('#mt')?.value) reload(); } });
  return {el,ready,isOpen:()=>open,reset:()=>{ open=0; R.demo.reset(); return load(); }};
};
})();
