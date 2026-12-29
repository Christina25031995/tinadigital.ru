// Проверка инструкции: открыть ?dbg=1&audit=1. Результат в window.__audit и в <pre id="audit">.
// Правила: крепёж держит материал и что-то соединяет, не торчит в воздух; головку видно на крупном плане;
// названия и количество в карточках совпадают с моделью; у каждой детали шага есть карточка.
export function audit({cfg,parts,fast,steps,ftype,groupMat,THREE,go,N},camDetOf){
  const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z), out=[], mm=x=>Math.round(x*1000), rc=new THREE.Raycaster();
  parts.forEach(p=>{ p.mesh.position.set(0,0,0); p.mesh.quaternion.identity(); p.mesh.updateMatrixWorld(true); });
  const side=new Map(); parts.forEach(p=>{ const m=p.mesh.material; if(!side.has(m)) side.set(m,m.side); m.side=THREE.DoubleSide; });
  const names=p=>p.mk||'без номера';
  // подсказка для правки: куда сдвинуть крепёж вбок, чтобы он прошёл через две детали
  const hints=window.__hints=[]; const near2=(s,own,o,d,L,f,has)=>{ if(hints.filter(h=>h.step===s).length>60) return; const loc=own.filter(p=>p.mesh.geometry.boundingBox.distanceToPoint(f.pos)<0.06);
    const thru=q=>loc.flatMap(p=>{ rc.set(q.clone().addScaledVector(d,-0.02),d); rc.far=0.08; return rc.intersectObject(p.mesh,false).map(h=>[names(p)+'/'+p.step,mm((h.distance-0.02)*10)/10]); }).sort((a,b)=>a[1]-b[1]);
    const u=V().crossVectors(d,Math.abs(d.y)>.9?V(1,0,0):V(0,1,0)).normalize(), v=V().crossVectors(d,u); let best=null;
    for(let r=1;r<=15&&!best;r++) for(let k=0;k<16&&!best;k++){ const off=u.clone().multiplyScalar(Math.cos(k*Math.PI/8)*r/500).addScaledVector(v,Math.sin(k*Math.PI/8)*r/500), T=thru(o.clone().addScaledVector(d,.004).add(off)); const a=T[0]; if(a&&new Set(T.filter(x=>x[1]-a[1]<L*1000).map(x=>x[0])).size>1) best=off.toArray().map(mm).join(','); }
    hints.push({step:s,has,pos:f.pos.toArray().map(x=>+x.toFixed(3)).join(','),d:d.toArray().map(x=>+x.toFixed(2)).join(','),thru:thru(o.clone().addScaledVector(d,.004)).map(x=>x.join(':')).join(' '),shift:best}); };
  for(let s=1;s<N;s++){ const st=steps[s], F=fast.filter(f=>f.step===s&&!f.hole), say=(k,t)=>out.push({step:s,title:st.title,k,t});
    const cnt={}; F.forEach(f=>cnt[f.type]=(cnt[f.type]||0)+1);
    const hw=Object.fromEntries((st.hw||[]).map(h=>[h[0],h]));
    Object.keys(cnt).forEach(t=>{ if(!hw[t]) say('нет карточки крепежа',t); });
    Object.keys(hw).forEach(t=>{ if(!cnt[t]) say('карточка есть, крепежа в модели нет',t); const q=(hw[t][2]||'').match(/^×(\d+)/); if(q&&cnt[t]&&+q[1]!==cnt[t]) say('количество крепежа',`${t}: в карточке ${q[1]}, в модели ${cnt[t]}`);
      const m=t.match(/(\d[\d.]*)x(\d+)/), n=hw[t][1].replace(/,/g,'.').match(/(\d[\d.]*)\s*[×x]\s*(\d+)/); if(m&&n&&!/^washer/.test(t)&&(+m[1]!==+n[1]||+m[2]!==+n[2])) say('название не совпадает с размером',`${t} и «${hw[t][1]}»`); });
    const pc={}; parts.filter(p=>p.step===s&&p.mk).forEach(p=>pc[p.mk]=(pc[p.mk]||0)+1); const card=Object.fromEntries((st.parts||[]).map(p=>[p[0],p]));
    Object.keys(pc).forEach(k=>{ if(!card[k]) say('деталь без карточки',k); else if(card[k][2]&&+card[k][2]!==pc[k]) say('количество деталей',`${k}: в карточке ${card[k][2]}, в модели ${pc[k]}`); });
    Object.keys(card).forEach(k=>{ if(!parts.some(p=>p.mk===k&&p.step<=s)) say('детали из карточки нет в модели',k); });
    if(Object.keys(pc).length&&!F.length&&!st.noHw&&!parts.some(p=>p.step===s&&p.screw)) say('деталь ставится без крепежа, проверьте текст',Object.keys(pc).join(', '));
    const own=parts.filter(p=>p.step<=s), nuts=F.filter(f=>/^nut/.test(f.type)), bad={};
    F.filter(f=>/bolt|screw/.test(f.type)).forEach(f=>{ const T=ftype(f.type), d=V(0,-1,0).applyQuaternion(f.q), o=f.pos.clone().addScaledVector(d,-0.004), L=T.len;
      const near=n=>{ const w=V().subVectors(n.pos,f.pos), a=w.dot(d); return a>0&&w.addScaledVector(d,-a).length()<0.003?a:1e9; }, nut=nuts.filter(n=>near(n)<0.3).sort((a,b)=>near(a)-near(b))[0], till=nut?near(nut):L;
      let solid=0,last=0; const hit=new Set();
      own.forEach(p=>{ rc.set(o,d); rc.far=2; let h=rc.intersectObject(p.mesh,false).map(x=>x.distance-0.004).filter((x,i,a)=>!i||x-a[i-1]>1e-5); if(!h.length) return; if(nut&&h.some(x=>x>-0.0015&&x<till+0.001)) hit.add(p); for(let i=0;i+1<h.length;i+=2){ const a=Math.max(0,h[i]), b=Math.min(L,h[i+1]); if(b>a+1e-4){ solid+=b-a; last=Math.max(last,h[i+1]); hit.add(p); } } });
      if(f.type.includes('washer')) return;
      // отверстие больше болта (колесо на оси): смотрим материал вокруг стержня
      if(T.d>=.008){ const u=V().crossVectors(d,Math.abs(d.y)>.9?V(1,0,0):V(0,1,0)).normalize(); own.forEach(p=>{ if(hit.has(p)) return; rc.set(o.clone().addScaledVector(u,T.d*.9),d); rc.far=L; if(rc.intersectObject(p.mesh,false).length>1) hit.add(p); }); }
      if(cfg.thin&&!nut) own.forEach(p=>{ rc.set(o,d); rc.far=L+.004; if(rc.intersectObject(p.mesh,false).length) hit.add(p); });
      const add=(k,t)=>{ const q=f.type+'|'+k; (bad[q] ||= {n:0,t}).n++; };
      if(hit.size<2){ add('ничего не соединяет',[...hit].map(names).join(', ')||'воздух'); near2(s,own,o,d,nut?L-ftype(nut.type).d*0.8:L,f,[...hit].map(names).join()); }
      if(nut){ const a=V().subVectors(nut.pos,f.pos).dot(d); if(a>L+0.001) add('гайка дальше конца болта',`гайка на ${mm(a)} мм, болт ${mm(L)} мм`); }
      else if(!cfg.thin){ if(/^screw|^hexbolt|^bolt/.test(f.type)&&solid<L*.5) add('держит слишком мало материала',`${mm(solid)} из ${mm(L)} мм`); if(L>last+0.001) add('конец торчит наружу',`на ${mm(L-last)} мм`); } });
    Object.entries(bad).forEach(([k,v])=>{ const [t,m]=k.split('|'); say(m,`${t}, ${v.n} шт: ${v.t}`); });
  }
  side.forEach((sd,m)=>m.side=sd);
  // головка видна на крупном плане
  for(let s=1;s<N;s++){ if(!steps[s].detail||!fast.some(f=>f.step===s&&!f.hole)) continue; go(s); const c=camDetOf(), d=steps[s].detail, g=groupMat(d.group,s,1e9), at=d.tgt.clone().addScaledVector(d.bdir,-d.thru/2-0.006), head=d.bdir.clone().negate(); if(g){ at.applyMatrix4(g); head.transformDirection(g); }
    const w=V().subVectors(at,c); const dist=w.length(); parts.forEach(p=>p.mesh.updateMatrixWorld(true)); rc.set(c,w.normalize()); rc.far=dist-0.004; const h=rc.intersectObjects(parts.filter(p=>p.mesh.visible).map(p=>p.mesh),false)[0];
    if(h) out.push({step:s,title:steps[s].title,k:'головку не видно на крупном плане',t:'закрывает '+names(parts.find(p=>p.mesh===h.object))});
    else if(w.dot(head)>-0.15) out.push({step:s,title:steps[s].title,k:'крупный план не со стороны головки',t:''}); }
  return out;
}

// Крепёж не должен сидеть внутри детали («застрял в текстурах»): открыть ?dbg=1&clip=1, результат в window.__clip.
// По каждому болту, гайке, шайбе: лучи вдоль оси через толщину головки/гайки и поперёк на середине высоты.
// Попадание в деталь значит, что крепёж в неё врезан. Заодно по каждой карточке шага: доля видимых точек.
export async function clip(I){ const T=I.THREE, rc=new T.Raycaster(), out=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
  for(let n=1;n<I.N;n++){ if(I.steps[n].intro) continue; I.go(n); await wait(250);
    const vis=I.parts.filter(p=>p.mesh.visible), sv=new Map(); vis.forEach(p=>{ const m=p.mesh.material; if(!sv.has(m)) sv.set(m,m.side); m.side=T.DoubleSide; p.mesh.updateMatrixWorld(true); });
    const ms=vis.map(p=>p.mesh), res={};
    for(const f of I.fast.filter(f=>f.step===n&&!f.hole)){ const ft=I.ftype(f.type); if(!ft||!ft.geo) continue; const pa=ft.geo.attributes.position, gm=I.groupMat(f.group,n,1e9); let R=0; const vs=[];
      for(let i=0;i<pa.count;i++){ const v=new T.Vector3().fromBufferAttribute(pa,i); vs.push(v); R=Math.max(R,Math.hypot(v.x,v.z)); }
      const isB=/bolt|screw/.test(f.type), sel=isB?vs.filter(v=>Math.hypot(v.x,v.z)>0.62*R):vs; let y0=1e9,y1=-1e9; sel.forEach(v=>{ y0=Math.min(y0,v.y); y1=Math.max(y1,v.y); }); const h=y1-y0;
      const W=v=>{ v=v.clone().applyQuaternion(f.q).add(f.pos); if(gm) v.applyMatrix4(gm); return v; }, D=v=>{ v=v.clone().applyQuaternion(f.q); if(gm) v.transformDirection(gm); return v.normalize(); };
      const bad={}, note=(k,x,dep)=>{ const p=vis.find(p=>p.mesh===x.object), m=k+' '+(p.mk||'?')+'/'+p.step; bad[m]=Math.max(bad[m]||0,dep); };
      for(let a=0;a<8;a++){ const c=Math.cos(a*Math.PI/4+0.3), s=Math.sin(a*Math.PI/4+0.3);
        rc.set(W(new T.Vector3(c*R*0.8,y1,s*R*0.8)),D(new T.Vector3(0,-1,0))); rc.far=h; rc.intersectObjects(ms,false).filter(x=>x.distance>0.0004&&x.distance<h-0.0004).forEach(x=>note('ось',x,Math.min(x.distance,h-x.distance)));
        rc.set(W(new T.Vector3(0,(y0+y1)/2,0)),D(new T.Vector3(c,0,s))); rc.far=R*0.95; rc.intersectObjects(ms,false).forEach(x=>note('бок',x,R*0.95-x.distance)); }
      const key=f.type+' '+(Object.entries(bad).map(([k,v])=>k+' '+(v*1000).toFixed(1)+'мм').join(',')||'ok'); res[key]=(res[key]||0)+1; }
    sv.forEach((s,m)=>m.side=s);
    const cards=[]; for(const e of document.querySelectorAll('#vparts [data-k]')){ const k=e.dataset.k; I.select(null); window.__focus=null; I.select(k); await wait(120); const f=window.__focus; cards.push(k+(f?' '+f.score.toFixed(2)+(f.ghost?' g'+f.ghost:''):'')); } I.select(null);
    out.push('S'+n+' '+(I.steps[n].title||'')+': '+(Object.entries(res).map(([k,v])=>k+' x'+v).join('; ')||'без крепежа')+' || '+cards.join(', ')); }
  return out; }
