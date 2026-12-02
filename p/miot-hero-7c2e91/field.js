/* Поле точек МИОТ: узел, связь, поле. Одна реализация на все варианты.
   DotField(el, {gap, density(u,v)->0..1, nodes:[{u,v,r,c}], links:[[a,b,bend]], linkColor, dotColor}) */
(function(){
const C={violet:[76,52,243],coral:[226,95,51],neutral:[39,38,43],peri:[108,117,218]};
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches;
window.DotField=function(el,o){
  const cv=document.createElement('canvas');el.appendChild(cv);const x=cv.getContext('2d');
  let W,H,dots=[],mx=-1e4,my=-1e4,t0=performance.now(),dpr=Math.min(2,devicePixelRatio||1);
  const rnd=(s=>()=>(s=Math.sin(s*9301+49297)*233280,s-Math.floor(s)))(o.seed||7);
  function build(){
    W=el.clientWidth;H=el.clientHeight;cv.width=W*dpr;cv.height=H*dpr;dots=[];
    const g=(W<600?(o.mgap||o.gap*1.15):o.gap)||15;
    for(let y=g/2;y<H;y+=g)for(let x0=g/2;x0<W;x0+=g){const d=o.density(x0/W,y/H,W,H);if(d<=0)continue;if(rnd()<Math.min(1,d*1.6))dots.push({x:x0,y,a:d,p:rnd()*6.28})}
  }
  const nodes=()=> (typeof o.nodes==='function'?o.nodes(W,H):(o.nodes||[])).slice(0,(W<600&&o.mobileNodes!=null)?o.mobileNodes:99).map(n=>({...n,X:n.u*W,Y:n.v*H}));
  function curve(a,b,bend,k){const mx_=(a.X+b.X)/2,my_=(a.Y+b.Y)/2,dx=b.X-a.X,dy=b.Y-a.Y;const cx=mx_-dy*bend,cy=my_+dx*bend;
    x.beginPath();x.moveTo(a.X,a.Y);const N=40;for(let i=1;i<=Math.round(N*k);i++){const t=i/N,q=1-t;x.lineTo(q*q*a.X+2*q*t*cx+t*t*b.X,q*q*a.Y+2*q*t*cy+t*t*b.Y)}x.stroke()}
  function frame(now){
    const t=(now-t0)/1000;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H);
    const dc=C[o.dotColor||'neutral'];
    for(const d of dots){const dist=Math.hypot(d.x-mx,d.y-my),near=Math.max(0,1-dist/130);
      const br=RM?0:.5+.5*Math.sin(t*.7+d.p);const px=near?(d.x-mx)/dist*near*3:0,py=near?(d.y-my)/dist*near*3:0;
      x.fillStyle=`rgba(${dc},${Math.min(.55,(.08+.22*d.a)+.05*br+near*.25)})`;x.beginPath();x.arc(d.x+px,d.y+py,.9+d.a*.7+near*.6,0,6.283);x.fill()}
    const N=nodes(),k=RM?1:Math.min(1,Math.max(0,(t-.3)/.8));
    x.lineWidth=1;x.strokeStyle=o.linkColor||'rgba(76,52,243,.32)';
    for(const [a,b,bend] of (W<600?(o.links||[]).slice(0,o.mobileLinks??1):(o.links||[])))curve(N[a],N[b],bend||0,k);
    for(const n of N){const c=C[n.c||'violet'],r=n.r||6,pulse=RM?1:1+.06*Math.sin(t*1.1+n.u*7);
      const g=x.createRadialGradient(n.X,n.Y,0,n.X,n.Y,r*5*pulse);g.addColorStop(0,`rgba(${c},.28)`);g.addColorStop(1,`rgba(${c},0)`);
      x.fillStyle=g;x.beginPath();x.arc(n.X,n.Y,r*5*pulse,0,6.283);x.fill();
      x.fillStyle='#fff';x.strokeStyle=`rgba(${c},.9)`;x.lineWidth=1.4;x.beginPath();x.arc(n.X,n.Y,r,0,6.283);x.fill();x.stroke();
      x.fillStyle=`rgba(${c},.95)`;x.beginPath();x.arc(n.X,n.Y,r*.38,0,6.283);x.fill()}
    if(!RM)requestAnimationFrame(frame)}
  const host=o.pointerHost||el.parentElement;
  host.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top});
  host.addEventListener('pointerleave',()=>{mx=my=-1e4});
  addEventListener('resize',()=>{build();if(RM)frame(performance.now())});build();requestAnimationFrame(frame);
};
window.mountSign=function(){const d=document.getElementById('sg');if(d&&window.SIGN){d.setAttribute('d',SIGN.d);d.setAttribute('transform',SIGN.t)}};
})();

window.coverMap=function(img,box,pu,pv){const r=img.getBoundingClientRect(),b=box.getBoundingClientRect();const iw=img.naturalWidth,ih=img.naturalHeight;const fit=getComputedStyle(img).objectFit;let w=r.width,h=r.height,ox=0,oy=0;if(fit==='cover'&&iw){const s=Math.max(r.width/iw,r.height/ih);w=iw*s;h=ih*s;const pos=getComputedStyle(img).objectPosition.split(' ').map(v=>parseFloat(v)/100);ox=(r.width-w)*(pos[0]||.5);oy=(r.height-h)*(pos[1]??.5)}return{u:(r.left-b.left+ox+pu*w)/b.width,v:(r.top-b.top+oy+pv*h)/b.height}};
