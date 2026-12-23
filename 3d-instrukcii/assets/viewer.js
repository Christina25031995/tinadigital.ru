import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {CSS2DRenderer, CSS2DObject} from 'three/addons/renderers/CSS2DRenderer.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export {THREE, mergeGeometries};
export const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);

/* ---------- геометрия ---------- */
// ориентировать геометрию, построенную вдоль +Z от 0 до len, на отрезок a→b
export function orient(geo, a, b, up=V(0,1,0)){
  const z = V().subVectors(b,a).normalize();
  let x = V().crossVectors(up, z); if(x.lengthSq()<1e-6) x = V().crossVectors(V(1,0,0), z);
  x.normalize(); const y = V().crossVectors(z, x);
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(x,y,z).setPosition(a)); return geo;
}
// толстая ломаная → контур
export function thickShape(pts, t){
  const n = pts.length, off = s => pts.map((p,i)=>{
    const a = pts[Math.max(0,i-1)], b = pts[Math.min(n-1,i+1)];
    const d = new THREE.Vector2(b.x-a.x, b.y-a.y).normalize(); let nx=-d.y, ny=d.x;
    let k = 1;
    if(i>0 && i<n-1){ const d1=new THREE.Vector2(p.x-a.x,p.y-a.y).normalize(); const n1=new THREE.Vector2(-d1.y,d1.x);
      k = 1/Math.max(0.35, n1.x*nx+n1.y*ny); }
    return new THREE.Vector2(p.x+nx*t/2*s*k, p.y+ny*t/2*s*k);
  });
  const A = off(1), B = off(-1).reverse();
  return new THREE.Shape([...A, ...B]);
}
export const v2 = (x,y) => new THREE.Vector2(x,y);
// профиль вдоль отрезка
export function profileBar(shape, a, b, up){ const len=a.distanceTo(b); const g=new THREE.ExtrudeGeometry(shape,{depth:len,bevelEnabled:false}); return orient(g,a,b,up); }
// профиль вдоль кривой
export function profileCurve(shape, curve, steps=48){ return new THREE.ExtrudeGeometry(shape,{steps, bevelEnabled:false, extrudePath:curve}); }
export function box(x0,y0,z0,x1,y1,z1){ const g=new THREE.BoxGeometry(Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0)); g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2); return g; }
export function rod(a, b, r, seg=10){ const g=new THREE.CylinderGeometry(r,r,a.distanceTo(b),seg,1); g.rotateX(Math.PI/2); g.translate(0,0,a.distanceTo(b)/2); return orient(g,a,b); }

/* ---------- крепёж ---------- */
function threaded(d, L, tip=false){
  const r=d/2, p=Math.max(0.0005,d*0.15), pts=[V(0,0,0)];
  pts.length=0; pts.push(new THREE.Vector2(0.0001,0));
  for(let y=0;y<L-p;y+=p){ pts.push(new THREE.Vector2(r*0.84,-y)); pts.push(new THREE.Vector2(r,-y-p*0.45)); pts.push(new THREE.Vector2(r,-y-p*0.55)); }
  if(tip){ pts.push(new THREE.Vector2(r*0.86,-L+d*1.2)); pts.push(new THREE.Vector2(0.0002,-L)); }
  else { pts.push(new THREE.Vector2(r*0.86,-L+0.0003)); pts.push(new THREE.Vector2(r*0.6,-L)); pts.push(new THREE.Vector2(0.0001,-L)); }
  return new THREE.LatheGeometry(pts, 28);
}
function panHead(d){ const R=d*0.95, h=d*0.42;
  const pts=[new THREE.Vector2(0.0001,0),new THREE.Vector2(R,0),new THREE.Vector2(R,h*0.45),new THREE.Vector2(R*0.8,h*0.9),new THREE.Vector2(R*0.35,h),new THREE.Vector2(0.0001,h)];
  const g=new THREE.LatheGeometry(pts,40);
  const cross=[box(-R*0.5,h*0.4,-d*0.075, R*0.5,h*1.01,d*0.075), box(-d*0.075,h*0.4,-R*0.5, d*0.075,h*1.01,R*0.5), box(-d*0.16,h*0.3,-d*0.16, d*0.16,h*1.01,d*0.16)];
  return {g, cross}; }
function hexHead(s, h){ const sh=new THREE.Shape(), R=s/Math.sqrt(3); for(let i=0;i<6;i++){ const a=i*Math.PI/3+Math.PI/6; i?sh.lineTo(Math.cos(a)*R,Math.sin(a)*R):sh.moveTo(Math.cos(a)*R,Math.sin(a)*R); }
  const g=new THREE.ExtrudeGeometry(sh,{depth:h*0.86,bevelEnabled:true,bevelSize:s*0.05,bevelThickness:h*0.07,bevelSegments:2,curveSegments:6}); g.rotateX(-Math.PI/2); g.translate(0,h*0.1,0);
  const f=new THREE.CylinderGeometry(s*0.47,s*0.47,h*0.1,40); f.translate(0,h*0.05,0);
  return mergeGeometries([g.toNonIndexed(), f.toNonIndexed()]); }
function hexNut(s, h, d){ const sh=new THREE.Shape(); for(let i=0;i<6;i++){ const a=i*Math.PI/3+Math.PI/6, R=s/Math.sqrt(3); i?sh.lineTo(Math.cos(a)*R,Math.sin(a)*R):sh.moveTo(Math.cos(a)*R,Math.sin(a)*R); }
  const hole=new THREE.Path(); hole.absarc(0,0,d/2,0,Math.PI*2,true); sh.holes.push(hole);
  const g=new THREE.ExtrudeGeometry(sh,{depth:h,bevelEnabled:true,bevelSize:h*0.08,bevelThickness:h*0.08,bevelSegments:2,curveSegments:24}); g.rotateX(-Math.PI/2); g.translate(0,-h/2,0); return g; }
function washer(D, d, t){ const sh=new THREE.Shape(); sh.absarc(0,0,D/2,0,Math.PI*2,false); const h=new THREE.Path(); h.absarc(0,0,d/2,0,Math.PI*2,true); sh.holes.push(h);
  const g=new THREE.ExtrudeGeometry(sh,{depth:t,bevelEnabled:true,bevelSize:t*0.15,bevelThickness:t*0.15,bevelSegments:1,curveSegments:40}); g.rotateX(-Math.PI/2); g.translate(0,-t/2,0); return g; }

// тип → {geo, mat, len}; ось крепежа: −Y уходит в материал, головка над 0
const FT = {};
function ftype(key){
  if(FT[key]) return FT[key];
  let m, out;
  if((m=key.match(/^bolt:M(\d+)x(\d+)$/))){ const d=+m[1]/1000, L=+m[2]/1000; const h=panHead(d);
    out={geo:mergeGeometries([h.g, threaded(d,L)]), dark:mergeGeometries(h.cross), kind:'bolt', len:L, d}; }
  else if((m=key.match(/^hexbolt:M(\d+)x(\d+)$/))){ const d=+m[1]/1000, L=+m[2]/1000; const s=d*1.6;
    out={geo:mergeGeometries([hexHead(s,d*0.65), threaded(d,L).toNonIndexed()]), kind:'bolt', len:L, d}; }
  else if((m=key.match(/^screw:([\d.]+)x(\d+)$/))){ const d=+m[1]/1000, L=+m[2]/1000; const h=panHead(d);
    out={geo:mergeGeometries([h.g, threaded(d,L,true)]), dark:mergeGeometries(h.cross), kind:'bolt', len:L, d}; }
  else if((m=key.match(/^nut:M(\d+)$/))){ const d=+m[1]/1000; const s={4:.007,5:.008,6:.010,10:.017}[m[1]]||d*1.7; out={geo:hexNut(s,d*0.8,d), kind:'nut', d}; }
  else if((m=key.match(/^hole:(\d+)$/))){ const r=+m[1]/20000; const g=new THREE.CylinderGeometry(r,r,0.0005,24); const rim=new THREE.TorusGeometry(r*1.12,r*0.14,6,24); rim.rotateX(Math.PI/2); out={geo:g, dark:rim, kind:'hole'}; }
  else if((m=key.match(/^washer:(\d+)x(\d+)$/))){ out={geo:washer(+m[1]/1000,+m[2]/1000*1.08,0.0016), kind:'washer'}; }
  FT[key]=out; return out;
}

/* ---------- иконки ---------- */
const S = p => `<svg viewBox="0 0 32 32">${p}</svg>`;
export const ICON = {
  knife: S('<path d="M4 22l14-14 6 6-4 4H10z"/><path d="M18 8l4-4 6 6-4 4"/>'),
  drill: S('<path d="M5 9h14l3 2v4l-3 2h-6l-1 9H8l1-9H5z"/><path d="M22 13h6"/><path d="M11 21h3"/>'),
  screwdriver: S('<path d="M4 28l3-1 9-9-2-2-9 9z"/><path d="M14 16l8-8"/><rect x="20" y="3" width="6" height="9" rx="2" transform="rotate(45 23 7.5)"/>'),
  wrench: S('<path d="M20 4a6 6 0 0 0-5 8L4 23l5 5 11-11a6 6 0 0 0 8-5l-4 1-3-3 1-4z"/>'),
  tape: S('<rect x="4" y="8" width="18" height="18" rx="4"/><circle cx="13" cy="17" r="4"/><path d="M22 22h7v4h-3"/>'),
  level: S('<rect x="2" y="12" width="28" height="9" rx="2"/><rect x="13" y="14" width="6" height="5" rx="2"/><path d="M6 12v9M26 12v9"/>'),
  gloves: S('<path d="M9 28V14l-3-6 2-1 3 5V5h2v8V3h2v10V4h2v10l3-4 2 1-4 8v9z"/>'),
  ladder: S('<path d="M9 4L5 29M23 4l4 25M8 10h17M7 17h19M6 24h21"/>'),
  shovel: S('<path d="M22 4l6 6M25 7L13 19"/><path d="M14 16l2 2-6 9-6-6z"/>'),
  people: S('<circle cx="11" cy="9" r="4"/><circle cx="22" cy="10" r="3.5"/><path d="M3 28c0-5 4-9 8-9s8 4 8 9M17 21c1-2 3-4 5-4 4 0 7 4 7 9"/>'),
  none: S('<path d="M8 16h16"/>')
};
const FIX_ICON = {
  bolt: '<svg viewBox="0 0 40 20"><path d="M3 4h7v12H3z"/><path d="M10 7h25l2 3-2 3H10z"/><path d="M15 7v6M19 7v6M23 7v6M27 7v6M31 7v6" stroke-width="1"/></svg>',
  nut: '<svg viewBox="0 0 40 20"><path d="M14 2h12l6 8-6 8H14l-6-8z"/><circle cx="20" cy="10" r="3.5"/></svg>',
  washer: '<svg viewBox="0 0 40 20"><circle cx="20" cy="10" r="8"/><circle cx="20" cy="10" r="3"/></svg>'
};

/* ---------- вьюер ---------- */
export function createViewer(cfg){
  const Q = new URLSearchParams(location.search);
  const FREEZE = Q.has('t') ? parseFloat(Q.get('t')) : null;
  // серийный номер из QR (?sn=...): передаём дальше в регистрацию товара
  const SN = (Q.get('sn')||'').replace(/[^A-Za-z0-9-]/g,'').slice(0,40);
  const REG = (/^(localhost|127\.)/.test(location.hostname)?'':'https://izi-3d.ru')+'/vhod/?'+new URLSearchParams({...(SN?{sn:SN}:{}),p:cfg.title});
  const steps = [{intro:true, title:'Что понадобится', desc:cfg.introText, tools:cfg.tools, parts:[], hw:[]}, ...cfg.steps];
  const N = steps.length;

  document.body.insertAdjacentHTML('beforeend', `
  <div id="stage"></div><div id="vrep" class="vrep" hidden></div>
  <header class="vtop"><a href="/3d-instrukcii/" style="letter-spacing:-.02em;font-size:20px;font-weight:800;text-transform:none">izi</a><div class="prod"><b>${cfg.title}</b> · ${cfg.subtitle}</div></header>
  <div class="note">${cfg.note}</div>
  <aside class="vside"><section class="card"><div class="num"><b id="vn"></b><span id="vof"></span></div><div><h2 id="vt"></h2><p id="vd"></p></div></section>
  <section class="tray"><div class="parts" id="vparts"></div><div class="fix" id="vfix"></div><div class="shop" id="vshop"></div></section></aside>
  <div class="rot"><svg viewBox="0 0 48 48"><rect x="15" y="6" width="18" height="30" rx="3"/><path d="M8 30a16 16 0 0 0 16 12M8 30l-2 5M8 30l5 1"/></svg><b>Поверните телефон</b><span>Инструкция открывается горизонтально, чтобы детали не закрывали модель</span></div>
  <div class="hint">Крутите модель пальцем или мышью</div>
  <nav class="bar">
    <button id="vprev" aria-label="Назад"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button id="vplay" class="play on" aria-label="Повтор"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"/></svg></button>
    <div class="scrub" id="vscrub">${steps.map(()=>'<i></i>').join('')}</div>
    <button id="vnext" class="next" aria-label="Далее"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  </nav>`);
  const $ = id => document.getElementById(id);
  const stage = $('stage'); if(!new URLSearchParams(location.search).has('embed') || innerWidth>=900) document.body.classList.add('side');

  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);
  const labelR = new CSS2DRenderer(); labelR.domElement.style.cssText='position:absolute;inset:0;pointer-events:none'; stage.appendChild(labelR.domElement);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd0d4d0, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  const SR = cfg.shadowRadius || 3;
  sun.position.set(SR*0.8, SR*2.2, SR*1.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, {left:-SR,right:SR,top:SR,bottom:-SR,near:0.1,far:SR*8});
  sun.target.position.copy(cfg.center||V()); scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SR*6,SR*6), new THREE.ShadowMaterial({opacity:.2}));
  ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; ground.position.copy(cfg.center||V()); ground.position.y=0; scene.add(ground);

  const camera = new THREE.PerspectiveCamera(35,1,0.005,100);
  const controls = new OrbitControls(camera, renderer.domElement);
  if(Q.has('embed')){ controls.enableZoom=false; document.body.classList.add('embed'); document.querySelector('.vtop a').target='_top'; }
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI*0.495; controls.minDistance = cfg.minDist||0.2; controls.maxDistance = cfg.maxDist||12;
  let userCam = false; controls.addEventListener('start', ()=>{ userCam = true; });

  // материалы
  const ACC = new THREE.Color(0xff6b1a);
  const MAT = {}, HI = {};
  for(const [k,p] of Object.entries(cfg.materials)){ MAT[k]=new THREE.MeshStandardMaterial(p); HI[k]=MAT[k]; }
  const FMAT = new THREE.MeshStandardMaterial({color:0xd4d8db, metalness:1, roughness:.28});
  const FDARK = new THREE.MeshStandardMaterial({color:0x222222, metalness:.5, roughness:.6});
  const FHOLE = new THREE.MeshBasicMaterial({color:0x0b0b0b}); const FRIM = new THREE.MeshStandardMaterial({color:0xb8bec3, metalness:.9, roughness:.3});
  const EDGE = new THREE.LineBasicMaterial({color:0xff6b1a, transparent:true, opacity:.9}); const FHI = FMAT.clone(); FHI.emissive=ACC.clone(); FHI.emissiveIntensity=0;

  const parts=[], fast=[], labels=[];
  const paths = {};
  const api = {
    V, THREE,
    part(geo, step, o={}){ // step: индекс в cfg.steps (0..)
      const s = step+1, mesh = new THREE.Mesh(geo, MAT[o.mat||'base']); mesh.castShadow=true; mesh.receiveShadow=true; mesh.visible=false; scene.add(mesh);
      geo.computeBoundingBox(); const c=V(); geo.boundingBox.getCenter(c);
      const p={mesh, step:s, center:c, mk:o.mk||null, mat:o.mat||'base', move:o.move||null, group:o.group||null, label:null};
      if(o.label && o.mk){ const d=document.createElement('div'); d.className='lbl'; d.textContent=o.mk; p.label=new CSS2DObject(d); p.label.visible=false; scene.add(p.label); }
      parts.push(p); return p;
    },
    // стык: винт снаружи (pos, dir — в материал), гайка через thru
    // стыки собираем и ставим после построения деталей: крепёж прилипает к реальной поверхности
    joint(step, pos, dir, spec, o={}){ JOINTS.push([step,pos.clone(),dir.clone().normalize(),spec,o]); }
  };
  function realJoint(step, pos, dir, spec, o={}){
      const s=step+1;
      const q=new THREE.Quaternion().setFromUnitVectors(V(0,-1,0), dir);
      const out={};
      if(spec.washerBolt){ fast.push({step:s,type:'washer:'+spec.washerBolt,pos:pos.clone().addScaledVector(dir,-0.0008),q,from:dir.clone().multiplyScalar(-0.05),order:0,group:o.group}); }
      if(spec.bolt){ const off=spec.washerBolt?0.0016:0; out.bolt=pos.clone().addScaledVector(dir,-off); fast.push({step:s,type:spec.bolt,pos:out.bolt,q,from:dir.clone().multiplyScalar(-(cfg.pull||0.07)),order:0,spin:true,group:o.group}); }
      const thru = spec.thru ?? 0.003;
      { const L=(cfg.pull||0.07); const k=s+'|'+(o.group||''); (paths[k] ||= {step:s,group:o.group,pts:[]}).pts.push(pos.clone().addScaledVector(dir,-L*0.9), pos.clone().addScaledVector(dir,thru+L*0.9)); }
      if(cfg.holes!==false){ const hd=ftype(spec.bolt||spec.nut).d||0.005; const hk='hole:'+Math.round(hd*1.15*10000);
        fast.push({step:s,type:hk,pos:pos.clone().addScaledVector(dir,-0.0004),q,from:V(),order:-9,group:o.group,hole:true});
        fast.push({step:s,type:hk,pos:pos.clone().addScaledVector(dir,thru+0.0004),q,from:V(),order:-9,group:o.group,hole:true}); }
      if(spec.washerNut){ fast.push({step:s,type:'washer:'+spec.washerNut,pos:pos.clone().addScaledVector(dir,thru+0.0008),q,from:dir.clone().multiplyScalar(0.05),order:1,group:o.group}); }
      if(spec.nut){ out.nut=pos.clone().addScaledVector(dir,thru+(spec.washerNut?0.0016:0)+ftype(spec.nut).d*0.4); fast.push({step:s,type:spec.nut,pos:out.nut,q,from:dir.clone().multiplyScalar(cfg.pull||0.07),order:1,spin:true,group:o.group}); }
      if(o.detail){
        const st=steps[s]; st.detail={tgt:pos.clone().addScaledVector(dir,thru/2), bdir:dir.clone(), thru, view:o.view||null, dist:o.dist||cfg.detailDist||0.35, group:o.group};
        const mk=(txt,at)=>{ const d=document.createElement('div'); d.className='lbl'; d.textContent=txt; const L=new CSS2DObject(d); L.position.copy(at); L.visible=false; scene.add(L); labels.push({L,step:s,group:o.group,base:at.clone()}); };
        if(spec.bolt) mk(spec.boltName||spec.bolt, pos.clone().addScaledVector(dir,-(o.lab||0.05)));
        if(spec.nut) mk(spec.nutName||spec.nut, pos.clone().addScaledVector(dir,thru+(o.lab||0.05)));
      }
      return out;
  }
  const JOINTS=[];
  cfg.build(api);
  // Прилипание: луч снаружи вдоль оси винта находит лицевую поверхность (под головку/шайбу) и обратную (под гайку).
  // Так винт, шайба и гайка всегда лежат на металле и не тонут в профиле, даже если в модели точка стыка задана неточно.
  (function snapJoints(){
    const rc=new THREE.Raycaster(), meshes=parts.map(p=>p.mesh), sides=new Map();
    meshes.forEach(m=>{ m.updateMatrixWorld(true); if(!sides.has(m.material)) sides.set(m.material,m.material.side); m.material.side=THREE.DoubleSide; });
    const R=0.08, EPS=0.0003;
    JOINTS.forEach(j=>{ const [step,pos,dir,spec,o]=j; const thru=spec.thru ?? 0.003;
      rc.set(pos.clone().addScaledVector(dir,-R), dir); rc.far=R+thru+0.06;
      const own=meshes.filter((m,i)=>parts[i].step<=step+1);
      const hits=rc.intersectObjects(own,false).map(h=>h.distance).sort((x,y)=>x-y);
      // головка: первая поверхность от 12 мм «внутри» до 40 мм впереди точки стыка
      const ent=hits.find(d=>d>=R-0.012 && d<=R+0.04);
      if(ent===undefined){ if(Q.has('dbg')) (window.__snap ||= []).push({step:step+1, miss:true, hits:hits.map(d=>+((d-R)*1000).toFixed(1))}); realJoint(step,pos,dir,spec,o); return; }
      // гайка: внешняя поверхность рядом с задуманным выходом винта; если её нет, выход как в модели
      const tgt=Math.max(R+thru, ent+0.0004);
      const ext=hits.filter(d=>d>ent+0.0004 && d>=tgt-0.01 && d<=tgt+0.01).pop();
      const p2=pos.clone().addScaledVector(dir,ent-R-EPS);
      const t2=(ext!==undefined ? ext : tgt)-ent+EPS*2;
      if(Q.has('dbg')) (window.__snap ||= []).push({step:step+1, move:+((ent-R)*1000).toFixed(1), thru0:thru*1000, thru:+(t2*1000).toFixed(1)});
      realJoint(step,p2,dir,{...spec,thru:t2},o);
    });
    sides.forEach((sd,m)=>m.side=sd);
  })();
  const PATHMAT = new THREE.LineDashedMaterial({color:0xff6b1a, dashSize:0.006, gapSize:0.004, depthTest:false, transparent:true, opacity:.95});
  const PATHS = Object.values(paths).map(pp=>{ const g=new THREE.BufferGeometry().setFromPoints(pp.pts); const l=new THREE.LineSegments(g,PATHMAT); l.computeLineDistances(); l.renderOrder=5; l.visible=false; l.frustumCulled=false; scene.add(l); return {l,step:pp.step,group:pp.group}; });

  // крепёж → InstancedMesh по шагу и типу
  const IM = [];
  const byKey = {};
  fast.forEach(f=>{ (byKey[f.step+'|'+f.type] ||= []).push(f); });
  for(const [k,list] of Object.entries(byKey)){
    const [s,type]=k.split('|'); const T=ftype(type);
    const isH=T.kind==='hole'; const im=new THREE.InstancedMesh(T.geo, isH?FHOLE:FMAT, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled=false; scene.add(im);
    const imd = T.dark ? new THREE.InstancedMesh(T.dark, isH?FRIM:FDARK, list.length) : null; if(imd){ imd.frustumCulled=false; scene.add(imd); }
    list.forEach((f,i)=>{ f.delay = (i%24)*0.035 + f.order*0.35; });
    IM.push({step:+s, type, list, im, imd, hole:isH});
  }
  const M4=new THREE.Matrix4(), SC=V(1,1,1), TMPQ=new THREE.Quaternion();
  function placeFast(g, f, i, k, off){
    const pos=f.pos.clone().addScaledVector(f.from,1-k).add(off);
    TMPQ.copy(f.q); if(f.spin && k<1){ TMPQ.multiply(new THREE.Quaternion().setFromAxisAngle(V(0,1,0),(1-k)*Math.PI*6)); }
    M4.compose(pos,TMPQ,SC); g.im.setMatrixAt(i,M4); if(g.imd) g.imd.setMatrixAt(i,M4);
  }

  // миниатюры
  const thumbs = {};
  (function makeThumbs(){
    const tr = new THREE.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true}); tr.setSize(160,132); tr.outputColorSpace=THREE.SRGBColorSpace; tr.toneMapping=THREE.ACESFilmicToneMapping;
    const ts = new THREE.Scene(); const tpm=new THREE.PMREMGenerator(tr); ts.environment=tpm.fromScene(new RoomEnvironment(tr),0.04).texture;
    const tl=new THREE.DirectionalLight(0xffffff,1.4); tl.position.set(2,3,2); ts.add(tl);
    const tc = new THREE.PerspectiveCamera(30,160/132,0.001,100);
    const shot = (geo, mat, extra) => { const m=new THREE.Mesh(geo,mat); ts.add(m); if(extra) ts.add(extra);
      geo.computeBoundingSphere(); const bs=geo.boundingSphere; const dir=V(1,0.75,1.25).normalize();
      tc.position.copy(bs.center).addScaledVector(dir, bs.radius*3.6); tc.lookAt(bs.center); tc.updateProjectionMatrix(); tr.render(ts,tc);
      const url=tr.domElement.toDataURL(); ts.remove(m); if(extra) ts.remove(extra); return url; };
    steps.forEach(st=>{
      (st.parts||[]).forEach(([mk])=>{ if(thumbs['p:'+mk]) return; const p=parts.find(x=>x.mk===mk); if(p) thumbs['p:'+mk]=shot(p.mesh.geometry, MAT[p.mat]); });
      (st.hw||[]).forEach(([type])=>{ if(thumbs['h:'+type]) return; const T=ftype(type); const g=T.geo.clone(); g.rotateZ(-Math.PI/2.6); let ex=null; if(T.dark){ const d=T.dark.clone(); d.rotateZ(-Math.PI/2.6); ex=new THREE.Mesh(d,FDARK);} thumbs['h:'+type]=shot(g,FMAT,ex); });
    });
    tr.dispose(); tr.forceContextLoss();
  })();

  // UI
  let cur=0, t0=performance.now(), playing=true;
  const camOver=V(), tgtOver=V(), camDet=V(), tgtDet=V();
  let camAnim=null;
  function setCamAnim(toP, toT, dur=1){ camAnim={fp:camera.position.clone(), ft:controls.target.clone(), tp:toP.clone(), tt:toT.clone(), s:performance.now(), d:dur*1000}; }
  function detailCam(st){
    const d=st.detail; tgtDet.copy(d.tgt); if(cfg.groupOffset) tgtDet.add(cfg.groupOffset(d.group,cur,1e9));
    let dir = d.view ? d.view.clone().normalize() : V().subVectors(camOver,tgtOver).normalize();
    if(cfg.detailFromBolt){ const b=d.bdir.clone().negate(); const side=V().crossVectors(b, Math.abs(b.y)>0.9?V(1,0,0):V(0,1,0)).normalize(); const up=Math.abs(b.y)>0.9?V(0,0,1):V(0,1,0);
      dir=b.multiplyScalar(1).addScaledVector(side,0.85).addScaledVector(up,0.5).normalize();
      tgtDet.addScaledVector(d.bdir,-d.thru/2); }
    camDet.copy(tgtDet).addScaledVector(dir, cfg.detailFromBolt ? Math.max(d.dist,cfg.detailDist||0.3) : d.dist);
  }
  // Анонимный счётчик шагов для кабинета производителя: без cookie, случайный номер сессии вкладки.
  const TRK = !Q.has('embed') && FREEZE===null && !/^(localhost|127\.)/.test(location.hostname);
  const TSID = Math.random().toString(36).slice(2,12)+Date.now().toString(36);
  const TSLUG = (location.pathname.split('/').filter(Boolean).pop()||'').toLowerCase();
  let tPrev=-1, tAt=0;
  function track(step, ms){ if(!TRK||!navigator.sendBeacon) return; try{ navigator.sendBeacon('https://izi-3d.ru/api/?a=track', JSON.stringify({slug:TSLUG,sid:TSID,step,total:N-1,ms})); }catch(e){} }
  function go(n){
    cur=(n+N)%N; const st=steps[cur];
    if(cur!==tPrev){ const now=performance.now(); if(tPrev>0 && cur===tPrev+1) track(tPrev, Math.round(now-tAt)); if(cur>0) track(cur, 0); tPrev=cur; tAt=now; }
    $('vn').textContent = st.intro ? '0' : cur; $('vof').textContent = 'из '+(N-1);
    $('vt').textContent = st.title; $('vrep').hidden=!st.rep; $('vrep').textContent=st.rep?('×'+st.rep):''; $('vd').textContent = st.desc||'';
    FOCUS=null; PIN=null; NOWK='';
    const P = (st.parts||[]).map(([mk,nm,q])=>`<div class="pc" data-k="p:${mk}">${thumbs['p:'+mk]?`<img src="${thumbs['p:'+mk]}" alt="">`:''}<span class="mk">${mk}</span>${q?`<span class="q">×${q}</span>`:''}<div class="nm">${nm}</div></div>`);
    const H = (st.hw||[]).map(([type,nm,q])=>`<div class="pc" data-k="h:${type}">${thumbs['h:'+type]?`<img src="${thumbs['h:'+type]}" alt="">`:''}<div class="nm" style="color:var(--ink);font-weight:600">${nm}</div>${q?`<div class="nm">${q}</div>`:''}</div>`);
    $('vparts').innerHTML = P.join('')+H.join('');
    [...$('vparts').children].forEach(el=>{ const k=el.dataset.k;
      el.onmouseenter=()=>{ if(!PIN) setFocus(k); }; el.onmouseleave=()=>{ if(!PIN) setFocus(null); };
      el.onclick=()=>{ PIN = PIN===k ? null : k; setFocus(PIN||null); if(PIN){ userCam=false; setCamAnim(camOver,tgtOver,0.8); } }; });
    const tools = (st.tools||[]).map(([ic,txt])=>`<div class="f">${ICON[ic]||''}<span>${txt}</span></div>`).join('');
    $('vfix').innerHTML = tools ? `<div class="row">${tools}</div>${st.toolNote?`<p>${st.toolNote}</p>`:''}` : '';
    $('vfix').style.display = tools ? '' : 'none';
    const sh = (st.shop||[]).map(([nm,nt])=>`<a class="si" href="#" onclick="return false"><b>${nm}</b><span>${nt}</span></a>`).join('');
    const wr = st.warranty && cfg.register ? `<div class="wr reg"><b>Зарегистрируйте товар</b><span>Если не хватит детали, закажете её в кабинете</span><a href="${REG}">Зарегистрировать</a></div>` : st.warranty ? `<form class="wr" onsubmit="this.innerHTML='<b>Гарантия активирована</b><span>Демо: данные никуда не отправляются</span>';return false"><b>Активируйте гарантию</b><span>${cfg.warrantyNote||'2 года вместо 1, напомним об уходе перед сезоном'}</span><div><input type="email" required placeholder="email"><button>OK</button></div><label><input type="checkbox" required> Согласен на обработку данных</label></form>` : '';
    const shb = sh ? `<div class="sh"><i>Пригодится</i>${sh}</div>` : '';
    $('vshop').innerHTML = cfg.register ? wr+shb : shb+wr;
    $('vshop').style.display = (sh||wr) ? '' : 'none';
    [...$('vscrub').children].forEach((el,i)=>{ el.className = i<cur?'done':(i===cur?'cur':''); });
    $('vprev').disabled = cur===0;
    camOver.set(...cfg.cams[cur]); tgtOver.set(...cfg.tgts[cur]);
    if(st.detail) detailCam(st);
    parts.forEach(p=>{ const on=!st.intro && p.step===cur; if(on && !p.edge){ p.edge=new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry,35), EDGE); p.mesh.add(p.edge); } });
    applyFocus();
    parts.forEach(p=>{ p.mesh.visible = st.intro || p.step<=cur; p.mesh.material = (!st.intro && p.step===cur) ? HI[p.mat] : MAT[p.mat]; if(p.label) p.label.visible=false; });
    controls.autoRotate = !!st.intro && FREEZE===null; controls.autoRotateSpeed = 0.8;
    userCam=false; t0=performance.now();
    if(FREEZE!==null){ const det = st.detail && FREEZE>=3.4; camera.position.copy(det?camDet:camOver); controls.target.copy(det?tgtDet:tgtOver); camAnim=null; }
    else setCamAnim(camOver,tgtOver,1);
    staticFasteners();
    history.replaceState(null,'',`?step=${cur}${FREEZE!==null?'&t='+FREEZE:''}${SN?'&sn='+SN:''}`);
  }
  let FOCUS=null, PIN=null, NOWK='';
  function setFocus(k){ FOCUS=k; [...$('vparts').children].forEach(el=>el.classList.toggle('sel', el.dataset.k===k)); applyFocus(); }
  function applyFocus(){ const st=steps[cur];
    parts.forEach(p=>{ if(!p.edge) return; p.edge.visible = !st.intro && p.step===cur && (!FOCUS || FOCUS==='p:'+p.mk); });
    IM.forEach(g=>{ if(g.step!==cur || g.hole) return; const on = FOCUS==='h:'+g.type; g.im.material = on?FHI:FMAT; });
    FHI.emissiveIntensity = FOCUS && FOCUS[0]==='h' ? .6 : 0; }
  function staticFasteners(){
    const st=steps[cur];
    IM.forEach(g=>{ const vis = st.intro || g.step<cur; g.im.visible = vis || g.step===cur; if(g.imd) g.imd.visible=g.im.visible; if(!g.hole) g.im.material = (!st.intro && g.step===cur)?FHI:FMAT;
      if(vis){ g.list.forEach((f,i)=>placeFast(g,f,i,1,groupOffset(f))); g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true; } });
  }
  const groupOffset = f => cfg.groupOffset ? cfg.groupOffset(f.group, steps[cur].intro?N:cur, 1e9) : V();
  $('vnext').onclick=()=>go(cur+1); $('vprev').onclick=()=>go(cur-1);
  $('vplay').onclick=()=>{ playing=!playing; $('vplay').classList.toggle('on',playing); if(playing){ t0=performance.now(); setCamAnim(camOver,tgtOver,0.8); userCam=false; } };
  [...$('vscrub').children].forEach((el,i)=>el.onclick=()=>go(i));
  addEventListener('keydown',e=>{ if(e.key==='ArrowRight') go(cur+1); if(e.key==='ArrowLeft') go(cur-1); });

  function resize(){ const w=stage.clientWidth||innerWidth,h=stage.clientHeight||innerHeight; renderer.setSize(w,h); labelR.setSize(w,h); camera.aspect=w/h; camera.fov = w<h ? (cfg.fovTall||50) : 35; camera.updateProjectionMatrix(); }
  addEventListener('resize',resize); resize();

  const ease=x=>x<=0?0:x>=1?1:1-Math.pow(1-x,3);
  const ease2=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  let phase='parts';
  function tick(now){
    const st=steps[cur];
    let t = FREEZE!==null ? FREEZE : (now-t0)/1000;
    const hasDet = !!st.detail && !st.intro;
    const L = st.intro ? 1e9 : (hasDet ? 8.6 : 5);
    if(playing && FREEZE===null && t>L){ t0=now; t=0; if(!userCam) setCamAnim(camOver,tgtOver,1); }
    if(FREEZE===null && hasDet && !userCam){
      if(t>=2.5 && phase!=='det'){ phase='det'; setCamAnim(camDet,tgtDet,1.1); }
      if(t<2.5) phase='parts';
    }
    if(camAnim && !userCam){ const k=ease2((now-camAnim.s)/camAnim.d); camera.position.lerpVectors(camAnim.fp,camAnim.tp,k); controls.target.lerpVectors(camAnim.ft,camAnim.tt,k); if(k>=1) camAnim=null; }
    // детали
    let i=0; const NOW=new Set();
    parts.forEach(p=>{
      if(!p.mesh.visible) return;
      let pos = cfg.groupOffset ? cfg.groupOffset(p.group, st.intro?N:cur, t) : V();
      if(!st.intro && p.step===cur){
        const k=ease((t-0.3-Math.min(i++*0.05,1.2))/0.9);
        const from = p.move ? p.move.clone() : V(Math.sign(p.center.x-(cfg.center?cfg.center.x:0))*(cfg.fly||0.5)*0.5, (cfg.fly||0.5), 0);
        pos.addScaledVector(from,1-k);
        if(k>0 && k<1 && p.mk) NOW.add('p:'+p.mk);
        if(p.label) { p.label.visible = k>=1; }
      }
      p.mesh.position.copy(pos); if(p.label) p.label.position.copy(p.center).add(pos);
    });
    // крепёж текущего шага
    IM.forEach(g=>{
      if(st.intro){ return; }
      if(g.step!==cur) return;
      const base = 2.9;
      g.list.forEach((f,i)=>{ const k=ease((t-base-f.delay)/0.7); if(k>0&&k<1) NOW.add('h:'+g.type); placeFast(g,f,i,k, cfg.groupOffset?cfg.groupOffset(f.group,cur,t):V()); });
      g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true;
    });
    if(cfg.groupOffset && !st.intro) IM.forEach(g=>{ if(g.step<cur && g.list.some(f=>f.group)){ g.list.forEach((f,i)=>placeFast(g,f,i,1,cfg.groupOffset(f.group,cur,t))); g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true; } });
    const nk=[...NOW].join(','); if(nk!==NOWK){ NOWK=nk; [...$('vparts').children].forEach(el=>el.classList.toggle('now', NOW.has(el.dataset.k))); }
    PATHS.forEach(P=>{ P.l.visible = !st.intro && P.step===cur && t>2.3 && t<7.5; if(P.l.visible && cfg.groupOffset) P.l.position.copy(cfg.groupOffset(P.group,cur,t)); });
    labels.forEach(l=>{ l.L.visible = !st.intro && l.step===cur && t>3.6; if(l.L.visible && cfg.groupOffset) l.L.position.copy(l.base).add(cfg.groupOffset(l.group,cur,t)); });
    const pulse = 0.08+0.07*Math.sin(now/260); Object.values(HI).forEach(m=>m.emissiveIntensity=pulse);
    controls.update(); renderer.render(scene,camera); labelR.render(scene,camera);
    requestAnimationFrame(tick);
  }
  camera.position.set(...cfg.cams[0]); controls.target.set(...cfg.tgts[0]);
  // нажатие на деталь в 3D выделяет её карточку в списке (и наоборот, нажатие на карточку подсвечивает деталь)
  parts.forEach(p=>{ p.mesh.userData.k = p.mk ? 'p:'+p.mk : null; });
  IM.forEach(g=>{ if(g.hole) return; g.im.userData.k='h:'+g.type; if(g.imd) g.imd.userData.k='h:'+g.type; });
  { const rc=new THREE.Raycaster(), ndc=new THREE.Vector2(); let down=null;
    renderer.domElement.addEventListener('pointerdown',e=>{ down=[e.clientX,e.clientY]; });
    renderer.domElement.addEventListener('pointerup',e=>{
      if(!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>6) return; down=null;
      const r=renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
      rc.setFromCamera(ndc,camera);
      const objs=[...parts.map(p=>p.mesh), ...IM.filter(g=>!g.hole).flatMap(g=>g.imd?[g.im,g.imd]:[g.im])].filter(o=>o.visible);
      const hit=rc.intersectObjects(objs,false).find(h=>h.object.userData.k);
      const k=hit?hit.object.userData.k:null;
      const card=k && [...$('vparts').children].find(el=>el.dataset.k===k);
      PIN = card && PIN!==k ? k : null; setFocus(PIN);
      if(card) card.scrollIntoView({block:'nearest',behavior:'smooth'});
    }); }
  go(parseInt(Q.get('step')||'0',10)); if(Q.get('focus')){ PIN=Q.get('focus'); setFocus(PIN); } requestAnimationFrame(tick);
}
