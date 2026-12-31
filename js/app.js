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

  const envelope = $('#envelope');
  const reader = $('#letter-reader');
  const page = $('#letter-page');
  const line = $('#letter-progress');
  envelope.querySelector('.env-insert').textContent = page.firstElementChild.textContent;
  let openTimer;
  function resetLetter() {
    clearTimeout(openTimer);
    envelope.classList.remove('opened');
    if (reader.open) reader.close();
  }
  function readingProgress() {
    const travel = page.scrollHeight - page.clientHeight;
    const value = travel ? Math.min(1, Math.max(0, page.scrollTop / travel)) : 1;
    line.style.transform = 'scaleX(' + value + ')';
  }
  envelope.addEventListener('click', () => {
    if (envelope.classList.contains('opened')) return;
    envelope.classList.add('opened');
    openTimer = setTimeout(() => {
      if (activeTabId !== 'mektup') return;
      reader.showModal();
      page.scrollTop = 0;
      page.focus({preventScroll:true});
      readingProgress();
      Scene3D.setPaused(true);
    }, reduceMotion ? 0 : 800);
  });
  page.addEventListener('scroll', readingProgress, {passive:true});
  new ResizeObserver(readingProgress).observe(page);
  $('#letter-close').addEventListener('click', () => reader.close());
  reader.addEventListener('close', () => {
    envelope.classList.remove('opened');
    if (activeTabId === 'mektup') {
      Scene3D.setPaused(false);
      envelope.focus({preventScroll:true});
    }
  });

  // Lightweight desktop-only 3D tilt for glass cards + 3D parallax on Home photo backdrop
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
    document.querySelectorAll('.glass-card').forEach((card) => {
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
  async function sync27(){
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
        if(remaining<=0){
          unlocked=true;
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
    if (id !== 'mektup') resetLetter();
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



