/* Меню izi на телефоне: кнопка в шапке открывает лист со входами и страницами. */
(function(){
  "use strict";
  var b = document.querySelector('.top .bg'), m = document.getElementById('mm');
  if (!b || !m) return;
  function set(open){
    m.hidden = !open;
    b.setAttribute('aria-expanded', open);
    b.setAttribute('aria-label', open ? 'Закрыть меню' : 'Меню');
    document.documentElement.classList.toggle('mm-on', open);
  }
  b.addEventListener('click', function(){ set(m.hidden); });
  m.addEventListener('click', function(e){ if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !m.hidden){ set(false); b.focus(); } });
  matchMedia('(min-width:761px)').addEventListener('change', function(){ set(false); });
})();
