/* Сканер QR для кабинета покупателя. Своя реализация (версии 1–4, как у кодов izi), без сторонних сервисов: кадры с камеры не уходят с телефона. */
window.IZISCAN=(()=>{
/* ---------- арифметика и исправление ошибок ---------- */
const EXP=[],LOG=[]; for(let i=0,x=1;i<255;i++){ EXP[i]=x; LOG[x]=i; x<<=1; if(x&256) x^=285; }
const mul=(a,b)=>a&&b?EXP[(LOG[a]+LOG[b])%255]:0, inv=a=>EXP[(255-LOG[a])%255], ev=(p,x)=>p.reduceRight((y,c)=>mul(y,x)^c,0);
function fix(d,ec){
  const S=[]; for(let i=0;i<ec;i++) S.push(d.reduce((y,c)=>mul(y,EXP[i])^c,0)); if(S.every(v=>!v)) return d;
  let C=[1],B=[1],L=0,m=1,b=1;
  for(let n=0;n<ec;n++){ let q=S[n]; for(let i=1;i<=L;i++) q^=mul(C[i]||0,S[n-i]); if(!q){ m++; continue; }
    const T=C.slice(), k=mul(q,inv(b)); for(let i=0;i<B.length;i++) C[i+m]=(C[i+m]||0)^mul(k,B[i]); for(let i=0;i<C.length;i++) C[i]=C[i]||0;
    if(2*L<=n){ L=n+1-L; B=T; b=q; m=1; } else m++; }
  while(C.length>1&&!C[C.length-1]) C.pop(); if(L>ec>>1||C.length-1!==L) return null;
  const O=[]; for(let i=0;i<ec;i++){ let v=0; for(let j=0;j<=Math.min(i,L);j++) v^=mul(S[i-j],C[j]); O.push(v); }
  const D=C.map((c,i)=>i%2?c:0).slice(1), r=d.slice(); let k=0;
  for(let p=0;p<d.length;p++){ const X=EXP[p%255], Xi=inv(X); if(ev(C,Xi)) continue; const z=ev(D,Xi); if(!z) return null; r[d.length-1-p]^=mul(X,mul(ev(O,Xi),inv(z))); k++; }
  if(k!==L) return null; for(let i=0;i<ec;i++) if(r.reduce((y,c)=>mul(y,EXP[i])^c,0)) return null; return r; }
/* [блоков, данных в блоке, исправления в блоке] для уровней L, M, Q, H */
const BL=[,[[1,19,7],[1,16,10],[1,13,13],[1,9,17]],[[1,34,10],[1,28,16],[1,22,22],[1,16,28]],[[1,55,15],[1,44,26],[2,17,18],[2,13,22]],[[1,80,20],[2,32,18],[2,24,26],[4,9,16]]];
const MASK=[(r,c)=>(r+c)%2,(r)=>r%2,(r,c)=>c%3,(r,c)=>(r+c)%3,(r,c)=>((r>>1)+Math.floor(c/3))%2,(r,c)=>r*c%2+r*c%3,(r,c)=>(r*c%2+r*c%3)%2,(r,c)=>((r+c)%2+r*c%3)%2];
const FMT=[]; for(let v=0;v<32;v++){ let e=v<<10; for(let i=14;i>=10;i--) if(e>>i&1) e^=0x537<<(i-10); FMT[v]=((v<<10)|e)^0x5412; }
const bits=n=>{ let k=0; for(;n;n&=n-1) k++; return k; };
function text(d){ let p=0; const get=n=>{ let v=0; for(;n--;p++) v=v<<1|(d[p>>3]>>(7-p%8)&1); return v; }, end=d.length*8, A='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', out=[];
  while(end-p>=4){ const m=get(4); if(!m) break; if(m===7){ get(8); continue; }
    if(m===4){ let n=get(8); if(n*8>end-p) return null; while(n--) out.push(get(8)); }
    else if(m===2){ let n=get(9); for(;n>1;n-=2){ const v=get(11); out.push(A.charCodeAt(v/45|0),A.charCodeAt(v%45)); } if(n) out.push(A.charCodeAt(get(6))); }
    else if(m===1){ let n=get(10); for(;n>0;n-=3){ const k=Math.min(3,n); for(const c of String(get([0,4,7,10][k])).padStart(k,'0')) out.push(c.charCodeAt(0)); } }
    else return null; }
  try{ return new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(out)); }catch(e){ return null; } }
function read(g,v){ const N=17+4*v; let a=0,b=0; for(let i=0;i<15;i++){ a|=g[i<6?i:i<8?i+1:N-15+i][8]<<i; b|=g[8][i<8?N-1-i:i<9?7:14-i]<<i; }
  let best=99,f=0; FMT.forEach((x,i)=>{ const d=Math.min(bits(x^a),bits(x^b)); if(d<best){ best=d; f=i; } }); if(best>3) return null;
  const lv=[1,0,3,2][f>>3], M=MASK[f&7], [nb,nd,ne]=BL[v][lv], al=v>1?N-7:-99, res=(r,c)=>(r<9&&c<9)||(r<9&&c>=N-8)||(r>=N-8&&c<9)||r===6||c===6||(Math.abs(r-al)<3&&Math.abs(c-al)<3);
  const cw=[]; let cur=0,k=0; for(let x=N-1,up=true;x>0;x-=2,up=!up){ if(x===6) x--; for(let i=0;i<N;i++){ const r=up?N-1-i:i; for(const c of [x,x-1]) if(!res(r,c)){ cur=cur<<1|(g[r][c]^(M(r,c)===0?1:0)); if(++k%8===0){ cw.push(cur); cur=0; } } } }
  const out=[]; for(let q=0;q<nb;q++){ const B=[]; for(let i=0;i<nd+ne;i++) B.push(cw[i*nb+q]); const r=fix(B,ne); if(!r) return null; out.push(...r.slice(0,nd)); } return text(out); }
/* ---------- поиск кода на картинке ---------- */
function binar(G,w,h,win,k){ const I=new Float64Array((w+1)*(h+1)), out=new Uint8Array(w*h), R=win>>1;
  for(let y=0;y<h;y++){ let s=0; for(let x=0;x<w;x++){ s+=G[y*w+x]; I[(y+1)*(w+1)+x+1]=I[y*(w+1)+x+1]+s; } }
  for(let y=0;y<h;y++){ const y0=Math.max(0,y-R),y1=Math.min(h,y+R+1); for(let x=0;x<w;x++){ const x0=Math.max(0,x-R),x1=Math.min(w,x+R+1); const m=(I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0])/((y1-y0)*(x1-x0)); out[y*w+x]=G[y*w+x]<m*k?1:0; } } return out; }
const okRun=c=>{ const t=c[0]+c[1]+c[2]+c[3]+c[4]; if(t<7) return 0; const m=t/7, v=m*.62+.4; return Math.abs(c[0]-m)<v&&Math.abs(c[1]-m)<v&&Math.abs(c[2]-3*m)<3*v&&Math.abs(c[3]-m)<v&&Math.abs(c[4]-m)<v?m:0; };
function cross(b,w,h,x,y,dx,dy,max){ const at=(i)=>{ const X=x+dx*i,Y=y+dy*i; return X<0||Y<0||X>=w||Y>=h?-1:b[Y*w+X]; }; if(at(0)!==1) return null; const c=[0,0,0,0,0]; let i=0,j=1;
  while(at(i)===1){ c[2]++; i--; } while(at(i)===0&&c[1]<max){ c[1]++; i--; } while(at(i)===1&&c[0]<max){ c[0]++; i--; }
  const lo=i; while(at(j)===1){ c[2]++; j++; } const mid=j; while(at(j)===0&&c[3]<max){ c[3]++; j++; } while(at(j)===1&&c[4]<max){ c[4]++; j++; }
  const m=okRun(c); return m?{m,o:mid-c[2]/2-.5}:null; }
function finders(b,w,h){ const P=[]; for(let y=0;y<h;y+=1){ const run=[0,0,0,0,0]; let col=0,x=0,n=0; const q=[]; let st=0;
    for(x=0;x<=w;x++){ const v=x<w?b[y*w+x]:-1; if(v===col) n++; else { q.push([col,n,x]); if(q.length>5) q.shift(); if(col===1&&q.length===5){ const c=q.map(z=>z[1]), m=okRun(c); if(m){ const cx=Math.round(x-c[4]-c[3]-c[2]/2-.5), V=cross(b,w,h,cx,y,0,1,m*3); if(V){ const cy=Math.round(y+V.o), H=cross(b,w,h,cx,cy,1,0,m*3); if(H&&V.m/H.m<2&&H.m/V.m<2){ const X=cx+H.o,Y=y+V.o,M=(H.m+V.m)/2, e=P.find(p=>Math.hypot(p.x-X,p.y-Y)<M*2); if(e){ const k=e.n; e.x=(e.x*k+X)/(k+1); e.y=(e.y*k+Y)/(k+1); e.m=(e.m*k+M)/(k+1); e.n++; } else P.push({x:X,y:Y,m:M,n:1}); } } } } col=v; n=1; } } }
  return P.sort((a,z)=>z.n/z.m-a.n/a.m).slice(0,8); }
function homo(S,D){ const A=[]; for(let i=0;i<4;i++){ const [x,y]=S[i],[u,v]=D[i]; A.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]); }
  for(let i=0;i<8;i++){ let p=i; for(let r=i;r<8;r++) if(Math.abs(A[r][i])>Math.abs(A[p][i])) p=r; [A[i],A[p]]=[A[p],A[i]]; if(Math.abs(A[i][i])<1e-9) return null; for(let r=0;r<8;r++) if(r!==i){ const k=A[r][i]/A[i][i]; for(let c=i;c<9;c++) A[r][c]-=k*A[i][c]; } }
  const h=A.map((r,i)=>r[8]/r[i]); return (x,y)=>{ const z=h[6]*x+h[7]*y+1; return [(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z]; }; }
function tryCode(b,w,h,T,X,Y){ const at=(x,y)=>{ x=Math.round(x); y=Math.round(y); return x<0||y<0||x>=w||y>=h?0:b[y*w+x]; };
  const m=(T.m+X.m+Y.m)/3, est=((Math.hypot(X.x-T.x,X.y-T.y)+Math.hypot(Y.x-T.x,Y.y-T.y))/2/m+7-17)/4;
  for(const v of [1,2,3,4].sort((a,z)=>Math.abs(a-est)-Math.abs(z-est)).slice(0,3)){ const N=17+4*v, L=N-7, ux=(X.x-T.x)/L, uy=(X.y-T.y)/L, vx=(Y.x-T.x)/L, vy=(Y.y-T.y)/L, br=[X.x+Y.x-T.x,X.y+Y.y-T.y], C=[];
    const src=[[3.5,3.5],[N-3.5,3.5],[3.5,N-3.5]], dst=[[T.x,T.y],[X.x,X.y],[Y.x,Y.y]];
    if(v>1){ const ax=T.x+(L-3)*(ux+vx), ay=T.y+(L-3)*(uy+vy); for(let p=-5;p<=5;p+=.5) for(let q=-5;q<=5;q+=.5){ const x=ax+p*ux+q*vx, y=ay+p*uy+q*vy; let s=0; for(let r=-2;r<3;r++) for(let c=-2;c<3;c++) s+=at(x+c*ux+r*vx,y+c*uy+r*vy)===(Math.max(Math.abs(r),Math.abs(c))!==1?1:0); if(s>=21) C.push([s-Math.hypot(p,q)*.25,x,y]); }
      C.sort((a,z)=>z[0]-a[0]); }
    const quads=[...C.slice(0,6).map(c=>[[N-6.5,N-6.5],[c[1],c[2]]]),[[N-3.5,N-3.5],br]];
    for(const [s,d] of quads){ const H=homo([...src,s],[...dst,d]); if(!H) continue; const g=[]; for(let r=0;r<N;r++){ const R=[]; for(let c=0;c<N;c++){ let k=0; for(const [dx,dy] of [[0,0],[-.2,0],[.2,0],[0,-.2],[0,.2]]){ const z=H(c+.5+dx,r+.5+dy); k+=at(z[0],z[1]); } R.push(k>2?1:0); } g.push(R); } const t=read(g,v); if(t) return t; } }
  return null; }
function decode(img){ const {data,width:w,height:h}=img, G=new Uint8Array(w*h); for(let i=0;i<G.length;i++) G[i]=(data[i*4]*77+data[i*4+1]*150+data[i*4+2]*29)>>8;
  const s=Math.min(w,h); for(const [win,k] of [[s/6,.88],[s/2,.9],[s/12,.94]]){ const b=binar(G,w,h,win|0,k), F=finders(b,w,h); if(F.length<3) continue;
    const Tr=[]; for(let i=0;i<F.length;i++) for(let j=0;j<F.length;j++) for(let l=j+1;l<F.length;l++){ if(i===j||i===l) continue; const T=F[i],A=F[j],B=F[l], ax=A.x-T.x,ay=A.y-T.y,bx=B.x-T.x,by=B.y-T.y, la=Math.hypot(ax,ay),lb=Math.hypot(bx,by), cs=Math.abs(ax*bx+ay*by)/(la*lb), rt=Math.max(la/lb,lb/la), ms=[T.m,A.m,B.m], mr=Math.max(...ms)/Math.min(...ms); if(cs>.45||rt>1.7||mr>1.9||la<T.m*10) continue; Tr.push([cs+(rt-1)+(mr-1)*.5,T,...(ax*by-ay*bx>0?[A,B]:[B,A])]); }
    Tr.sort((a,z)=>a[0]-z[0]); for(const t of Tr.slice(0,6)){ const r=tryCode(b,w,h,t[1],t[2],t[3]); if(r) return r; } }
  return null; }
/* ---------- камера ---------- */
const grab=(src,sw,sh,max,crop)=>{ const c=document.createElement('canvas'), q=crop?Math.min(sw,sh):0, W=crop?q:sw, H=crop?q:sh, k=Math.min(1,max/Math.max(W,H)); c.width=Math.round(W*k); c.height=Math.round(H*k); const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(src,(sw-W)/2,(sh-H)/2,W,H,0,0,c.width,c.height); return x.getImageData(0,0,c.width,c.height); };
async function photo(file){ const u=URL.createObjectURL(file), i=new Image(); try{ i.src=u; await i.decode(); for(const m of [900,1600,500]){ const t=decode(grab(i,i.naturalWidth,i.naturalHeight,m)); if(t) return t; } return null; } finally{ URL.revokeObjectURL(u); } }
async function start(video,found){ const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:1280}}}); let on=true; const stop=()=>{ on=false; s.getTracks().forEach(t=>t.stop()); video.srcObject=null; };
  video.srcObject=s; await video.play().catch(()=>{}); let n=0;
  const tick=()=>{ if(!on) return; if(video.videoWidth){ const t=decode(grab(video,video.videoWidth,video.videoHeight,n++%3===2?900:600,true)); if(t&&on&&found(t)!==false) return; } setTimeout(tick,90); }; tick(); return stop; }
/* наш ли это код: /q/?12&sn=.., /d/?12, /gril/?sn=.. */
function parse(t){ let u; try{ u=new URL(t); }catch(e){ return null; } if(!/^(www\.)?izi-3d\.ru$/.test(u.hostname)&&u.origin!==location.origin) return null; const sn=(u.searchParams.get('sn')||'').toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,40), m=u.pathname.match(/^\/([a-z0-9-]+)\/$/); if(!m) return null;
  if(m[1]==='q'||m[1]==='d'){ const id=parseInt(u.search.slice(1),10); return id>0?{slug:'id-'+id,serial:sn}:null; } return {slug:m[1],serial:sn}; }
return {decode,photo,start,parse};
})();
