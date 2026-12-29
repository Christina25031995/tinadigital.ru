// Регулировка: общие детали для инструкций «что не так → какой винт повернуть».
import {THREE, V, box, rod, mergeGeometries} from './viewer.js?v=122835';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
export const M4 = THREE.Matrix4;
export const ease = (t,a,b) => { const x=(t-a)/(b-a); return x<=0?0:x>=1?1:x*x*(3-2*x); };
export const tr = (x,y,z) => new M4().makeTranslation(x,y,z);
export const nz = g => { const n=g.index?g.toNonIndexed():g; n.deleteAttribute('uv'); return n; };
export const join = (...a) => mergeGeometries(a.map(nz));
export const rbox = (x0,y0,z0,x1,y1,z1,r=0.003) => { const g=new RoundedBoxGeometry(x1-x0,y1-y0,z1-z0,3,r); g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2); return g; };
// поворот вокруг вертикальной оси через точку
export const hingeY = (x,z,a) => tr(x,0,z).multiply(new M4().makeRotationY(a)).multiply(tr(-x,0,-z));
// базис: местная ось Z смотрит наружу из винта
export function frame(at,out){ const z=out.clone().normalize(), u=Math.abs(z.y)>0.9?V(0,0,-1):V(0,1,0), x=V().crossVectors(u,z).normalize(), y=V().crossVectors(z,x); return new M4().makeBasis(x,y,z).setPosition(at); }
const prism = (af,len) => { const g=new THREE.CylinderGeometry(af/Math.sqrt(3),af/Math.sqrt(3),len,6); g.rotateX(Math.PI/2); g.translate(0,0,len/2); return g; };
export function hexKey(af=0.004,a=0.028,b=0.075){ const r=af/1.75, c=new THREE.CatmullRomCurve3([V(0,0,-0.002),V(0,0,a*0.7),V(0.002,0,a*0.92),V(a*0.18,0,a),V(b*0.5,0,a),V(b,0,a)],false,'centripetal'); return join(new THREE.TubeGeometry(c,60,r,6,false)); }
export function driver(d=0.006,L=0.09){ const s=[rod(V(0,0,-0.001),V(0,0,L),d/2,16),box(-d*.75,-d*.12,-0.002,d*.75,d*.12,0.008),box(-d*.12,-d*.75,-0.002,d*.12,d*.75,0.008)], h=[]; for(let i=0;i<6;i++){ const a=i*Math.PI/3; h.push(rod(V(Math.cos(a)*.007,Math.sin(a)*.007,L),V(Math.cos(a)*.007,Math.sin(a)*.007,L+.07),.0065,14)); } return {shaft:join(...s),grip:join(...h,rod(V(0,0,L),V(0,0,L+.074),.009,18))}; }
export function spanner(af=0.008,b=0.085){ const s=new THREE.Shape(), R=af*1.05, w=af*.55; s.absarc(0,0,R,.45,Math.PI*2-.45,false); s.lineTo(b,-w); s.lineTo(b,w); s.closePath(); const h=new THREE.Path(); for(let i=0;i<6;i++){ const a=i*Math.PI/3+Math.PI/6, q=af/1.70; i?h.lineTo(Math.cos(a)*q,Math.sin(a)*q):h.moveTo(Math.cos(a)*q,Math.sin(a)*q); } h.closePath(); s.holes.push(h); const g=new THREE.ExtrudeGeometry(s,{depth:.003,bevelEnabled:true,bevelSize:.0005,bevelThickness:.0005,bevelSegments:2,curveSegments:24}); g.translate(0,0,.001); return nz(g); }
// шестигранная гайка с отверстием; головка винта с гранёным гнездом
export function nutHex(af=.008,h=.003,d=.0045){ const s=new THREE.Shape(); for(let i=0;i<6;i++){ const a=i*Math.PI/3+Math.PI/6,q=af/Math.sqrt(3); i?s.lineTo(Math.cos(a)*q,Math.sin(a)*q):s.moveTo(Math.cos(a)*q,Math.sin(a)*q); } const o=new THREE.Path(); o.absarc(0,0,d/2,0,Math.PI*2,true); s.holes.push(o); return nz(new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:true,bevelSize:.0003,bevelThickness:.0003,bevelSegments:1,curveSegments:20})); }
export function socket(D=.008,af=.004,h=.003){ const s=new THREE.Shape(); s.absarc(0,0,D/2,0,Math.PI*2,false); const o=new THREE.Path(); for(let i=0;i<6;i++){ const a=-i*Math.PI/3,q=af/Math.sqrt(3); i?o.lineTo(Math.cos(a)*q,Math.sin(a)*q):o.moveTo(Math.cos(a)*q,Math.sin(a)*q); } s.holes.push(o); const g=nz(new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:true,bevelSize:.0003,bevelThickness:.0003,bevelSegments:2,curveSegments:28})), b=new THREE.CircleGeometry(af*.7,20); b.translate(0,0,.0004); return {ring:g,hole:nz(b)}; }
export function cross(D=.009,h=.0025){ const g=new THREE.CylinderGeometry(D/2*.86,D/2,h,28); g.rotateX(Math.PI/2); g.translate(0,0,h/2); return {ring:nz(g),hole:join(box(-D*.34,-D*.07,h-.0006,D*.34,D*.07,h+.0002),box(-D*.07,-D*.34,h-.0006,D*.07,D*.34,h+.0002))}; }
// дуга со стрелкой вокруг винта: dir -1 по часовой, 1 против (если смотреть на винт)
export function arc(R=.018,dir=-1,z=.012,w=.0016){ const A=-0.5,B=A+Math.PI*1.35, pts=[]; for(let i=0;i<=40;i++){ const a=A+(B-A)*i/40; pts.push(V(Math.cos(a)*R,Math.sin(a)*R*(-dir)*-1,z)); } const c=new THREE.CatmullRomCurve3(pts), e=pts[40], q=V().subVectors(pts[40],pts[38]).normalize(), k=new THREE.ConeGeometry(w*2.9,w*6.5,18); k.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),q)); k.translate(e.x+q.x*w*3,e.y+q.y*w*3,z); return join(new THREE.TubeGeometry(c,60,w,10,false),k); }
export function arrow(L=.08,w=.004){ const k=new THREE.ConeGeometry(w*2.6,w*6,18); k.rotateX(Math.PI/2); k.translate(0,0,L); return join(rod(V(0,0,0),V(0,0,L-w*2),w,14),k); }
export const plate = (w,h,d,r) => { const s=new THREE.Shape(), a=w/2, b=h/2; r=Math.min(r,a,b); s.moveTo(-a+r,-b); s.lineTo(a-r,-b); s.absarc(a-r,-b+r,r,-Math.PI/2,0,false); s.lineTo(a,b-r); s.absarc(a-r,b-r,r,0,Math.PI/2,false); s.lineTo(-a+r,b); s.absarc(-a+r,b-r,r,Math.PI/2,Math.PI,false); s.lineTo(-a,-b+r); s.absarc(-a+r,-b+r,r,Math.PI,Math.PI*1.5,false); return nz(new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:16})); };
export const at = (g,p,out) => { const q=g.clone(); q.applyMatrix4(frame(p,out)); return q; };
// материалы подсветки
export const HI = { bad:{color:0xff3a00,emissive:0xff2a00,emissiveIntensity:.42,roughness:.6}, good:{color:0x0fa04c,emissive:0x088a3c,emissiveIntensity:.4,roughness:.6}, turn:{color:0xff5200,emissive:0xff3d00,emissiveIntensity:.38,roughness:.5},
  tool:{color:0xf2c230,metalness:.35,roughness:.38}, grip:{color:0xf2b81c,roughness:.45}, hole:{color:0x101112,roughness:.9}, steel:{color:0xc3c8cc,metalness:.95,roughness:.28}, zinc:{color:0x9ba1a6,metalness:.85,roughness:.42}, brass:{color:0xd0a349,metalness:.95,roughness:.3}, paper:{color:0xfffdf6,roughness:.9,side:THREE.DoubleSide} };
/* Инструмент шага: подходит к винту, вращается, уходит. parent(c,t) — матрица подвижной створки.
   turns: [[t0,t1,обороты со знаком], …]; минус = по часовой, если смотреть на винт */
export function toolbox(){
  const T={};
  return { T,
    add(api,step,id,o){ T[id]={...o,step}; const g='tool:'+id, base={only:true,group:g,move:V(),show:t=>t>o.in-.05&&t<o.out+.6};
      (o.geo||[]).forEach(([q,mat],i)=>api.part(q,step,{...base,mat,off:o.off||null,mk:i===0?o.mk:null,tag:i===0?o.tag:null,label:i===0&&!!(o.mk||o.tag)&&o.label!==false,view:o.view}));
      if(o.arc) o.arc.forEach(([dir,a,b,R])=>api.part(arc(R||o.R||.016,dir,o.az||.008,o.aw||.0013),step,{only:true,group:'arc:'+id,mat:'turn',move:V(),show:t=>t>a&&t<b})); },
    matrix(g,c,t){ const o=T[g.slice(g.indexOf(':')+1)]; if(!o) return null; const P=o.parent?o.parent(c,t):new M4(), F=P.clone().multiply(frame(o.at,o.dir)); if(g.startsWith('arc:')) return F;
      let a=o.a0||0; (o.turns||[]).forEach(([x,y,n])=>a+=ease(t,x,y)*n*Math.PI*2);
      const pull=(1-ease(t,o.in,o.in+.6)+ease(t,o.out,o.out+.5))*(o.pull||.05); return F.multiply(tr(0,0,pull+(o.lift||0))).multiply(new M4().makeRotationZ(a)); } };
}
