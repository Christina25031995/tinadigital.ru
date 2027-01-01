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
// развёртка по мировым координатам: рисунок шпона, камня и паркета в реальном масштабе. m: [ширина, высота] в метрах
export function worldUV(geo,{m,o=[0,0]}){ const p=geo.attributes.position, n=geo.attributes.normal, a=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){ const x=Math.abs(n.getX(i)), y=Math.abs(n.getY(i)), z=Math.abs(n.getZ(i)); const u=z>=x&&z>=y?p.getX(i):x>=y?p.getZ(i):p.getX(i), v=y>x&&y>z?p.getZ(i):p.getY(i); a[i*2]=(u-o[0])/m[0]; a[i*2+1]=(v-o[1])/m[1]; }
  geo.setAttribute('uv',new THREE.BufferAttribute(a,2)); }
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
// отогнутая лапка на конце раскоса: лежит на полке профиля с внутренней стороны. p — точка на профиле, n — наружная нормаль (в плоскости XY), z0..z1 — ширина лапки
export function flangeTab(p,n,z0,z1){ const g=box(-0.018,-0.0026,Math.min(z0,z1),0.018,-0.001,Math.max(z0,z1)), x=V(n.y,-n.x,0); g.applyMatrix4(new THREE.Matrix4().makeBasis(x,n,V(0,0,-1)).multiply(new THREE.Matrix4().makeScale(1,1,-1)).setPosition(p.x,p.y,0)); return g.toNonIndexed(); }
// шпилька с резьбой, торчит вверх из точки (x,y,z)
export function stud(x,y,z,r,len){ const g=threaded(r*2,len); g.rotateX(Math.PI); g.translate(x,y,z); return g; }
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
  let FREEZE = Q.has('t') ? parseFloat(Q.get('t')) : null;
  // серийный номер из QR (?sn=...): передаём дальше в регистрацию товара
  const SN = (Q.get('sn')||'').replace(/[^A-Za-z0-9-]/g,'').slice(0,40);
  const LOCAL = /^(localhost|127\.)/.test(location.hostname), HOST = LOCAL?'':'https://izi-3d.ru';
  // проверка производителем: свой счётчик и допродажи в этом режиме выключены
  const REV = /^(demo-)?\d+$/.test(Q.get('review')||'') ? Q.get('review') : '', HOOK = {}; if(REV) cfg.register=false;
  const TSLUG = (location.pathname.split('/').filter(Boolean).pop()||'').toLowerCase();
  const REG = HOST+'/vhod/?'+new URLSearchParams({...(SN?{sn:SN}:{}),p:cfg.title,i:TSLUG});
  const steps = [{intro:true, title:cfg.introTitle||'Что понадобится', desc:cfg.introText, tools:cfg.tools, parts:[], hw:[]}, ...cfg.steps];
  const N = steps.length;

  // «Закрыть инструкцию» возвращает туда, откуда пришли (каталог, кабинет), а по QR с коробки ведёт на главную
  const HOME='/3d-instrukcii/'; let OUT=HOME; try{ const u=new URL(document.referrer); if(u.origin===location.origin&&u.pathname!==location.pathname) OUT=u.pathname+u.search+u.hash; }catch(e){}
  document.body.insertAdjacentHTML('beforeend', `
  <div id="stage"></div><div id="vrep" class="vrep" hidden></div>
  <header class="vtop"><a href="/3d-instrukcii/" style="letter-spacing:-.02em;font-size:20px;font-weight:800;text-transform:none" aria-label="izi, на главную">izi</a><a class="out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Закрыть инструкцию</a><div class="prod"><b>${cfg.title}</b> · ${cfg.subtitle}</div></header>
  <div class="note">${cfg.note}</div>
  <aside class="vside"><section class="card"><div class="num"><b id="vn"></b><span id="vof"></span></div><div><h2 id="vt"></h2><p id="vd"></p></div></section>
  <section class="tray"><div class="parts" id="vparts"></div><div class="fix" id="vfix"></div><div class="shop" id="vshop"></div></section></aside>
  <div class="rot"><svg viewBox="0 0 48 48"><rect x="15" y="6" width="18" height="30" rx="3"/><path d="M8 30a16 16 0 0 0 16 12M8 30l-2 5M8 30l5 1"/></svg><b>Поверните телефон</b><span>Горизонтально модель крупнее</span><button type="button" id="vport">Смотреть вертикально</button><a class="out">Закрыть инструкцию</a></div>
  <div class="views" role="group" aria-label="Ракурс"><button type="button" data-v="top">Сверху</button><button type="button" data-v="bottom">Снизу</button><button type="button" data-v="pan" aria-pressed="false">Двигать</button><button type="button" data-v="home">Вернуть вид</button></div>
  <div class="rate" id="vrate" hidden></div>
  <div class="hint">Мышь крутит, колесо приближает, правая кнопка двигает. Двойной клик приближает место.</div>
  <nav class="bar">
    <button id="vprev" aria-label="Назад"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button id="vplay" class="play on" aria-label="Повтор"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"/></svg></button>
    <div class="scrub" id="vscrub">${steps.map(()=>'<i></i>').join('')}</div>
    <button id="vnext" class="next" aria-label="Далее"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  </nav>`);
  const $ = id => document.getElementById(id);
  document.querySelectorAll('.out').forEach(a=>{ a.href=OUT; });
  const stage = $('stage'); if(!new URLSearchParams(location.search).has('embed') || innerWidth>=900) document.body.classList.add('side');

  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement); renderer.domElement.addEventListener('webglcontextlost',()=>{ if(!document.hidden) dispatchEvent(new Event('izi-lost')); });
  // подписи крепежа: болт и шайба над осью, гайка под осью; у края экрана сдвигаются внутрь, при наложении расходятся по высоте
  const _tv=new THREE.Vector3();
  const tidyLabels=()=>{ const w=stage.clientWidth,h=stage.clientHeight, placed=[];
    labels.forEach(l=>{ if(!l.L.visible) return; const d=l.L.element, sp=d.firstChild; if(!l.w){ l.w=sp.offsetWidth; l.hh=sp.offsetHeight; } if(!l.w) return;
      _tv.copy(l.L.position).project(camera); const x=(_tv.x*.5+.5)*w, y=(-_tv.y*.5+.5)*h, b0=l.kind==='washer'?48:22;
      let up=l.kind!=='nut'; if(up && y-b0-l.hh<54) up=false; else if(!up && y+b0+l.hh>h-54) up=true;
      const dx=Math.max(6+l.w/2-x,0)+Math.min(w-6-l.w/2-x,0); let ex=0, r, n=0;
      const rect=()=>{ const cx=x+dx, top=up? y-b0-ex-l.hh : y+b0+ex; return [cx-l.w/2,top,cx+l.w/2,top+l.hh]; };
      for(r=rect(); n++<6 && placed.some(q=>r[0]<q[2]+4&&r[2]>q[0]-4&&r[1]<q[3]+3&&r[3]>q[1]-3); r=rect()) ex+=l.hh+5;
      placed.push(r); const key=(up?'u':'d')+Math.round(dx)+'|'+ex+'|'+b0;
      if(l.key!==key){ l.key=key; d.classList.toggle('hwdn',!up); d.style.setProperty('--dx',Math.round(dx)+'px'); d.style.setProperty('--ex',ex+'px'); d.style.setProperty('--b',b0+'px'); } }); };
  const labelR = new CSS2DRenderer(); labelR.domElement.style.cssText='position:absolute;inset:0;pointer-events:none'; stage.appendChild(labelR.domElement);

  // свет сцены: cfg.look меняет настроение, без него всё как раньше
  const LK = {hemi:.5, sun:1.6, sunColor:0xffffff, from:[.8,2.2,1.2], env:1, ...(cfg.look||{})}; if(cfg.look){ document.body.classList.add('lux'); renderer.shadowMap.type=THREE.PCFShadowMap; if(LK.exposure) renderer.toneMappingExposure=LK.exposure; }
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd0d4d0, LK.hemi));
  const sun = new THREE.DirectionalLight(LK.sunColor, LK.sun);
  const SR = cfg.shadowRadius || 3;
  sun.position.set(SR*LK.from[0], SR*LK.from[1], SR*LK.from[2]); sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01; if(cfg.look) sun.shadow.radius = LK.soft||4;
  Object.assign(sun.shadow.camera, {left:-SR,right:SR,top:SR,bottom:-SR,near:0.1,far:SR*8});
  sun.target.position.copy(cfg.center||V()); scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SR*6,SR*6), new THREE.ShadowMaterial({opacity:.2}));
  ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; ground.position.copy(cfg.center||V()); ground.position.y=0; if(LK.ground!==false&&!cfg.floor) scene.add(ground);
  // пол сцены: виден только сверху, к краям растворяется, рисуется первым и ничего не закрывает
  (cfg.floor||[]).forEach((f,i)=>{ const g=new THREE.PlaneGeometry(f.r*2,f.r*2); g.rotateX(-Math.PI/2); g.translate(f.c?.[0]||0,0,f.c?.[1]||0); g.setAttribute('uv1',g.attributes.uv.clone()); worldUV(g,f.map.userData);
    const c=document.createElement('canvas'); c.width=c.height=512; const x=c.getContext('2d'), q=x.createRadialGradient(256,256,0,256,256,256), e=f.edge??.35; q.addColorStop(0,'#fff'); q.addColorStop(e,'#fff'); if(e<.9){ q.addColorStop(e+(1-e)*.5,'#777'); } q.addColorStop(.995,'#000'); x.fillStyle='#000'; x.fillRect(0,0,512,512); x.fillStyle=q; x.beginPath(); x.arc(256,256,256,0,7); x.fill();
    const a=new THREE.CanvasTexture(c); a.channel=1;
    const m=new THREE.MeshStandardMaterial({map:f.map,alphaMap:a,roughness:f.roughness??.7,envMapIntensity:f.env??LK.env,depthWrite:false}); m.blending=THREE.CustomBlending; m.blendSrc=THREE.SrcAlphaFactor; m.blendDst=THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha=THREE.OneFactor; m.blendDstAlpha=THREE.OneMinusSrcAlphaFactor;
    const o=new THREE.Mesh(g,m); o.receiveShadow=true; o.renderOrder=-20+i; scene.add(o); });

  const camera = new THREE.PerspectiveCamera(35,1,0.005,100);
  const controls = new OrbitControls(camera, renderer.domElement);
  if(Q.has('embed')){ controls.enableZoom=false; document.body.classList.add('embed'); document.querySelector('.vtop a').target='_top'; }
  controls.enableDamping = true; controls.minPolarAngle = 0.02; controls.maxPolarAngle = Math.PI-0.02; controls.zoomSpeed = 1; controls.minDistance = 0.05; controls.maxDistance = cfg.maxDist||12;
  // приближение идёт туда, куда навели; сдвиг вдоль экрана из любого ракурса, в том числе сверху и снизу
  controls.zoomToCursor = true; controls.screenSpacePanning = true; controls.panSpeed = 1.1;
  let userCam = false; controls.addEventListener('start', ()=>{ userCam = true; camAnim = null; controls.autoRotate = false; });

  // материалы
  const ACC = new THREE.Color(0xff6b1a);
  const MAT = {}, SEL = {}, NOW = {}, GH = {}; let GHOST=new Set();   // GH: полупрозрачный материал для деталей, которые закрывают выбранную   // NOW: детали текущего шага, если в настройках hlStep
  for(const [k,p] of Object.entries(cfg.materials)){ MAT[k]=new THREE.MeshStandardMaterial(p); SEL[k]=new THREE.MeshStandardMaterial(p); SEL[k].emissive=ACC.clone(); SEL[k].emissiveIntensity=.22; GH[k]=new THREE.MeshStandardMaterial(p); GH[k].transparent=true; GH[k].opacity=.3; GH[k].depthWrite=false; NOW[k]=new THREE.MeshStandardMaterial(p); NOW[k].emissive=ACC.clone(); NOW[k].emissiveIntensity=cfg.hlStep===true?.11:(cfg.hlStep||0); NOW[k].color.lerp(ACC,.09); if(LK.env!==1){ MAT[k].envMapIntensity=SEL[k].envMapIntensity=NOW[k].envMapIntensity=p.envMapIntensity??LK.env; } }
  const FMAT = new THREE.MeshStandardMaterial({color:0xd4d8db, metalness:1, roughness:.28});
  const FDARK = new THREE.MeshStandardMaterial({color:0x222222, metalness:.5, roughness:.6});
  const FHOLE = new THREE.MeshBasicMaterial({color:0x0b0b0b}); const FRIM = new THREE.MeshStandardMaterial({color:0xb8bec3, metalness:.9, roughness:.3});
  const EDGE = new THREE.LineBasicMaterial({color:0xff6b1a, transparent:true, opacity:.9}); const FHI = FMAT.clone(); FHI.emissive=ACC.clone(); FHI.emissiveIntensity=.75;

  const parts=[], fast=[], labels=[];
  const paths = {};
  const api = {
    V, THREE,
    part(geo, step, o={}){ // step: индекс в cfg.steps (0..)
      const s = step+1, mt=MAT[o.mat||'base']; if(mt.map&&mt.map.userData.m) worldUV(geo,mt.map.userData); const mesh = new THREE.Mesh(geo, mt); mesh.castShadow=true; mesh.receiveShadow=true; mesh.visible=false; scene.add(mesh);
      geo.computeBoundingBox(); const c=V(); geo.boundingBox.getCenter(c);
      const p={mesh, step:s, center:c, mk:o.mk||null, mat:o.mat||'base', move:o.move||null, group:o.group||null, label:null, screw:o.screw||null, delay:o.delay||0, view:o.view||null, far:o.far||0, solid:!!o.solid, late:!!o.late, main:!!o.label, only:!!o.only, show:o.show||null, off:o.off||null, base:false};
      if(o.label && (o.tag||o.mk)){ const d=document.createElement(o.url?'a':'div'); d.className='lbl'; d.textContent=o.tag||o.mk; if(o.url){ d.className='lbl buy'; d.href=o.url; if(/^https?:/.test(o.url)){ d.target='_blank'; d.rel='noopener'; } d.addEventListener('click',()=>beacon('click',{step:s,item:o.tag||o.mk})); d.addEventListener('pointerdown',e=>e.stopPropagation()); } p.label=new CSS2DObject(d); p.label.visible=false; scene.add(p.label); }
      parts.push(p); return p;
    },
    // стык: винт снаружи (pos, dir — в материал), гайка через thru
    // стыки собираем и ставим после построения деталей: крепёж прилипает к реальной поверхности
    // крупный план без крепежа: точка в мировых координатах
    detail(n,d){ steps[n].detail=d; },
    joint(step, pos, dir, spec, o={}){ JOINTS.push([step,pos.clone(),dir.clone().normalize(),spec,o]); }
  };
  function realJoint(step, pos, dir, spec, o={}){
      const s=step+1;
      const q=new THREE.Quaternion().setFromUnitVectors(V(0,-1,0), dir);
      const out={}, FL=spec.fly||{}, WT=spec.wait||{}, LA=!!(spec.labAll&&o.detail);
      if(spec.washerBolt){ fast.push({step:s,type:'washer:'+spec.washerBolt,pos:pos.clone().addScaledVector(dir,-0.0008),lab:!!o.detail,q,from:dir.clone().multiplyScalar(-(FL.washerBolt??0.05)),order:0,extra:WT.washerBolt||0,group:o.group}); }
      if(spec.bolt){ const off=spec.washerBolt?0.0016:0; out.bolt=pos.clone().addScaledVector(dir,-off); fast.push({step:s,type:spec.bolt,pos:out.bolt,lab:!!o.detail,q,from:dir.clone().multiplyScalar(-(FL.bolt??(cfg.pull||0.07))),order:0,extra:WT.bolt||0,dur:spec.boltDur,spin:!spec.push,group:o.group}); }
      const thru = spec.thru ?? 0.003;
      { const L=(cfg.pull||0.07); const k=s+'|'+(o.group||''); (paths[k] ||= {step:s,group:o.group,pts:[]}).pts.push(pos.clone().addScaledVector(dir,-L*0.9), pos.clone().addScaledVector(dir,thru+L*0.9)); }
      if(cfg.holes!==false){ const hd=ftype(spec.bolt||spec.nut).d||0.005; const hk='hole:'+Math.round(hd*1.15*10000);
        // holeAt: где рисовать метки отверстий (смещения вдоль оси). Нужно, когда первая деталь на оси подвижная: метка не должна висеть в воздухе
        (spec.holeAt||[-0.0004,thru+0.0004]).forEach(hz=>fast.push({step:s,type:hk,pos:pos.clone().addScaledVector(dir,hz),q,from:V(),order:-9,group:o.group,hole:true})); }
      if(spec.washerMid){ fast.push({step:s,type:'washer:'+spec.washerMid[0],pos:pos.clone().addScaledVector(dir,spec.washerMid[1]),lab2:LA,q,from:dir.clone().multiplyScalar(-(FL.washerMid??0.03)),order:0,extra:WT.washerMid||0,group:o.group}); }
      if(spec.nutMid){ fast.push({step:s,type:spec.nut,pos:pos.clone().addScaledVector(dir,spec.nutMid[0]),lab2:LA,q,from:(spec.nutMid[1]||dir).clone().multiplyScalar(FL.nutMid??(cfg.pull||0.07)),order:1,extra:WT.nutMid||0,spin:true,group:o.group}); }
      if(spec.washerNut){ fast.push({step:s,type:'washer:'+spec.washerNut,pos:pos.clone().addScaledVector(dir,thru+0.0008),q,from:dir.clone().multiplyScalar(0.05),order:1,group:o.group}); }
      if(spec.nut){ out.nut=pos.clone().addScaledVector(dir,thru+(spec.washerNut?0.0016:0)+ftype(spec.nut).d*0.4); fast.push({step:s,type:spec.nut,pos:out.nut,lab:!!o.detail,q,from:dir.clone().multiplyScalar(FL.nut??(cfg.pull||0.07)),order:1,extra:WT.nut||0,spin:true,group:o.group}); }
      if(o.detail){
        const st=steps[s]; st.detail={tgt:o.tgt||pos.clone().addScaledVector(dir,thru/2), bdir:dir.clone(), thru, view:o.view||null, dist:o.dist||cfg.detailDist||0.35, group:o.group, at:o.at, out:o.out};
      }
      return out;
  }
  const hwName = (s,type) => ((steps[s].hw||[]).find(h=>h[0]===type)||[])[1] || null;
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
      // гайка не может стоять дальше, чем достаёт болт: берём последнюю поверхность в пределах его длины
      const bl=spec.bolt&&spec.nut ? ftype(spec.bolt).len : 0, reach=bl ? ent+bl-ftype(spec.nut).d*0.8-(spec.washerNut?0.0016:0) : 1e9;
      const tgt=Math.min(Math.max(R+thru, ent+0.0004), reach);
      const ext=hits.filter(d=>d>ent+0.0004 && d>=tgt-0.01 && d<=Math.min(tgt+0.01,reach+0.0005)).pop();
      const p2=pos.clone().addScaledVector(dir,ent-R-EPS);
      const t2=(ext!==undefined ? ext : tgt)-ent+EPS*2;
      if(Q.has('dbg')) (window.__snap ||= []).push({step:step+1, move:+((ent-R)*1000).toFixed(1), thru0:thru*1000, thru:+(t2*1000).toFixed(1)});
      realJoint(step,p2,dir,{...spec,thru:t2},o);
    });
    sides.forEach((sd,m)=>m.side=sd);
  })();
  const PATHMAT = new THREE.LineDashedMaterial({color:0x5b6166, dashSize:0.006, gapSize:0.004, depthTest:false, transparent:true, opacity:.8});
  const PATHS = Object.values(paths).map(pp=>{ const g=new THREE.BufferGeometry().setFromPoints(pp.pts); const l=new THREE.LineSegments(g,PATHMAT); l.computeLineDistances(); l.renderOrder=5; l.visible=false; l.frustumCulled=false; scene.add(l); return {l,step:pp.step,group:pp.group}; });

  // крепёж → InstancedMesh по шагу и типу
  const IM = [];
  const byKey = {};
  fast.forEach(f=>{ (byKey[f.step+'|'+f.type] ||= []).push(f); });
  for(const [k,list] of Object.entries(byKey)){
    const [s,type]=k.split('|'); const T=ftype(type);
    const isH=T.kind==='hole'; const im=new THREE.InstancedMesh(T.geo, isH?FHOLE:FMAT, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled=false; scene.add(im);
    const imd = T.dark ? new THREE.InstancedMesh(T.dark, isH?FRIM:FDARK, list.length) : null; if(imd){ imd.frustumCulled=false; scene.add(imd); }
    list.forEach((f,i)=>{ f.delay = (i%24)*0.035 + f.order*0.35 + (f.extra||0); });
    IM.push({step:+s, type, list, im, imd, hole:isH});
    // подпись одна на вид крепежа, текст из карточки: перепутать нельзя
    if(!isH) [list.find(x=>x.lab)||list[0], ...list.filter(x=>x.lab2)].forEach(f=>{ const d=document.createElement('div'); d.className='hwa'; const sp=document.createElement('span'); sp.className='lbl'; sp.textContent=hwName(+s,type)||type; d.appendChild(sp); const L=new CSS2DObject(d); L.visible=false; scene.add(L); labels.push({L,step:+s,group:f.group,base:f.pos.clone().addScaledVector(V(0,1,0).applyQuaternion(f.q),(T.kind==='nut'?-1:1)*(0.02+(cfg.pull||0.07)*.3)).add(T.kind==='washer'?V(0,0.032,0):V()),type,f,kind:T.kind}); });
  }
  { const c={}; parts.forEach(p=>{ c[p.step]=(c[p.step]??-1)+1; p.i0=Math.min(c[p.step]*0.05,1.2); }); }
  // границы модели: дальше них точку вращения не утащить
  const BB=new THREE.Box3(); parts.forEach(p=>BB.union(p.mesh.geometry.boundingBox)); { const d=BB.getSize(V()).length(); BB.expandByScalar(d*.35); controls.maxDistance=Math.max(cfg.maxDist||0,d*2.6); }
  const M4=new THREE.Matrix4(), SC=V(1,1,1), TMPQ=new THREE.Quaternion();
  function placeFast(g, f, i, k, gm){
    const pos=f.pos.clone().addScaledVector(f.from,1-k);
    TMPQ.copy(f.q); if(f.spin && k<1){ TMPQ.multiply(new THREE.Quaternion().setFromAxisAngle(V(0,1,0),(1-k)*Math.PI*6)); }
    M4.compose(pos,TMPQ,SC); if(gm) M4.premultiply(gm); g.im.setMatrixAt(i,M4); if(g.imd) g.imd.setMatrixAt(i,M4);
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
  const sph = (p,c) => new THREE.Spherical().setFromVector3(V().subVectors(p,c));
  function setCamAnim(toP, toT, dur=1){ const a=sph(camera.position,controls.target), b=sph(toP,toT); let dt=b.theta-a.theta; dt-=Math.round(dt/(Math.PI*2))*Math.PI*2;
    camAnim={a,b,dt,ft:controls.target.clone(),tt:toT.clone(),s:performance.now(),d:dur*1000}; }
  function stepCam(now){ if(!camAnim) return; const k=ease2((now-camAnim.s)/camAnim.d), {a,b,dt}=camAnim;
    controls.target.lerpVectors(camAnim.ft,camAnim.tt,k);
    camera.position.setFromSpherical(new THREE.Spherical(a.radius+(b.radius-a.radius)*k, Math.min(Math.PI-.02,Math.max(.02,a.phi+(b.phi-a.phi)*k)), a.theta+dt*k)).add(controls.target);
    if(k>=1) camAnim=null; }
  const seen=new THREE.Raycaster();
  function blocked(from,dir,dist){ seen.set(from,dir); seen.far=dist; return seen.intersectObjects(parts.filter(p=>p.mesh.visible).map(p=>p.mesh),false).length>0; }
  // камера смотрит со стороны головки: если винт заходит снизу, то и ракурс снизу
  function headView(at,head,dist){ const flat=Math.abs(head.y)>0.9, side=V().crossVectors(head,flat?V(1,0,0):V(0,1,0)).normalize(), up=flat?V(0,0,1):V(0,1,0), o=V().subVectors(camOver,tgtOver);
    const s0=Math.sign(o.dot(side))||1, u0=Math.sign(o.dot(up))||1, from=at.clone().addScaledVector(head,0.007), C=[];
    [[.85,.5],[.4,.3],[.12,.08]].forEach(([a,b])=>[[s0,u0],[-s0,u0],[s0,-u0],[-s0,-u0]].forEach(([x,y])=>C.push(head.clone().addScaledVector(side,a*x).addScaledVector(up,b*y).normalize())));
    return C.find(d=>!blocked(from,d,dist)) || C[0]; }
  // на вертикальном экране угол обзора шире: подъезжаем ближе, чтобы крепёж был того же размера
  const near=d=>Math.max(cfg.minDist||.1, d*Math.min(1,Math.tan(17.5*Math.PI/180)/Math.tan(camera.fov*Math.PI/360)));
  function detailCam(st){
    const d=st.detail; tgtDet.copy(d.tgt); let bd=d.bdir.clone(); const g=groupMat(d.group,cur,1e9); if(g){ tgtDet.applyMatrix4(g); bd.transformDirection(g); }
    const dist=near(Math.max(d.dist,cfg.detailFromBolt?(cfg.detailDist||0.3):0));
    parts.forEach(p=>p.mesh.updateMatrixWorld(true));
    const dir = d.view ? d.view.clone().normalize() : headView(tgtDet.clone().addScaledVector(bd,-d.thru/2),bd.clone().negate(),dist);
    if(!d.view) tgtDet.addScaledVector(bd,-d.thru/2);
    camDet.copy(tgtDet).addScaledVector(dir,dist);
  }
  function fitDist(r){ const f=camera.fov*Math.PI/360, h=Math.atan(Math.tan(f)*camera.aspect); return Math.max(cfg.minDist||0.2, r/Math.sin(Math.min(f,h))*1.12); }
  // выбор детали или крепежа: всегда одинаково подсвечиваем и показываем крупно
  function focusCam(k){
    if(k[0]==='h'){ const g=IM.find(x=>x.step===cur&&x.type===k.slice(2)); if(!g) return; const v=V().subVectors(camOver,tgtOver).normalize(), dist=near((cfg.detailDist||0.3)*.8);
      const L=g.list.map(f=>{ const gm=groupMat(f.group,cur,1e9), at=f.pos.clone(), head=f.from&&f.from.lengthSq()>1e-8 ? f.from.clone().normalize() : V(0,1,0).applyQuaternion(f.q); if(gm){ at.applyMatrix4(gm); head.transformDirection(gm); } return {at,head,s:head.dot(v)}; }).sort((a,b)=>b.s-a.s);
      const best=L[0], d=headView(best.at,best.head,dist), cp=best.at.clone().addScaledVector(d,dist);
      // крепёж закрыт с любой стороны: то, что его заслоняет, делаем полупрозрачным
      if(cfg.ghostHidden!==false){ scene.updateMatrixWorld(true); seen.set(cp,d.clone().negate()); seen.far=Math.max(0,dist-0.004); const hit=new Set(seen.intersectObjects(parts.filter(p=>p.mesh.visible).map(p=>p.mesh),false).map(x=>parts.find(p=>p.mesh===x.object))); hit.forEach(p=>{ if(!p||p.only) hit.delete(p); }); if(hit.size){ GHOST=hit; applyFocus(); } }
      return setCamAnim(cp,best.at,.8); }
    const ps=parts.filter(p=>p.mk===k.slice(2)&&p.mesh.visible), now=ps.filter(p=>p.step===cur), use=now.length?now:ps; if(!use.length) return;
    const bx=p=>{ p.mesh.updateMatrixWorld(true); return new THREE.Box3().copy(p.mesh.geometry.boundingBox).applyMatrix4(p.mesh.matrixWorld); }, one=use.find(p=>p.main)||use[0];
    let b=new THREE.Box3(); use.forEach(p=>b.union(bx(p))); const r1=bx(one).getSize(V()).length()/2; let r=b.getSize(V()).length()/2; if(r>r1*3){ b=bx(one); r=r1*1.6; }
    // ракурс выбираем так, чтобы деталь не была закрыта другими: сначала как на общем виде, потом обходим вокруг, сверху и снизу
    const c=b.getCenter(V()), dist=fitDist(r)*(one.far||1), base=(one.view?one.view.clone():V().subVectors(camOver,tgtOver)).normalize();
    const own=new Set(use.map(p=>p.mesh)), others=parts.filter(p=>p.mesh.visible&&!own.has(p.mesh)).map(p=>p.mesh), pts=[];
    use.forEach(p=>{ const pa=p.mesh.geometry.attributes.position, n=Math.max(1,Math.floor(pa.count/(40/use.length))); for(let i=0;i<pa.count;i+=n) pts.push(V().fromBufferAttribute(pa,i).applyMatrix4(p.mesh.matrixWorld)); });
    const byMesh=new Map(parts.map(p=>[p.mesh,p]));
    scene.updateMatrixWorld(true);   // детали только что переставлены: без этого лучи считают по старым местам
    const score=(d,hit)=>{ const cp=c.clone().addScaledVector(d,dist); if(cp.y<0.05) return -1; let ok=0; pts.forEach(q=>{ const v=V().subVectors(q,cp), L=v.length(); seen.set(cp,v.normalize()); seen.far=Math.max(0,L-0.006); const h=seen.intersectObjects(others,false); if(!h.length) ok++; else if(hit) h.forEach(x=>hit.add(byMesh.get(x.object))); }); return ok/pts.length; };
    const hz=Math.hypot(base.x,base.z)||1e-6, yaw0=Math.atan2(base.x,base.z), C=[base];
    [base.y/hz, 0.9, 0.2, 2.5, -0.5].forEach(e=>[0,.7,-.7,1.4,-1.4,2.3,-2.3,Math.PI].forEach(a=>{ if(e===base.y/hz&&a===0) return; C.push(V(Math.sin(yaw0+a),e,Math.cos(yaw0+a)).normalize()); }));
    let dir=base, best=-2; for(const d of C){ const s=score(d); if(s>=0.8){ dir=d; best=s; break; } if(s>best+0.05){ best=s; dir=d; } }
    // всё равно закрыта (деталь под дном, внутри корпуса): делаем полупрозрачным то, что её заслоняет
    if(best<0.8 && cfg.ghostHidden!==false && !one.solid){ const hit=new Set(); score(dir,hit); hit.forEach(p=>{ if(!p||p.only) hit.delete(p); });   // инструмент и стрелки шага остаются плотными
      GHOST=hit; applyFocus(); }
    if(Q.has('dbg')) window.__focus={k,score:+best.toFixed(2),n:pts.length,ghost:GHOST.size};
    setCamAnim(c.clone().addScaledVector(dir,dist),c,.8);
  }
  // Анонимный счётчик шагов для кабинета производителя: без cookie, случайный номер сессии вкладки.
  const TRK = !REV && !Q.has('embed') && FREEZE===null && (!LOCAL || location.port==='8766');
  const TSID = Math.random().toString(36).slice(2,12)+Date.now().toString(36);
  // открыли по QR с коробки: сохраняем в кабинет покупателя (сразу или после входа)
  const QRP = parseInt(Q.get('qr'),10)||0;
  if((QRP||SN)&&!REV&&FREEZE===null&&!Q.has('embed')&&(LOCAL||/(^|\.)izi-3d\.ru$/.test(location.hostname))) fetch('/api/?a=scan',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Izi':'1'},body:JSON.stringify({pid:QRP,slug:TSLUG,serial:SN})}).then(r=>r.json()).then(r=>{
    if(!r.ok||(!QRP&&r.state==='saved'&&!r.new)) return;
    const [h,u,l]=r.state==='saved'?[r.new?'Инструкция сохранена в\u00a0кабинете':'Инструкция уже в\u00a0вашем кабинете','/lk/','Открыть']:r.state==='other'?['Вы вошли не\u00a0как покупатель. Инструкции сохраняются в\u00a0кабинете покупателя','','']:['Войдите, и\u00a0инструкция сохранится в\u00a0кабинете','/vhod/','Войти'];
    const el=document.createElement('div'); el.className='kept'; el.setAttribute('role','status'); el.innerHTML=`<span>${h}</span>${u?`<a href="${u}">${l}</a>`:''}<button type="button" aria-label="Закрыть">×</button>`; document.body.append(el); el.querySelector('button').onclick=()=>el.remove(); setTimeout(()=>el.remove(),12000);
  }).catch(()=>{});
  // инструкцию сняли из-за ошибки: проверяем при открытии, при возврате на вкладку и раз в 5 минут, пока человек собирает
  if(FREEZE===null && Q.get('hold')!=='off'){ let hT=0; const stop=()=>{ if(document.hidden||Date.now()-hT<30000) return; hT=Date.now(); fetch(HOST+'/q/stop.php?has=1&i='+TSLUG).then(r=>r.json()).then(j=>{ if(j.hold) location.replace(HOST+'/q/stop.php?i='+TSLUG); }).catch(()=>{}); };
    stop(); setInterval(stop,300000); document.addEventListener('visibilitychange',stop); }
  const beacon = (a,d) => { if(!TRK||!navigator.sendBeacon) return; try{ navigator.sendBeacon(HOST+'/api/?a='+a, JSON.stringify({slug:TSLUG,sid:TSID,...d})); }catch(e){} };
  // маршрут: человек выбирает, что не так, и видит только свои шаги. s — номера шагов
  const RT = REV ? [] : cfg.routes||[]; let ROUTE=null, WHY=-1;
  const seq=()=>ROUTE||steps.map((_,i)=>i);
  const setRoute=i=>{ WHY=RT[i]?i:-1; ROUTE=RT[i]?[0,...RT[i].s]:null; };
  if(RT.length && Q.has('why')) setRoute(+Q.get('why'));
  let tPrev=-1, tAt=0;
  function track(step, ms){ beacon('track',{step,total:N-1,ms}); }
  // оценка шага: появляется после шага, сборке не мешает, сама уходит
  const RATED=new Set(); let rateT=0;
  function askRate(s,last){
    const el=$('vrate'); clearTimeout(rateT); if(REV||Q.has('embed')||FREEZE!==null||s<1||(cfg.steps[cur-1]&&cfg.steps[cur-1].check&&!last)||RATED.has(s)&&!last){ el.hidden=true; return; }
    const hide=()=>{ el.hidden=true; }, reg = last&&cfg.register ? `<a class="rb" href="${REG}">Зарегистрировать товар</a>` : '';
    el.innerHTML=`<button type="button" class="x" aria-label="Закрыть">×</button><b>${last?(cfg.doneText||'Готово, всё собрано! '):''}Шаг ${seq().indexOf(s)} был понятен?</b><div class="st5">${[1,2,3,4,5].map(i=>`<button type="button" data-n="${i}" aria-label="Оценка ${i} из 5">★</button>`).join('')}</div>${reg}`;
    el.hidden=false; el.querySelector('.x').onclick=hide; if(!last) rateT=setTimeout(hide,12000);
    el.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>{ const n=+b.dataset.n; RATED.add(s); beacon('rate',{step:s,score:n}); clearTimeout(rateT);
      el.querySelectorAll('[data-n]').forEach(x=>x.classList.toggle('on',+x.dataset.n<=n));
      if(n>3){ el.querySelector('b').textContent='Спасибо!'; if(!last) rateT=setTimeout(hide,1400); return; }
      el.querySelector('.st5').insertAdjacentHTML('afterend','<form><input name="c" maxlength="300" placeholder="Что было непонятно?"><button>Отправить</button></form>'); el.querySelector('b').textContent='Поможете нам исправить?';
      el.querySelector('form').onsubmit=e=>{ e.preventDefault(); beacon('rate',{step:s,score:n,comment:e.target.c.value}); el.querySelector('form').remove(); el.querySelector('b').textContent='Спасибо, исправим!'; if(!last) rateT=setTimeout(hide,1400); }; });
  }
  // паспорт и гарантия: ссылка на первом экране, если у товара есть документы
  let DOCS = cfg.docs||'';
  // версия по шагам с картинками и PDF: её собирает сайт/pdf/make_pdf.py и ставит метку data-pdf в страницу
  const PDFV = document.querySelector('script[data-pdf]')?.dataset.pdf;
  const docLink=()=>{ if(PDFV && cur===0 && !REV && !Q.has('embed') && !$('vd').querySelector('.pdfl')) $('vd').insertAdjacentHTML('beforeend',`<a class="docl pdfl" href="./instrukciya.pdf?v=${PDFV}" download="${cfg.title.replace(/["«»]/g,'')}.pdf">Скачать PDF с\u00a0картинками</a>`); if(DOCS && cur===0 && !REV && !$('vd').querySelector('.docs')) $('vd').insertAdjacentHTML('beforeend',`<a class="docl docs" href="${DOCS}">Паспорт и гарантия</a>`); };
  if(!DOCS && !REV && (LOCAL||/(^|\.)izi-3d\.ru$/.test(location.hostname))) fetch('/d/?i='+TSLUG+'&has=1').then(r=>r.json()).then(j=>{ if(j.n){ DOCS='/d/?i='+TSLUG; docLink(); } }).catch(()=>{});
  function go(n){
    cur=(n+N)%N; if(cur===0||ROUTE&&!ROUTE.includes(cur)) setRoute(-1); const st=steps[cur], sq=seq(), at=sq.indexOf(cur), last=sq[sq.length-1];
    if(cur!==tPrev){ const now=performance.now(); if(tPrev>0 && cur===sq[sq.indexOf(tPrev)+1]){ track(tPrev, Math.round(now-tAt)); if(st.extra) $('vrate').hidden=true; else askRate(tPrev); } else $('vrate').hidden=true; if(cur>0) track(cur, 0); tPrev=cur; tAt=now; }
    const nReal=sq.filter(i=>!steps[i].extra).length-1; clearTimeout(autoT); $('vn').textContent = st.extra ? '✓' : RT.length&&st.intro ? '?' : at; $('vof').textContent = st.extra||RT.length&&st.intro ? '' : 'из '+nReal;
    $('vt').textContent = st.title; $('vrep').hidden=!st.rep; $('vrep').textContent=st.rep?('×'+st.rep):''; $('vd').textContent = st.desc||'';
    docLink();
    FOCUS=null; PIN=null; GHOST=new Set();
    if(st.intro && RT.length){ $('vd').insertAdjacentHTML('beforeend',`<span class="why">${RT.map((r,i)=>`<button type="button" data-w="${i}">${r.t}</button>`).join('')}<button type="button" class="all">Показать все шаги</button></span>`);
      $('vd').querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{ const i=+b.dataset.w; beacon('click',{step:0,item:RT[i].t.slice(0,60)}); setRoute(i); go(RT[i].s[0]); }); $('vd').querySelector('.all').onclick=()=>go(1); }
    const P = (st.parts||[]).map(([mk,nm,q])=>`<div class="pc" data-k="p:${mk}">${thumbs['p:'+mk]?`<img src="${thumbs['p:'+mk]}" alt="">`:''}<span class="mk">${mk}</span>${q?`<span class="q">×${q}</span>`:''}<div class="nm">${nm}</div></div>`);
    const H = (st.hw||[]).map(([type,nm,q])=>`<div class="pc hw" data-k="h:${type}">${thumbs['h:'+type]?`<img src="${thumbs['h:'+type]}" alt="">`:''}<div class="nm" style="color:var(--ink);font-weight:600">${nm}</div>${q?`<div class="nm">${q}</div>`:''}</div>`);
    $('vparts').innerHTML = P.join('')+H.join('');
    [...$('vparts').children].forEach(el=>{ const k=el.dataset.k;
      el.onclick=()=>select(PIN===k?null:k); });
    const tools = (st.tools||[]).map(([ic,txt])=>`<div class="f">${ICON[ic]||''}<span>${txt}</span></div>`).join('');
    $('vfix').innerHTML = tools ? `<div class="row">${tools}</div>${st.toolNote?`<p>${st.toolNote}</p>`:''}` : '';
    $('vfix').style.display = tools ? '' : 'none';
    const sh = (st.shop||[]).map(([nm,nt,u])=>`<a class="si" href="${u||'#'}"${/^https?:/.test(u||'')?' target="_blank" rel="noopener"':''} data-shop="${nm}"><b>${nm}</b><span>${nt}</span></a>`).join('');
    const wr = st.warranty && cfg.register ? `<div class="wr reg"><b>Зарегистрируйте товар</b><span>Если не хватит детали, закажете её в кабинете</span><a href="${REG}">Зарегистрировать</a></div>` : st.warranty ? `<form class="wr" onsubmit="this.innerHTML='<b>Гарантия активирована</b><span>Демо: данные никуда не отправляются</span>';return false"><b>Активируйте гарантию</b><span>${cfg.warrantyNote||'2 года вместо 1, напомним об уходе перед сезоном'}</span><div><input type="email" required placeholder="email"><button>OK</button></div><label><input type="checkbox" required> Согласен на обработку данных</label></form>` : '';
    const shb = sh ? `<div class="sh"><i>${st.shopTitle||'Пригодится'}</i>${sh}</div>` : '';
    $('vshop').innerHTML = cfg.register ? wr+shb : shb+wr;
    if(st.check && !REV){ const box=$('vshop'); box.innerHTML=`<div class="wr res"><b>${st.check}</b><div><button type="button" data-r="1">Да, всё хорошо</button><button type="button" class="no" data-r="0">Нет, нужен мастер</button></div></div>`;
      const did=sq.filter(i=>i&&i!==cur).map(i=>steps[i].title).join(', ');
      box.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{ const ok=b.dataset.r==='1'; beacon('click',{step:cur,item:ok?'Помогло':'Нужен мастер'});
        box.firstChild.innerHTML = ok ? '<b>Отлично, выезд не понадобился</b><span>Проверьте ещё раз через неделю</span>' : `<b>Заявка мастеру</b><span>${WHY>=0?'Что не так: '+RT[WHY].t.toLowerCase()+'. ':''}Уже сделано: ${did.toLowerCase()}.</span><span>Демо: заявка никуда не уйдёт. В рабочей инструкции её получит сервис производителя.</span>`; }); }
    $('vshop').querySelectorAll('[data-shop]').forEach(a=>a.onclick=e=>{ if(a.getAttribute('href')==='#') e.preventDefault(); beacon('click',{step:cur,item:a.dataset.shop}); });
    $('vshop').style.display = (sh||wr||st.check)&&!REV ? '' : 'none';
    [...$('vscrub').children].forEach((el,i)=>{ el.className = i<cur?'done':(i===cur?'cur':''); el.hidden=!sq.includes(i)||!!steps[i].extra; });
    $('vprev').disabled = cur===0;
    camOver.set(...cfg.cams[cur]); tgtOver.set(...cfg.tgts[cur]);
    parts.forEach(p=>{ p.base = p.only ? p.step===cur : st.intro || p.step<=cur; p.mesh.visible = p.base && (!p.show||p.show(1e9,cur)); place(p,1e9); if(p.label) p.label.visible=false; });
    if(st.detail) detailCam(st);
    applyFocus();
    controls.autoRotate = !!st.intro && FREEZE===null && cfg.spin!==false; controls.autoRotateSpeed = 0.8;
    userCam=false; phase='parts'; play(true); $('vnext').classList.toggle('fin',cur===last&&!Q.has('embed'));
    if(FREEZE!==null){ const det = st.detail && FREEZE>=3.4; camera.position.copy(det?camDet:camOver); controls.target.copy(det?tgtDet:tgtOver); camAnim=null; }
    else setCamAnim(camOver,tgtOver,1);
    staticFasteners();
    history.replaceState(null,'',`?step=${cur}${FREEZE!==null?'&t='+FREEZE:''}${SN?'&sn='+SN:''}${REV?'&review='+REV:''}${WHY>=0?'&why='+WHY:''}`);
    HOOK.step&&HOOK.step(cur);
  }
  let FOCUS=null, PIN=null, autoT=0; const AUTOED=new Set();
  function setFocus(k){ FOCUS=k; GHOST=new Set(); [...$('vparts').children].forEach(el=>el.classList.toggle('sel', el.dataset.k===k)); applyFocus(); }
  function select(k){ PIN=k; setFocus(k); HOOK.pin&&HOOK.pin(k); if(k){ play(false); userCam=false; if(!steps[cur].intro){ const tt=steps[cur].hold||steps[cur].pinAt||1e6; parts.forEach(p=>{ if(p.show) p.mesh.visible=p.base&&p.show(tt,cur); if(p.mesh.visible) place(p,tt); }); } if(steps[cur].pinAt&&steps[cur].detail) setCamAnim(camDet,tgtDet,.8); else focusCam(k); } else { userCam=false; setCamAnim(camOver,tgtOver,.8); } }
  function applyFocus(){
    parts.forEach(p=>{ const on=!!FOCUS && FOCUS==='p:'+p.mk; if(on && !p.edge){ p.edge=new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry,35), EDGE); p.mesh.add(p.edge); }
      if(p.edge) p.edge.visible=on; p.mesh.material=on?SEL[p.mat]:FOCUS&&GHOST.has(p)?GH[p.mat]:(cfg.hlStep&&p.step===cur&&!steps[cur].intro?NOW[p.mat]:MAT[p.mat]); });
    IM.forEach(g=>{ if(!g.hole) g.im.material = g.step===cur && FOCUS==='h:'+g.type ? FHI : FMAT; }); }
  function staticFasteners(){
    const st=steps[cur];
    IM.forEach(g=>{ const vis = st.intro || g.step<cur; g.im.visible = vis || g.step===cur; if(g.imd) g.imd.visible=g.im.visible; 
      if(vis){ g.list.forEach((f,i)=>placeFast(g,f,i,1,groupMat(f.group,st.intro?N:cur,1e9))); g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true; } });
  }
  // сдвиг и поворот подвижного узла (сиденье, спинка, боковина) одной матрицей
  function groupMat(group,c,t){ if(!group) return null; if(cfg.groupMatrix) return cfg.groupMatrix(group,c,t); const o=cfg.groupOffset?cfg.groupOffset(group,c,t):null, r=cfg.groupTurn?cfg.groupTurn(group,c,t):null; if(!o&&!r) return null;
    const m=new THREE.Matrix4(); if(r) m.makeTranslation(r.pivot.x,r.pivot.y,r.pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(r.axis,r.angle)).multiply(new THREE.Matrix4().makeTranslation(-r.pivot.x,-r.pivot.y,-r.pivot.z));
    if(o) m.premultiply(new THREE.Matrix4().makeTranslation(o.x,o.y,o.z)); return m; }
  const PM=new THREE.Matrix4();
  function place(p,t){ if(p.late && PIN && PIN[0]==='h' && FREEZE===null && p.step===cur) t=0;   // late: по нажатию на крепёж деталь ещё не вставлена, крепёж не закрыт
    const st=steps[cur], g=groupMat(p.group,st.intro?N:cur,t); PM.identity(); let done=true;
    if(!st.intro && p.step===cur){ const k=ease((t-0.3-(p.i0||0)-p.delay)/0.9); done=k>=1;
      const from = p.move ? p.move.clone() : V(Math.sign(p.center.x-(cfg.center?cfg.center.x:0))*(cfg.fly||0.5)*0.5, (cfg.fly||0.5), 0);
      if(p.screw){ // подвести к месту, потом вкручивать вокруг оси
        const s=ease2((t-1.2-(p.i0||0)-p.delay)/2.2); done=s>=1; const a=p.screw.axis, c=p.screw.at||p.center;
        PM.makeTranslation(c.x,c.y,c.z).multiply(new THREE.Matrix4().makeRotationAxis(a,(1-s)*Math.PI*2*(p.screw.turns||4))).multiply(new THREE.Matrix4().makeTranslation(-c.x,-c.y,-c.z));
        PM.premultiply(new THREE.Matrix4().makeTranslation(...from.multiplyScalar(1-k).addScaledVector(a,-(p.screw.len||0.03)*(1-s)).toArray()));
      } else PM.makeTranslation(...from.multiplyScalar(1-k).toArray()); }
    if(g) PM.premultiply(g); PM.decompose(p.mesh.position,p.mesh.quaternion,p.mesh.scale);
    if(p.label){ p.label.visible=!st.intro && p.step===cur && (done || (!!st.labFollow && t>(st.labAt??3.6))); p.label.position.copy(p.center).applyMatrix4(PM); if(p.off) p.label.position.add(p.off); } }
  function play(on){ playing=on; $('vplay').classList.toggle('on',on); t0=performance.now(); }
  $('vnext').onclick=()=>{ const sq=seq(), i=sq.indexOf(cur), end=i===sq.length-1; if(REV&&end) return; if(end&&!Q.has('embed')&&FREEZE===null) askRate(steps[cur].extra?sq[i-1]:cur,true); else go(end?0:sq[i+1]); }; $('vprev').onclick=()=>{ const sq=seq(); go(sq[Math.max(0,sq.indexOf(cur)-1)]); };
  $('vplay').onclick=()=>{ PIN=null; setFocus(null); userCam=false; phase='parts'; play(true); setCamAnim(camOver,tgtOver,0.8); };
  $('vport').onclick=()=>{ document.body.classList.add('port'); resize(); };
  document.querySelectorAll('.views button').forEach(b=>b.onclick=()=>{ const v=b.dataset.v; controls.autoRotate=false;
    if(v==='pan'){ const on=b.getAttribute('aria-pressed')!=='true'; b.setAttribute('aria-pressed',on); b.textContent=on?'Крутить':'Двигать'; controls.touches.ONE=on?THREE.TOUCH.PAN:THREE.TOUCH.ROTATE; controls.mouseButtons.LEFT=on?THREE.MOUSE.PAN:THREE.MOUSE.ROTATE; return; } if(v==='home'){ PIN=null; setFocus(null); play(false); userCam=false; return setCamAnim(camOver,tgtOver,.8); }
    userCam=true; play(false); const c=controls.target.clone(), s=sph(camera.position,c); s.phi = v==='top'?.03:Math.PI-.03; setCamAnim(V().setFromSpherical(s).add(c),c,.8); });
  [...$('vscrub').children].forEach((el,i)=>el.onclick=()=>go(i));
  addEventListener('keydown',e=>{ if(/INPUT|TEXTAREA/.test(e.target.tagName)) return; if(e.key==='ArrowRight') $('vnext').click(); if(e.key==='ArrowLeft') $('vprev').click(); });

  function resize(){ const w=stage.clientWidth||innerWidth,h=stage.clientHeight||innerHeight; renderer.setSize(w,h); labelR.setSize(w,h); camera.aspect=w/h; camera.fov = h>w*1.2 ? (cfg.fovTall||50) : 35;
    // вертикальный телефон: сверху лежат логотип и «Закрыть инструкцию», поэтому кадр опускаем и чуть отдаляем, чтобы верх модели был свободен
    const pad=46; if(document.body.classList.contains('port') && matchMedia('(max-width:820px) and (orientation:portrait)').matches && h>pad*3){ const s=h/(h-pad); camera.setViewOffset(w,h,-(w*s-w)/2,-pad*s,w*s,h*s); } else if(camera.view) camera.clearViewOffset();
    camera.updateProjectionMatrix(); }
  addEventListener('resize',resize); resize();
  // во встроенном браузере приложений событие resize приходит раньше новой раскладки: следим за самим блоком сцены
  if(window.ResizeObserver) new ResizeObserver(()=>resize()).observe(stage); addEventListener('orientationchange',()=>[120,400,900].forEach(ms=>setTimeout(resize,ms)));

  const ease=x=>x<=0?0:x>=1?1:1-Math.pow(1-x,3);
  const ease2=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  // крепёж начинает закручиваться, когда камера уже подъехала к месту: иначе самое важное проходит на общем виде
  const hwBase=st=>st.hwAt || (st.detail && !st.dur && !st.hold ? Math.max(2.9,(st.detail.at||2.5)+1.4) : 2.9);
  let phase='parts';
  function tick(now){
    const st=steps[cur];
    const hasDet = !!st.detail && !st.intro;
    const L = st.intro ? 1e9 : st.dur || (hasDet ? 8 : 5);
    let t = FREEZE!==null ? FREEZE : playing ? (now-t0)/1000 : st.intro ? (now-t0)/1000 : 1e6;
    if(FREEZE===null && PIN && (st.hold||st.pinAt)) t = st.hold||st.pinAt;   // pinAt: по нажатию на карточку шаг показывается в разобранном виде
    // анимация идёт один раз и останавливается: дальше камерой управляет только человек
    if(playing && FREEZE===null && !st.intro){
      if(t>L){ play(false); t=1e6; if(!userCam && hasDet && phase!=='out') setCamAnim(camOver,tgtOver,1.2); const sq=seq(), nx=sq[sq.indexOf(cur)+1], was=cur; if(nx && steps[nx].extra && !REV && !Q.has('embed') && !AUTOED.has(was)){ AUTOED.add(was); clearTimeout(autoT); autoT=setTimeout(()=>{ if(cur===was && !PIN) go(nx); },1100); } }
      else if(hasDet && !userCam && t>=(st.detail.at||2.5) && phase==='parts'){ phase='det'; setCamAnim(camDet,tgtDet,1.2); }
      if(hasDet && !userCam && phase==='det' && st.detail.out && t>=st.detail.out){ phase='out'; setCamAnim(camOver,tgtOver,1.2); }
    }
    stepCam(now);
    // детали
    parts.forEach(p=>{ if(p.show) p.mesh.visible = p.base && p.show(t,cur); if(p.mesh.visible) place(p,t); else if(p.label) p.label.visible=false; });
    // крепёж текущего шага
    IM.forEach(g=>{
      if(st.intro){ return; }
      if(g.step!==cur) return;
      const base = hwBase(st);
      g.list.forEach((f,i)=>placeFast(g,f,i,ease((t-base-f.delay)/(f.dur||0.7)),groupMat(f.group,cur,t)));
      g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true;
    });
    if((cfg.groupOffset||cfg.groupTurn||cfg.groupMatrix) && !st.intro) IM.forEach(g=>{ if(g.step<cur && g.list.some(f=>f.group)){ g.list.forEach((f,i)=>placeFast(g,f,i,1,groupMat(f.group,cur,t))); g.im.instanceMatrix.needsUpdate=true; if(g.imd) g.imd.instanceMatrix.needsUpdate=true; } });
    PATHS.forEach(P=>{ P.l.visible = !st.intro && P.step===cur && t>2.3 && t<7.5; if(P.l.visible){ const m=groupMat(P.group,cur,t); P.l.matrixAutoUpdate=false; P.l.matrix.copy(m||new THREE.Matrix4()); P.l.matrixWorldNeedsUpdate=true; } });
    labels.forEach(l=>{ l.L.visible = !st.intro && l.step===cur && t>(st.labAt??3.6); if(l.L.visible){ const m=groupMat(l.group,cur,t); l.L.position.copy(l.base); if(st.labFollow) l.L.position.addScaledVector(l.f.from,1-ease((t-hwBase(st)-l.f.delay)/(l.f.dur||0.7))); if(m) l.L.position.applyMatrix4(m); } });
    if(userCam){ const c=controls.target.clone().clamp(BB.min,BB.max).sub(controls.target); if(c.lengthSq()>1e-10){ controls.target.add(c); camera.position.add(c); } }
    controls.update(); renderer.render(scene,camera); tidyLabels(); labelR.render(scene,camera); if(!window.__iziReady){ window.__iziReady=true; dispatchEvent(new Event('izi-ready')); }
    requestAnimationFrame(tick);
  }
  camera.position.set(...cfg.cams[0]); controls.target.set(...cfg.tgts[0]);
  // нажатие на деталь в 3D выделяет её карточку в списке (и наоборот, нажатие на карточку подсвечивает деталь)
  parts.forEach(p=>{ p.mesh.userData.k = p.mk ? 'p:'+p.mk : null; });
  IM.forEach(g=>{ if(g.hole) return; g.im.userData.k='h:'+g.type; if(g.imd) g.imd.userData.k='h:'+g.type; });
  { const rc=new THREE.Raycaster(), ndc=new THREE.Vector2(); let down=null, tap=0, tapT=0;
    renderer.domElement.addEventListener('pointerdown',e=>{ down=[e.clientX,e.clientY]; });
    renderer.domElement.addEventListener('pointerup',e=>{
      if(!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>6) return; down=null;
      const r=renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
      rc.setFromCamera(ndc,camera);
      const objs=[...parts.map(p=>p.mesh), ...IM.filter(g=>!g.hole).flatMap(g=>g.imd?[g.im,g.imd]:[g.im])].filter(o=>o.visible);
      const hit=rc.intersectObjects(objs,false).find(h=>h.object.userData.k);
      const k=hit?hit.object.userData.k:null;
      const card=k && [...$('vparts').children].find(el=>el.dataset.k===k);
      const now=performance.now();
      if(e.timeStamp-tap<320 && hit){ tap=0; PIN=null; setFocus(null); play(false); userCam=true; const d=Math.max(cfg.minDist||.2,camera.position.distanceTo(hit.point)*.45); return setCamAnim(hit.point.clone().addScaledVector(V().subVectors(camera.position,hit.point).normalize(),d),hit.point,.5); }
      tap=e.timeStamp; clearTimeout(tapT); if(!card){ if(PIN) tapT=setTimeout(()=>{ PIN=null; setFocus(null); },330); return; } tapT=setTimeout(()=>select(PIN===k?null:k),330);
      if(card) card.scrollIntoView({block:'nearest',behavior:'smooth'});
    }); }
  go(parseInt(Q.get('step')||'0',10)); if(Q.get('focus')){ if(FREEZE===null) select(Q.get('focus')); else { PIN=Q.get('focus'); setFocus(PIN); } }
  if(REV){ controls.addEventListener('end',()=>HOOK.turn&&HOOK.turn());
    const v={N,on:HOOK,go,resize,cur:()=>cur,pin:()=>PIN,pose:()=>[...camera.position.toArray(),...controls.target.toArray()],look:p=>{ play(false); userCam=true; controls.autoRotate=false; setCamAnim(V(p[0],p[1],p[2]),V(p[3],p[4],p[5]),.8); }};
    import('./review.js?v=020127').then(m=>m.review(v,REV,Q.get('fix'))); }
  if(Q.has('dbg')) window.__izi={parts,fast,steps,cfg,groupMat,ftype,hwName,THREE,camera,controls,go,select,JOINTS,N,freeze:v=>{ FREEZE=v; }};
  if(Q.has('audit')) import('./audit.js?v=122414').then(m=>{ window.__audit=m.audit(window.__izi,()=>camDet.clone()); const e=document.createElement('pre'); e.id='audit'; e.textContent=JSON.stringify(window.__audit); e.dataset.h=JSON.stringify(window.__hints||[]); document.body.append(e); });
  if(Q.has('clip')) import('./audit.js?v=020127').then(m=>m.clip(window.__izi)).then(r=>{ window.__clip=r; });
  requestAnimationFrame(tick);
}
