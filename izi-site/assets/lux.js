// Материалы для демо: шпон, камень, штукатурка и паркет рисуются в браузере, без картинок. Размер рисунка задан в метрах.
import {THREE} from './viewer.js?v=122704';
const H=(x,y,s)=>{ let h=(x*374761393+y*668265263+s*1274126177)|0; h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967295; };
const N=(x,y,s=0)=>{ const i=Math.floor(x), j=Math.floor(y), a=x-i, b=y-j, u=a*a*(3-2*a), v=b*b*(3-2*b); const p=H(i,j,s), q=H(i+1,j,s), r=H(i,j+1,s), t=H(i+1,j+1,s); return p+(q-p)*u+(r-p+(p-q-r+t)*u)*v; };
const F=(x,y,s,o=3)=>{ let v=0,a=.5,k=0; for(let i=0;i<o;i++){ v+=a*N(x,y,s+i); k+=a; a*=.5; x*=2.03; y*=2.03; } return v/k; };
const mix=(a,b,k)=>a+(b-a)*k, cl=x=>x<0?0:x>1?1:x, hex=h=>[h>>16&255,h>>8&255,h&255];
function paint(w,h,m,fn,o){ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'), im=g.createImageData(w,h), d=im.data;
  for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){ const p=fn((x+.5)/w*m[0],(1-(y+.5)/h)*m[1]); d[i]=p[0]; d[i+1]=p[1]; d[i+2]=p[2]; d[i+3]=255; }
  g.putImageData(im,0,0); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.MirroredRepeatWrapping; t.anisotropy=8; t.userData={m,o}; return t; }
// волокно: u поперёк, v вдоль, 0 тёмное … 1 светлое
function grain(u,v,s){ const wu=u+.018*(F(v*1.6,u*4,s)-.5)*2, xc=.05*(N(v*.35,s,s+7)-.5), q=Math.sqrt((wu-xc)*(wu-xc)*9+Math.pow(v*.16+.05,2)*.35);
  const ring=.5+.5*Math.sin(q*95+F(wu*20,v*.9,s+3)*4.2), fib=F(wu*430,v*5,s+5,2), wide=F(wu*11,v*.45,s+9), pore=N(wu*800,v*20,s+11)>.84?-.09:0; return cl(.20+.15*ring+.20*fib+.55*(wide-.18)+pore); }
export function veneer(dark,mid,light,{m=[.9,2.1],o=[-.45,0],leaf=.225,px=[720,1440],seed=3}={}){ const a=hex(dark),b=hex(mid),c=hex(light);
  return paint(...px,m,(u,v)=>{ const k=Math.floor(u/leaf); let x=u-k*leaf; if(k&1) x=leaf-x; const g=cl(grain(x-leaf*.12,v,seed+(k>>1)*13)+(H(k,1,seed)-.5)*.08), t=g<.5?g*2:g*2-1, p=g<.5?a:b, q=g<.5?b:c; return [mix(p[0],q[0],t),mix(p[1],q[1],t),mix(p[2],q[2],t)]; },o); }
// паркет «французская ёлка»
export function chevron(dark,light,{m=[1.44,1.44],o=[0,0],col=.36,w=.09,px=1024,seed=5}={}){ const a=hex(dark), b=hex(light), n=Math.round(m[1]/w);
  const t=paint(px,px,m,(u,v)=>{ const c=Math.floor(u/col), x=u-c*col, y=v+(c&1?x:col-x), i=Math.floor(y/w), f=y/w-i, id=((i%n)+n)%n, sx=x*1.414+H(c,id,seed)*9, sy=(f*w)/1.414; const g=cl(.32+.45*H(c,id,seed)+.5*(F(sy*170+id*7,sx*3,seed+2)-.5)+.22*(N(sy*620,sx*16,seed+4)-.5));
    const e=Math.min(f,1-f)*w/1.414, s=Math.min(x,col-x), j=e<.0011||s<.0011?.62:1; return [mix(a[0],b[0],g)*j,mix(a[1],b[1],g)*j,mix(a[2],b[2],g)*j]; },o); t.wrapS=t.wrapT=THREE.RepeatWrapping; return t; }
export function plaster(base,{m=[1.6,1.6],o=[0,0],k=.035,px=512,seed=8}={}){ const a=hex(base); return paint(px,px,m,(u,v)=>{ const f=1+k*((F(u*1.7+v*.6,v*1.5-u*.5,seed,5)-.5)*2+(F(u*60+v*20,v*48,seed+5,2)-.5)*.35); return [a[0]*f,a[1]*f,a[2]*f]; },o); }
export function marble(base,vein,{m=[2,1.4],o=[-1,1.05],px=[1280,896],seed=12}={}){ const a=hex(base), b=hex(vein); return paint(...px,m,(u,v)=>{ const x=u*.8+v*1.1, y=v-u*.55, w=F(u*1.5+v*.4,v*1.5,seed,6), l=(p,z)=>Math.pow(1-Math.abs(Math.sin(p)),z); const k=cl(.62*l(x*2.6+w*4.2,26)*F(u*3,v*3,seed+4)*1.7+.22*l(x*5.2+y*.8+w*6.5,34)+.20*(F(u*1.4,v*1.4,seed+9)-.35)); return [mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k)]; },o); }
// вид за окном: небо, дымка, дальние деревья не в фокусе
export function view({m=[1.7,2.0],o=[-.85,.5]}={}){ return paint(340,400,m,(u,v)=>{ const t=v/m[1], hz=.42, far=cl((hz+.05*Math.sin(u*2.3+.6)+.03*Math.sin(u*5.1)-t)/.05+.5), near=cl((.27+.05*Math.sin(u*1.7+2.4)+.02*Math.sin(u*6.3)-t)/.07+.5), k=cl((t-hz)/(1-hz));
  let p=[mix(244,150,k),mix(232,180,k),mix(214,206,k)]; const c=cl((F(u*1.1,v*4.2,40,3)-.52)*2.6)*.5*(1-k*.4); p=[mix(p[0],252,c),mix(p[1],246,c),mix(p[2],238,c)]; const a=[142,158,160], b=[84,102,90]; return p.map((q,i)=>mix(mix(q,a[i],far*.9),b[i],near*.92)); },o); }
// терраса: крупная каменная плита с тонким швом
export function pavers(base,dark,{m=[2.4,1.6],o=[0,0],a=1.2,b=.8,seed=21}={}){ const p=hex(base), q=hex(dark); return paint(1200,800,m,(u,v)=>{ const i=Math.floor(u/a), j=Math.floor(v/b), x=u-i*a, y=v-j*b, s=seed+i*7+j*13; const band=F(x*1.4+s,y*9+F(x*2,y*2,s)*1.6,s,4), pit=N(x*46+s,y*150,s+3)>.86?.12:0, k=cl((band-.3)*.9+pit+(H(i,j,seed)-.5)*.12); const e=Math.min(x,a-x,y,b-y), t=e<.0032?.66:e<.006?.9:1; return [mix(p[0],q[0],k)*t,mix(p[1],q[1],k)*t,mix(p[2],q[2],k)*t]; },o); }
// газон: короткие травинки поверх тёмной основы
export function turf({m=[1.6,1.6],o=[0,0],px=1024,seed=4}={}){ const c=document.createElement('canvas'); c.width=c.height=px; const g=c.getContext('2d'); g.fillStyle='#3f4a37'; g.fillRect(0,0,px,px); g.lineCap='round';
  for(let i=0;i<26000;i++){ const x=H(i,1,seed)*px, y=H(i,2,seed)*px, a=H(i,3,seed)*6.283, l=7+H(i,4,seed)*13, k=H(i,5,seed), z=i/26000; g.strokeStyle=`rgb(${60+z*38+k*22|0},${70+z*38+k*18|0},${50+z*28+k*14|0})`; g.lineWidth=1.1+k*1.1; const dx=Math.cos(a)*l, dy=Math.sin(a)*l; for(const ox of [0,x<22?px:x>px-22?-px:0]) for(const oy of [0,y<22?px:y>px-22?-px:0]){ g.beginPath(); g.moveTo(x+ox,y+oy); g.lineTo(x+ox+dx,y+oy+dy); g.stroke(); if(!ox&&!oy&&x>=22&&x<=px-22&&y>=22&&y<=px-22) break; } }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.userData={m,o}; return t; }
// ковёр с петлевым ворсом
export function rug(base,{m=[.8,.8],o=[0,0],seed=17}={}){ const a=hex(base); return paint(640,640,m,(u,v)=>{ const f=.86+.22*F(u*95,v*95,seed,2)+.07*(F(u*7,v*7,seed+3)-.5); return [a[0]*f,a[1]*f,a[2]*f]; },o); }
