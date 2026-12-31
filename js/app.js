(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Apply theme colors from site-config.js
  for (const [k, v] of Object.entries(site.colors || {})) {
    document.documentElement.style.setProperty('--' + k, v);
  }
  document.title = `${site.hero?.titleStart || 'Bizim'} ${site.hero?.titleAccent || ''} ${site.hero?.titleEnd || ''} · ${site.year}`.replace(/\s+/g, ' ').trim();

  // Populate Home hero copy
  const hero = site.hero || {};
  $('#hero-eyebrow').textContent = hero.eyebrow || site.year;
  $('#hero-title').innerHTML = `${hero.titleStart || 'Sen'} <em>${hero.titleAccent || 've'}</em> ${hero.titleEnd || 'Ben'}`;
  $('#hero-lead').textContent = hero.lead || site.subtitle;

  // Populate Anılar header
  $('#anilar-year').textContent = site.year;
  const [firstWord, ...restWords] = (site.title || 'Bizim Anılarımız').split(' ');
  $('#anilar-title').innerHTML = `${firstWord} <em>${restWords.join(' ')}</em>`;
  $('#anilar-sub').textContent = site.subtitle;

  // Build dynamic tab bar from site.tabs
  const tabBar = $('#tab-bar');
  const tabs = site.tabs && site.tabs.length ? site.tabs : [
    { id: 'home', label: 'Başlangıç', icon: '✦' },
    { id: 'anilar', label: 'Anılar', icon: '◈' }
  ];

  const tabButtons = new Map();
  for (const t of tabs) {
    const btn = document.createElement('button');
    btn.className = 'tab-btn';
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.tab = t.id;
    btn.innerHTML = `<span class="tab-ico" aria-hidden="true">${t.icon || '•'}</span><span>${t.label}</span>`;
    btn.addEventListener('click', () => activateTab(t.id, true));
    tabBar.append(btn);
    tabButtons.set(t.id, btn);
  }

  // Quick-jump buttons on Home
  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => activateTab(el.dataset.goto, true));
  });

  // Render Notes tab from site.notes
  const notesGrid = $('#notes-grid');
  if (notesGrid && Array.isArray(site.notes)) {
    for (const note of site.notes) {
      const card = document.createElement('article');
      card.className = 'note-card';
      card.innerHTML = `
        <span class="note-tag">${note.tag || site.year}</span>
        <h3>${note.title || ''}</h3>
        <p>${note.text || ''}</p>
      `;
      notesGrid.append(card);
    }
  }

  // Lightweight desktop-only 3D tilt for glass & note cards + 3D parallax on Home photo backdrop
  const homeBgPlane = $('#home-bg-plane');
  if (homeBgPlane && !reduceMotion) {
    addEventListener('pointermove', (e) => {
      if (activeTabId !== 'home' || e.pointerType !== 'mouse') return;
      const nx = (e.clientX / innerWidth - 0.5) * 2;
      const ny = (e.clientY / innerHeight - 0.5) * 2;
      homeBgPlane.style.setProperty('--bg-ry', (nx * 4.2).toFixed(2) + 'deg');
      homeBgPlane.style.setProperty('--bg-rx', (-ny * 3.2).toFixed(2) + 'deg');
      homeBgPlane.style.setProperty('--bg-tx', (-nx * 16).toFixed(1) + 'px');
      homeBgPlane.style.setProperty('--bg-ty', (-ny * 12).toFixed(1) + 'px');
    }, { passive: true });

    const dz = $('#drag-zone');
    if (dz) {
      let dragBg = false, sx = 0, sy = 0;
      dz.addEventListener('pointerdown', (e) => { dragBg = true; sx = e.clientX; sy = e.clientY; }, { passive: true });
      dz.addEventListener('pointermove', (e) => {
        if (!dragBg || activeTabId !== 'home') return;
        const dx = Math.max(-1, Math.min(1, (e.clientX - sx) / 180));
        const dy = Math.max(-1, Math.min(1, (e.clientY - sy) / 180));
        homeBgPlane.style.setProperty('--bg-ry', (dx * 5.5).toFixed(2) + 'deg');
        homeBgPlane.style.setProperty('--bg-rx', (-dy * 4.0).toFixed(2) + 'deg');
        homeBgPlane.style.setProperty('--bg-tx', (-dx * 18).toFixed(1) + 'px');
        homeBgPlane.style.setProperty('--bg-ty', (-dy * 12).toFixed(1) + 'px');
      }, { passive: true });
      const resetBg = () => {
        dragBg = false;
        homeBgPlane.style.setProperty('--bg-ry', '0deg');
        homeBgPlane.style.setProperty('--bg-rx', '0deg');
        homeBgPlane.style.setProperty('--bg-tx', '0px');
        homeBgPlane.style.setProperty('--bg-ty', '0px');
      };
      dz.addEventListener('pointerup', resetBg, { passive: true });
      dz.addEventListener('pointercancel', resetBg, { passive: true });
    }
  }

  if (!isTouch && !reduceMotion) {
    document.querySelectorAll('.glass-card, .note-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--rx', (-y * 9).toFixed(2) + 'deg');
        card.style.setProperty('--ry', (x * 9).toFixed(2) + 'deg');
      });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }

  // 3D Hanging Fairy-Light Memories Gallery (initialized lazily when Anılar opens)
  const photos = site.photos && site.photos.length
    ? [...new Set(site.photos)]
    : Array.from({ length: 6 }, (_, i) => `assets/demo/${i}.svg`);

  const setAlbum = createAlbum(photos);

  // Tab Router (always starts on 'home' unless hash specifies a valid tab)
  const midnight = Date.parse('2027-01-01T00:00:00+03:00');
  let timer27, request27, unlocked=false;
  function celebrate27(box,clock){
          clock.textContent='Herkes yeni yıla sen yıllarıma seni seviyorum.';
          
          box.classList.add('together');
          if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
            for(let i=0;i<60;i++){
              const spark=document.createElement('i'),angle=i*2.4,r=90+Math.random()*180;
              box.append(spark);
              spark.animate([{opacity:1},{transform:'translate('+Math.cos(angle)*r+'px,'+Math.sin(angle)*r+'px) scale(.2)',opacity:0}],{delay:30,fill:"none",duration:1400+Math.random()*1600,easing:'ease-out'}).onfinish=()=>spark.remove();
            }
          }
  }
  // Temporary local preview
  const scene27=$('.midnight');
  const previewButton=document.createElement('button');
  previewButton.type='button';
  previewButton.className='preview27';
  scene27.append(previewButton);
  let preview,interval27;
  function stopPreview(){
    clearInterval(interval27);
    preview?.remove();
    preview=null;
    previewButton.textContent='▷  Animasyonu test et · 5 sn';
  }
  stopPreview();
  previewButton.onclick=()=>{
    if(preview){stopPreview();return}
    const copy=scene27.cloneNode(true);
    copy.querySelectorAll('button,i').forEach(el=>el.remove());
    copy.classList.remove('together','approach27');
    copy.classList.add('simulation27');
    copy.querySelector('#yarn').id='test-yarn';
    copy.querySelectorAll('use').forEach(el=>el.setAttribute('href','#test-yarn'));
    const clock=copy.querySelector('#clock27');
    clock.removeAttribute('id');
    clock.className='testClock27';
    preview=copy;
    scene27.append(copy);
    previewButton.textContent='Testi kapat';
    const end=performance.now()+5000;
    function play(){
      const left=Math.ceil((end-performance.now())/1000);
      if(left<=1)copy.classList.add('approach27');if(left>0){clock.textContent='Test · 00 : 00 : 0'+left;return}
      clearInterval(interval27);
      celebrate27(copy,clock);
      previewButton.textContent='Gerçek zamana dön';
    }
    interval27=setInterval(play,80);
    play();
  };
  async function sync27(){
    stopPreview();
    clearTimeout(timer27);
    request27?.abort();
    if(activeTabId!=='2026-2027'||document.hidden||unlocked)return;
    const controller=request27=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),2500);
    const clock=$('#clock27');
    let offset=0;
    try{
      const response=await fetch('index.html?time='+Date.now(),{method:'HEAD',cache:'no-store',signal:controller.signal});
      const stamp=Date.parse(response.headers.get('Date'));
      if(response.ok&&Number.isFinite(stamp)&&Math.abs(stamp-Date.now())>2000)offset=stamp-Date.now();
    }catch{/* Offline countdown uses the device clock. */}
    finally{clearTimeout(timeout)}
    if(request27!==controller||document.hidden||activeTabId!=='2026-2027')return;
      const start=performance.now();
      function tick(){
        const elapsed=performance.now()-start;
        const remaining=midnight-Date.now()-offset;
        const seconds=Math.ceil(remaining/1000);
        if(remaining<=1000)scene27.classList.add('approach27');if(remaining<=0){
          unlocked=true;
          stopPreview();
          celebrate27($('.midnight'),clock);
          return;
        }
        if(elapsed>=60000&&remaining>15000){sync27();return}
        clock.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(' : ');
        timer27=setTimeout(tick,Math.min(remaining,remaining%1000||1000));
      }
      tick();
  }
  document.addEventListener('visibilitychange', () => {
    sync27();
    if (window.Kalbimmm) {
      if (document.hidden || activeTabId !== 'kalbimmm') window.Kalbimmm.stop();
      else window.Kalbimmm.start();
    }
  });
  let activeTabId = 'home';
  function activateTab(id, pushHash = false) {
    if (!tabButtons.has(id)) id = 'home';
    activeTabId = id;
    document.body.dataset.tab = id;

    tabButtons.forEach((btn, key) => {
      btn.setAttribute('aria-selected', String(key === id));
    });

    document.querySelectorAll('.panel').forEach((panel) => {
      const match = panel.id === 'panel-' + id;
      panel.classList.toggle('is-active', match);
      panel.hidden = !match;
    });

    setAlbum(id === 'anilar');
    if (pushHash) window.scrollTo(0,0);
    Scene3D.setTab(id);
    Scene3D.setPaused(id === 'kalbimmm');
    if (window.Kalbimmm) {
      if (id === 'kalbimmm') window.Kalbimmm.start();
      else window.Kalbimmm.stop();
    }
    sync27();

    if (pushHash) {
      const targetHash = id === 'home' ? '' : '#' + id;
      history.replaceState(null, '', targetHash || location.pathname);
    }
  }

  // Boot WebGL 3D scene & initial tab
  Scene3D.init($('#bg3d'), $('#drag-zone'));
  const initialHash = location.hash.replace('#', '');
  activateTab(tabButtons.has(initialHash) ? initialHash : 'home', false);

  addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    activateTab(tabButtons.has(h) ? h : 'home', false);
  });
})();



