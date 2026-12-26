/* The question list shares the same DOM and save path as the active paper. */
(() => {
  const map = document.querySelector('#paperMap');
  const browse = document.querySelector('#paperBrowse');
  const close = document.querySelector('#paperClose');
  const shade = document.querySelector('.paper-shade');
  const blocked = '.modal-overlay.show,.paused-overlay.show,.submit-premium-modal.show,.loading-modal.show,.jb-modal-bg.is-open,.jb-result-screen.is-open';
  const regions = document.querySelectorAll('.paper-header,.paper-body,.paper-dock');
  function toggle(open) {
    if (open && document.querySelector(blocked)) return;
    map.hidden = shade.hidden = !open;
    regions.forEach(region => { region.inert = open; });
    browse.setAttribute('aria-expanded',String(open));
    if (open) {
      close.focus({preventScroll:true});
      map.querySelector('.current,.is-current')?.scrollIntoView({block:'nearest'});
    } else if (!document.querySelector(blocked)) {
      browse.focus({preventScroll:true});
    }
  }
  browse.onclick = () => toggle(true);
  close.onclick = shade.onclick = () => toggle(false);
  map.addEventListener('click', e => {
    if (e.target.closest('.palette-btn,.jb-qbtn,.next-blank')) toggle(false);
  });
  const observer = new MutationObserver(() => {
    if (!map.hidden && document.querySelector(blocked)) toggle(false);
  });
  document.querySelectorAll('.modal-overlay,.submit-premium-modal,.paused-overlay,.jb-modal-bg,.jb-result-screen,.loading-modal')
    .forEach(el => observer.observe(el,{attributes:true,attributeFilter:['class','style']}));
  document.addEventListener('keydown', e => {
    if (map.hidden) return;
    if (e.key === 'Escape') {e.preventDefault(); toggle(false);}
    if (e.key === 'Tab') {
      const items = map.querySelectorAll('button:not(:disabled)');
      if (e.shiftKey && e.target === items[0]) {e.preventDefault(); items[items.length-1].focus();}
      else if (!e.shiftKey && e.target === items[items.length-1]) {e.preventDefault(); close.focus();}
    }
  },true);
})();
