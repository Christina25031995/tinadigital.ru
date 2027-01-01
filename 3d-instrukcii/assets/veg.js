/* Живое наполнение сцен: грядки, кусты томатов, шашлык. Всё рисуется кодом, без внешних моделей. */
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const rnd=s=>()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; };
const flat=g=>{ const n=g.index?g.toNonIndexed():g; if(!n.attributes.uv) n.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count*2),2)); return n; };
const mg=a=>a.length?mergeGeometries(a.map(flat)):new THREE.BufferGeometry();
const basis=(g,x,y,z,p)=>g.applyMatrix4(new THREE.Matrix4().makeBasis(x,y,z).setPosition(p));
const tube=(pts,r,seg=8,rad=5)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),seg,r,rad,false);

/* материалы: добавить в materials сцены через ...VEG */
function canvasTex(px,draw,rep){ const c=document.createElement('canvas'); c.width=c.height=px; draw(c.getContext('2d'),px); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; if(rep) t.repeat.set(...rep); t.anisotropy=4; return t; }
const soilTex=()=>canvasTex(512,(g,n)=>{ const r=rnd(7); g.fillStyle='#3b2a1f'; g.fillRect(0,0,n,n);
  for(let i=0;i<5200;i++){ const x=r()*n,y=r()*n,s=1+r()*5,k=r(); g.fillStyle=k<.45?'rgba(20,12,7,.55)':k<.85?'rgba(92,66,46,.5)':'rgba(140,108,78,.45)'; g.beginPath(); g.ellipse(x,y,s,s*(.5+r()*.6),r()*3,0,7); g.fill(); }
  for(let i=0;i<260;i++){ const x=r()*n,y=r()*n,a=r()*3,l=5+r()*12; g.strokeStyle='rgba(176,148,104,.5)'; g.lineWidth=1.2; g.beginPath(); g.moveTo(x,y); g.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l); g.stroke(); } },[3,10]);
const woodTex=()=>canvasTex(256,(g,n)=>{ const r=rnd(3); g.fillStyle='#8c6a46'; g.fillRect(0,0,n,n); for(let i=0;i<90;i++){ const y=r()*n; g.strokeStyle=r()<.5?'rgba(60,40,22,.28)':'rgba(190,160,120,.22)'; g.lineWidth=.6+r()*1.6; g.beginPath(); g.moveTo(0,y); g.bezierCurveTo(n*.3,y+r()*6-3,n*.6,y+r()*6-3,n,y+r()*4-2); g.stroke(); } },[4,1]);
const wetTex=()=>canvasTex(128,(g,n)=>{ const q=g.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2); q.addColorStop(0,'rgba(18,11,7,.95)'); q.addColorStop(.55,'rgba(22,14,9,.8)'); q.addColorStop(1,'rgba(22,14,9,0)'); g.fillStyle=q; g.fillRect(0,0,n,n); });
export const VEG=()=>({
  soil:{color:0xffffff, map:soilTex(), metalness:0, roughness:1},
  wet:{color:0xffffff, map:wetTex(), metalness:0, roughness:.85, envMapIntensity:.15, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2},
  wood:{color:0xffffff, map:woodTex(), metalness:0, roughness:.8},
  stake:{color:0xc9a877, metalness:0, roughness:.8},
  stem:{color:0x5f8f3a, metalness:0, roughness:.75},
  leaf:{color:0x2f7a33, metalness:0, roughness:.62, side:2},
  leaf2:{color:0x4a9a3c, metalness:0, roughness:.6, side:2},
  tom:{color:0xd6241c, metalness:0, roughness:.22, envMapIntensity:1.3},
  tom2:{color:0xe8862a, metalness:0, roughness:.28},
  tom3:{color:0x8fae3c, metalness:0, roughness:.35},
  meat:{color:0x8a4524, metalness:0, roughness:.42, envMapIntensity:1.1},
  meat2:{color:0x5a2a14, metalness:0, roughness:.5},
  onion:{color:0xf3e9d6, metalness:0, roughness:.35},
  pepper:{color:0xc8301f, metalness:0, roughness:.3},
  pepper2:{color:0x5d9a2e, metalness:0, roughness:.3}
});

/* грядка: короб из досок и рыхлый грунт с бороздами. Возвращает {wood, soil} */
export function bed(x0,x1,z0,z1,h=0.15,top=0.16){
  const t=0.028, B=(a,b,c,d,e,f)=>{ const g=new THREE.BoxGeometry(Math.abs(d-a),Math.abs(e-b),Math.abs(f-c)); g.translate((a+d)/2,(b+e)/2,(c+f)/2); return g; };
  const wood=[]; [[0.004,h/2-0.004],[h/2+0.004,h]].forEach(([a,b])=>wood.push(B(x0,a,z0,x0+t,b,z1),B(x1-t,a,z0,x1,b,z1),B(x0+t,a,z0,x1-t,b,z0+t),B(x0+t,a,z1-t,x1-t,b,z1)));
  [[x0,z0],[x1,z0],[x0,z1],[x1,z1]].forEach(([x,z])=>wood.push(B(x-0.02+(x===x0?0.012:-0.012),0,z-0.02+(z===z0?0.012:-0.012),x+0.02+(x===x0?0.012:-0.012),h+0.02,z+0.02+(z===z0?0.012:-0.012))));
  const nx=28, nz=110, w=x1-x0-2*t, l=z1-z0-2*t, g=new THREE.PlaneGeometry(w,l,nx,nz); g.rotateX(-Math.PI/2); g.translate((x0+x1)/2,top,(z0+z1)/2);
  const p=g.attributes.position, r=rnd(11);
  for(let i=0;i<p.count;i++){ const x=p.getX(i), z=p.getZ(i), ex=Math.min(x-x0-t,x1-t-x)/0.06, ez=Math.min(z-z0-t,z1-t-z)/0.06, e=Math.min(1,Math.max(0,Math.min(ex,ez)));
    p.setY(i, top-0.018*(1-e) + e*(0.006*Math.sin(x*31+z*7)+0.005*Math.sin(z*43-x*13)+0.008*(r()-.5))); }
  g.computeVertexNormals();
  return {wood:mg(wood), soil:g};
}

/* кусты томатов на колышках. at: [[x,z], …]. clear: сторона, где ветки короче (чтобы не закрывать шланг): функция (x,z)=>[dx,dz] или null */
export function tomatoes(at,{y=0.16,seed=5,h=0.78,clear=null}={}){
  const r=rnd(seed), S={stake:[],stem:[],leaf:[],leaf2:[],tom:[],tom2:[],tom3:[]};
  const leaflet=(p,dir,len,wid,tilt)=>{ const g=new THREE.SphereGeometry(1,12,8); g.scale(len,0.012,wid); g.translate(len*0.9,0,0);
    const x=dir.clone().normalize(), up=V(0,1,0).addScaledVector(x,-tilt).normalize(), z=V().crossVectors(x,up).normalize(), yv=V().crossVectors(z,x).normalize(); return basis(g,x,yv,z,p); };
  at.forEach(([px,pz])=>{ const H=h*(0.86+r()*0.28), lean=V((r()-.5)*0.05,0,(r()-.5)*0.05), top=V(px+lean.x,y+H,pz+lean.z), mid=V(px+lean.x*0.5+(r()-.5)*0.02,y+H*0.5,pz+lean.z*0.5);
    const stemAt=u=>{ const a=V(px,y,pz), b=mid, c=top; return u<.5?a.clone().lerp(b,u*2):b.clone().lerp(c,u*2-1); };
    S.stake.push(tube([V(px+0.025,y-0.05,pz+0.02),V(px+0.022,y+H+0.12,pz+0.018)],0.008,1,6));
    S.stem.push(tube([V(px,y-0.01,pz),mid,top],0.0075,8,6));
    const cl=clear?clear(px,pz):null, n=9+Math.floor(r()*3);
    for(let i=0;i<n;i++){ const u=0.34+0.66*(i/(n-1)), a=i*2.399+r()*0.7, d=V(Math.cos(a),0,Math.sin(a)); let L=(0.2-0.09*u)*(0.85+r()*0.4)+0.05;
      if(cl && d.x*cl[0]+d.z*cl[1]>0.2 && u<0.6) L*=0.55;
      const b=stemAt(u), q=k=>b.clone().addScaledVector(d,L*k).add(V(0,L*(0.42*k-0.62*k*k),0)), side=V(-d.z,0,d.x);
      S.stem.push(tube([q(0),q(.5),q(1)],0.0032,5,4));
      const M=(i%2?S.leaf:S.leaf2), w=0.024+r()*0.01;
      [[.42,.75],[.7,.95]].forEach(([k,sc])=>[1,-1].forEach(s=>{ const dd=d.clone().multiplyScalar(0.45).addScaledVector(side,s).add(V(0,-0.18,0)); M.push(leaflet(q(k),dd,0.04*sc+r()*0.012,w*sc,0.1)); }));
      M.push(leaflet(q(1),d.clone().add(V(0,-0.45,0)),0.052+r()*0.014,w*1.15,0.15));
    }
    const nc=2+Math.floor(r()*2);
    for(let c=0;c<nc;c++){ const u=0.28+c*0.2+r()*0.06, a=r()*6.28, d=V(Math.cos(a),0,Math.sin(a)), b=stemAt(u), hang=b.clone().addScaledVector(d,0.05).add(V(0,-0.02,0));
      S.stem.push(tube([b,b.clone().addScaledVector(d,0.03).add(V(0,0.008,0)),hang],0.0028,4,4));
      const k=3+Math.floor(r()*3), ripe=c===0?0:c===1?1:2;
      for(let j=0;j<k;j++){ const rr=0.026+r()*0.01, g=new THREE.SphereGeometry(rr,12,9); g.scale(1,0.88,1); const o=V((r()-.5)*0.055,-rr-0.012*j-r()*0.01,(r()-.5)*0.055); g.translate(hang.x+o.x+d.x*0.012*j,hang.y+o.y,hang.z+o.z+d.z*0.012*j);
        (ripe===0||ripe===1&&r()<.55?S.tom:ripe===1?S.tom2:r()<.5?S.tom3:S.tom2).push(g);
        const cal=new THREE.ConeGeometry(rr*0.5,0.006,5); cal.translate(hang.x+o.x+d.x*0.012*j,hang.y+o.y+rr*0.86,hang.z+o.z+d.z*0.012*j); S.leaf.push(cal); } }
  });
  return Object.fromEntries(Object.entries(S).map(([k,a])=>[k,mg(a)]));
}

/* влажные пятна у капельниц: at [[x,z], …] */
export function wetSpots(at,y,rad=0.095){ return mg(at.map(([x,z],i)=>{ const g=new THREE.CircleGeometry(rad*(0.9+((i*37)%10)/40),20); g.rotateX(-Math.PI/2); g.rotateY(i); g.translate(x,y,z); return g; })); }

/* шашлык на шампуре вдоль X: куски мяса неровные, с луком и перцем. Возвращает {meat, meat2, onion, pepper, pepper2} */
export function shashlik(x0,x1,y,z,seed=1){
  const r=rnd(seed), S={meat:[],meat2:[],onion:[],pepper:[],pepper2:[]}; let x=x0, i=0;
  while(x<x1-0.03){ const k=i%4;
    if(k===1||k===3){ const w=0.008, g=new THREE.TorusGeometry(0.017+r()*0.004,0.0045,6,14); g.rotateY(Math.PI/2); g.rotateX(r()*0.5-.25); g.translate(x+w/2,y+0.002,z); S.onion.push(g);
      if(k===3){ const q=new THREE.BoxGeometry(0.007,0.034,0.036,1,2,2); const p=q.attributes.position; for(let j=0;j<p.count;j++) p.setX(j,p.getX(j)+0.004*Math.cos(p.getZ(j)*60)); q.computeVertexNormals(); q.rotateX(r()*0.8); q.translate(x+w+0.006,y,z); (i%8===3?S.pepper:S.pepper2).push(q); x+=0.012; }
      x+=w+0.004; }
    else { const w=0.04+r()*0.012, g=new THREE.IcosahedronGeometry(1,2), p=g.attributes.position, sy=0.021+r()*0.005, sz=0.023+r()*0.006;
      for(let j=0;j<p.count;j++){ const vx=p.getX(j),vy=p.getY(j),vz=p.getZ(j), n=1+0.13*Math.sin(vx*5.1+seed+i)*Math.cos(vy*4.3+i)+0.09*Math.sin(vz*6.7+i*2), bx=Math.sign(vx)*Math.pow(Math.abs(vx),0.6), by=Math.sign(vy)*Math.pow(Math.abs(vy),0.7), bz=Math.sign(vz)*Math.pow(Math.abs(vz),0.7); p.setXYZ(j,bx*w/2*n,by*sy*n,bz*sz*n); }
      const q=mergeGeometries([flat(g)]); q.computeVertexNormals(); q.rotateX(r()*1.2); q.translate(x+0.023,y+(r()-.5)*0.004,z+(r()-.5)*0.004); (r()<0.72?S.meat:S.meat2).push(q); x+=0.049; }   // шаг одинаковый: на всех шампурах поровну кусков
    i++; }
  return Object.fromEntries(Object.entries(S).map(([k,a])=>[k,mg(a)]));
}
