/* QR для коробки: версия 3 (29×29), уровень M, до 42 байт. Своя реализация по ISO/IEC 18004, без сторонних сервисов. */
window.IZIQR=(()=>{
const N=29, DATA=44, EC=26;
const EXP=[],LOG=[]; for(let i=0,x=1;i<255;i++){ EXP[i]=x; LOG[x]=i; x<<=1; if(x&256) x^=285; }
const mul=(a,b)=>a&&b?EXP[(LOG[a]+LOG[b])%255]:0;
function ecc(d){ let g=[1]; for(let i=0;i<EC;i++){ const n=Array(g.length+1).fill(0); g.forEach((c,k)=>{ n[k]^=c; n[k+1]^=mul(c,EXP[i]); }); g=n; }
  const r=[...d,...Array(EC).fill(0)]; for(let i=0;i<d.length;i++){ const f=r[i]; if(f) g.forEach((c,k)=>r[i+k]^=mul(c,f)); } return r.slice(d.length); }
const MASK=[(r,c)=>(r+c)%2,(r)=>r%2,(r,c)=>c%3,(r,c)=>(r+c)%3,(r,c)=>((r>>1)+Math.floor(c/3))%2,(r,c)=>r*c%2+r*c%3,(r,c)=>(r*c%2+r*c%3)%2,(r,c)=>((r+c)%2+r*c%3)%2];
function build(cw,m){
  const g=Array.from({length:N},()=>Array(N).fill(null)), put=(r,c,v)=>{ if(r>=0&&c>=0&&r<N&&c<N) g[r][c]=v?1:0; };
  [[0,0],[0,N-7],[N-7,0]].forEach(([y,x])=>{ for(let r=-1;r<8;r++) for(let c=-1;c<8;c++){ const q=Math.max(Math.abs(r-3),Math.abs(c-3)); put(y+r,x+c,q<4&&q!==2); } });
  for(let i=8;i<N-8;i++){ put(6,i,i%2===0); put(i,6,i%2===0); }
  for(let r=-2;r<3;r++) for(let c=-2;c<3;c++) put(22+r,22+c,Math.max(Math.abs(r),Math.abs(c))!==1);
  let f=m, e=f<<10; for(let i=14;i>=10;i--) if(e>>i&1) e^=0x537<<(i-10); f=((f<<10)|e)^0x5412; // уровень M = 00
  for(let i=0;i<15;i++){ const b=f>>i&1; put(i<6?i:i<8?i+1:N-15+i,8,b); put(8,i<8?N-1-i:i<9?7:14-i,b); } put(N-8,8,1);
  let k=0; for(let x=N-1;x>0;x-=2){ if(x===6) x--; const up=((N-1-x)>>1)%2===0; const col=x<6?((N-2-x)>>1)%2===0:up; for(let i=0;i<N;i++){ const r=col?N-1-i:i; for(const c of [x,x-1]) if(g[r][c]===null){ const b=k<cw.length*8?cw[k>>3]>>(7-k%8)&1:0; k++; g[r][c]=b^(MASK[m](r,c)===0?1:0); } } }
  return g; }
function score(g){ let s=0,d=0; for(let a=0;a<2;a++) for(let i=0;i<N;i++){ let run=0,p=-1,l=''; for(let j=0;j<N;j++){ const v=a?g[j][i]:g[i][j]; l+=v; if(v===p){ run++; if(run===5) s+=3; else if(run>5) s++; } else { p=v; run=1; } } s+=40*((l.match(/(?=10111010000)/g)||[]).length+(l.match(/(?=00001011101)/g)||[]).length); }
  for(let r=0;r<N;r++) for(let c=0;c<N;c++){ d+=g[r][c]; if(r<N-1&&c<N-1){ const q=g[r][c]+g[r+1][c]+g[r][c+1]+g[r+1][c+1]; if(q===0||q===4) s+=3; } } return s+10*Math.floor(Math.abs(d/(N*N)-.5)*20); }
function svg(text){ const b=[...new TextEncoder().encode(text)]; if(b.length>42) throw new Error('Адрес длиннее 42 знаков');
  let bits='0100'+b.length.toString(2).padStart(8,'0')+b.map(x=>x.toString(2).padStart(8,'0')).join('')+'0000'; bits=bits.padEnd(Math.ceil(bits.length/8)*8,'0'); const d=bits.match(/.{8}/g).map(x=>parseInt(x,2)); for(let i=0;d.length<DATA;i++) d.push(i%2?17:236);
  const cw=[...d,...ecc(d)], g=[0,1,2,3,4,5,6,7].map(m=>build(cw,m)).sort((a,z)=>score(a)-score(z))[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N+8} ${N+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${g.map((r,y)=>r.map((v,x)=>v?`M${x+4} ${y+4}h1v1h-1z`:'').join('')).join('')}" fill="#000"/></svg>`; }
return {svg};
})();
