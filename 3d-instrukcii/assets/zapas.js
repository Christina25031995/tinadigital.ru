// Запасной путь: 3D не открылось (нет WebGL, старый браузер, обрыв связи) — вместо белого экрана картинки по шагам и PDF.
(function(){
  var me=document.currentScript, v=me&&me.getAttribute('data-pdf')||'', box=null, slow=0;
  function ready(){ return window.__iziReady; }
  function hide(){ if(box){ box.parentNode&&box.parentNode.removeChild(box); box=null; } }
  function show(kind){
    if(!document.body){ document.addEventListener('DOMContentLoaded',function(){ show(kind); }); return; }
    if(kind!=='lost'&&ready()) return; if(box){ if(box.kind!=='slow'||kind==='slow') return; hide(); }
    box=document.createElement('div'); box.kind=kind; box.setAttribute('role','alert');
    box.style.cssText='position:fixed;left:0;right:0;top:0;bottom:0;z-index:200;display:flex;align-items:center;justify-content:center;padding:20px;background:#f3f2ee;color:#17181a;font:400 17px/1.5 Manrope,system-ui,sans-serif;text-align:left';
    var b='display:block;padding:14px 20px;border-radius:12px;font-weight:600;text-decoration:none;text-align:center;margin-top:10px;';
    box.innerHTML='<div style="max-width:380px;width:100%"><b style="display:block;font-size:26px;line-height:1.2;margin-bottom:8px">'+(kind==='slow'?'3D загружается долго':kind==='lost'?'3D остановилось':'3D не\u00a0открылось')+'</b><span>'+(kind==='slow'?'Можно подождать или открыть те\u00a0же шаги с\u00a0картинками.':'Те\u00a0же шаги есть с\u00a0картинками. Для них 3D не\u00a0нужно.')+'</span>'
      +'<a href="shagi/" style="'+b+'background:#111;color:#fff">Открыть шаги с\u00a0картинками</a><a href="instrukciya.pdf?v='+v+'" style="'+b+'border:1px solid #c9cbcc;color:#17181a">Скачать PDF</a>'
      +'<button type="button" style="'+b+'width:100%;border:0;background:none;color:#17181a;font-family:inherit;font-size:inherit;text-decoration:underline;cursor:pointer">'+(kind==='slow'?'Подождать':'Попробовать 3D ещё раз')+'</button></div>';
    box.querySelector('button').onclick=function(){ if(kind==='slow') hide(); else location.reload(); };
    document.body.appendChild(box);
  }
  addEventListener('error',function(e){ var t=e.target; if(t&&t!==window&&t.tagName!=='SCRIPT') return; if(t===window&&/ResizeObserver/.test(e.message||'')) return; show('fail'); },true);
  addEventListener('unhandledrejection',function(){ show('fail'); });
  addEventListener('izi-ready',function(){ clearTimeout(slow); hide(); }); addEventListener('izi-lost',function(){ show('lost'); });
  slow=setTimeout(function(){ show('slow'); },15000);
})();
