/* The question list shares the same DOM and save path as the active paper. */
(() => {
  window.finishPaper = destination => {
    // The receipt owns its entrance. Avoid two overlapping cross-document animations.
    const policy = document.createElement('style');
    policy.textContent = '@view-transition{navigation:none}';
    document.head.append(policy);
    const leave = () => typeof destination === 'function' ? destination() : location.replace(destination);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return leave();
    document.body.classList.add('leaving-paper');
    setTimeout(leave, 205);
  };
  const map = document.querySelector('#paperMap');
  const browse = document.querySelector('#paperBrowse');
  const close = document.querySelector('#paperClose');
  const shade = document.querySelector('.paper-shade');
  const blocked = '.modal-overlay.show,.paused-overlay.show,.submit-premium-modal.show,.loading-modal.show,.jb-modal-bg.is-open,.jb-result-screen.is-open';
  const regions = document.querySelectorAll('.paper-header,.paper-body,.paper-dock');
  const grid = map.querySelector('.palette-buttons,.jb-palette');
  const track = document.createElement('div');
  track.className = 'map-track';
  track.setAttribute('aria-hidden','true');
  track.innerHTML = '<i></i>';
  const key = document.createElement('div');
  key.className = 'map-key';
  key.innerHTML = '<span class="here">Current</span><span class="filled">Answered</span><span>Blank</span>' +
    (grid.id === 'jbPalette' ? '<span class="flag">Flagged</span>' : '');
  grid.before(track,key);
  function toggle(open) {
    if (open && document.querySelector(blocked)) return;
    map.hidden = shade.hidden = !open;
    regions.forEach(region => { region.inert = open; });
    browse.setAttribute('aria-expanded',String(open));
    if (open) {
      const buttons = grid.querySelectorAll('button');
      let answered = 0;
      buttons.forEach(btn => {
        const done = btn.matches('.answered,.is-answered');
        if (done) answered++;
        btn.setAttribute('aria-label', 'Question ' + btn.textContent.trim() + (done ? ', answered' : ', blank') + (btn.matches('.is-flagged') ? ', flagged' : ''));
        btn.setAttribute('aria-current',String(btn.matches('.current,.is-current')));
      });
      const progress = map.querySelector('#jbOverallStat')?.textContent.match(/(\d+)\s*\/\s*(\d+)/);
      const fraction = progress ? +progress[1]/+progress[2] : answered/buttons.length;
      track.firstChild.style.width = '0';
      requestAnimationFrame(() => requestAnimationFrame(() => track.firstChild.style.width = (fraction || 0)*100 + '%'));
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
    if (e.key !== 'Tab') e.stopPropagation();
    if (e.key === 'Escape') {e.preventDefault(); toggle(false);}
    if (e.key === 'Tab') {
      const items = map.querySelectorAll('button:not(:disabled)');
      if (e.shiftKey && e.target === items[0]) {e.preventDefault(); items[items.length-1].focus();}
      else if (!e.shiftKey && e.target === items[items.length-1]) {e.preventDefault(); close.focus();}
    }
  },true);
})();
