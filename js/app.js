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

  let galleryInit = false;
  let curIdx = 0;
  let cards = [];
  let dots = [];
  let kickTimer = null;
  const stringStage = $('#string-stage');
  const stage = $('#gallery-3d');
  const fairyWrap = $('#fairy-lights');
  const dotsWrap = $('#mem-dots');
  const counterEl = $('#gallery-count');
  const modal = $('#lightbox');
  const modalImg = $('#lightbox img');
  const modalCount = $('#lightbox-count');

  const fmt = (i, n) => `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;

  function buildFairyLights() {
    if (!fairyWrap || fairyWrap.childElementCount) return;
    const count = isTouch ? 11 : 17;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      // Match SVG curve M 0,20 Q 600,94 1200,20 scaled to 110px height
      const ySvg = (1 - t) * (1 - t) * 20 + 2 * (1 - t) * t * 94 + t * t * 20;
      const yPx = (ySvg / 120) * 110 + 4;
      const bulb = document.createElement('span');
      bulb.className = 'fairy-bulb';
      bulb.style.left = (t * 100).toFixed(2) + '%';
      bulb.style.top = yPx.toFixed(1) + 'px';
      bulb.style.setProperty('--dur', (2.4 + (i % 5) * 0.45).toFixed(2) + 's');
      bulb.style.setProperty('--delay', (-(i * 0.37)).toFixed(2) + 's');
      fairyWrap.append(bulb);
    }
  }

  function kickSwing(dir) {
    if (reduceMotion) return;
    clearTimeout(kickTimer);
    cards.forEach((slot, i) => {
      const phys = slot.querySelector('.hang-physics');
      if (!phys) return;
      const mag = (i === curIdx ? 9.5 : 6.5) * -dir;
      phys.style.setProperty('--kick', mag.toFixed(1) + 'deg');
      phys.style.setProperty('--kick-y', (mag * 1.4).toFixed(1) + 'deg');
    });
    kickTimer = setTimeout(() => {
      cards.forEach((slot) => {
        const phys = slot.querySelector('.hang-physics');
        if (!phys) return;
        phys.style.setProperty('--kick', '0deg');
        phys.style.setProperty('--kick-y', '0deg');
      });
    }, 170);
  }

  function initGallery() {
    if (galleryInit) return;
    galleryInit = true;
    buildFairyLights();
    stage.replaceChildren();
    if (dotsWrap) dotsWrap.replaceChildren();

    cards = photos.map((src, i) => {
      const slot = document.createElement('div');
      slot.className = 'hang-slot';

      const phys = document.createElement('div');
      phys.className = 'hang-physics';

      const swing = document.createElement('div');
      swing.className = 'hang-swing';
      swing.style.setProperty('--sway-dur', (4.1 + (i % 5) * 0.42).toFixed(2) + 's');
      swing.style.setProperty('--sway-delay', (-(i * 0.85)).toFixed(2) + 's');
      swing.style.setProperty('--sway-amp', (2.1 + (i % 4) * 0.42).toFixed(2) + 'deg');
      swing.style.setProperty('--sway-y', (4.8 + (i % 3) * 1.6).toFixed(2) + 'deg');

      const pin = document.createElement('div');
      pin.className = 'clothespin';
      pin.setAttribute('aria-hidden', 'true');

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'polaroid';
      card.setAttribute('aria-label', `Anı ${i + 1}`);

      const photoBox = document.createElement('div');
      photoBox.className = 'polaroid-photo';

      const img = document.createElement('img');
      img.src = src;
      img.alt = `Anı ${i + 1}`;
      img.loading = 'lazy';
      img.decoding = 'async';
      photoBox.append(img);

      const foot = document.createElement('div');
      foot.className = 'polaroid-foot';
      foot.innerHTML = `<span>Anı #${String(i + 1).padStart(2, '0')}</span><span class="p-badge">✦ ${site.year}</span>`;

      card.append(photoBox, foot);
      swing.append(pin, card);
      phys.append(swing);
      slot.append(phys);

      card.addEventListener('click', () => {
        if (i === curIdx) {
          openModal(i);
        } else {
          const n = photos.length;
          let diff = i - curIdx;
          if (diff > n / 2) diff -= n;
          if (diff < -n / 2) diff += n;
          curIdx = i;
          updateGallery();
          kickSwing(diff > 0 ? 1 : -1);
        }
      });

      if (!isTouch && !reduceMotion) {
        card.addEventListener('pointermove', (e) => {
          if (i !== curIdx) return;
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5;
          const y = (e.clientY - r.top) / r.height - 0.5;
          card.style.setProperty('--tilt-y', (x * 11).toFixed(2) + 'deg');
          card.style.setProperty('--tilt-x', (-y * 9).toFixed(2) + 'deg');
        });
        card.addEventListener('pointerleave', () => {
          card.style.setProperty('--tilt-y', '0deg');
          card.style.setProperty('--tilt-x', '0deg');
        });
      }

      stage.append(slot);
      return slot;
    });

    if (dotsWrap) {
      dots = photos.map((_, i) => {
        const d = document.createElement('button');
        d.type = 'button';
        d.className = 'mem-dot';
        d.setAttribute('aria-label', `Anı ${i + 1}`);
        d.addEventListener('click', () => {
          if (i === curIdx) return;
          const dir = i > curIdx ? 1 : -1;
          curIdx = i;
          updateGallery();
          kickSwing(dir);
        });
        dotsWrap.append(d);
        return d;
      });
    }

    updateGallery();
  }

  function updateGallery() {
    const n = photos.length;
    if (!n) return;
    counterEl.textContent = fmt(curIdx, n);
    cards.forEach((slot, i) => {
      let diff = i - curIdx;
      if (diff > n / 2) diff -= n;
      if (diff < -n / 2) diff += n;

      if (diff === 0) slot.dataset.pos = '0';
      else if (diff === -1) slot.dataset.pos = '-1';
      else if (diff === 1) slot.dataset.pos = '1';
      else if (diff === -2 && n >= 5) slot.dataset.pos = '-2';
      else if (diff === 2 && n >= 5) slot.dataset.pos = '2';
      else slot.dataset.pos = diff < 0 ? 'hidden-left' : 'hidden-right';
    });
    dots.forEach((d, i) => d.classList.toggle('is-active', i === curIdx));
  }

  function stepGallery(dir) {
    curIdx = (curIdx + dir + photos.length) % photos.length;
    updateGallery();
    kickSwing(dir);
  }

  $('#prev-mem').addEventListener('click', () => stepGallery(-1));
  $('#next-mem').addEventListener('click', () => stepGallery(1));

  // Touch swipe on 3D hanging gallery
  let swipeStart = null;
  (stringStage || stage).addEventListener('touchstart', (e) => {
    swipeStart = e.touches.length === 1 ? e.touches[0] : null;
  }, { passive: true });
  (stringStage || stage).addEventListener('touchend', (e) => {
    if (!swipeStart) return;
    const dx = swipeStart.clientX - e.changedTouches[0].clientX;
    const dy = swipeStart.clientY - e.changedTouches[0].clientY;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepGallery(dx > 0 ? 1 : -1);
    }
    swipeStart = null;
  }, { passive: true });

  // Lightbox modal
  function openModal(i) {
    curIdx = (i + photos.length) % photos.length;
    modalImg.src = photos[curIdx];
    modalImg.alt = `Anı ${curIdx + 1}`;
    modalCount.textContent = fmt(curIdx, photos.length);
    if (!modal.open) {
      modal.showModal();
      Scene3D.setPaused(true);
    }
    updateGallery();
  }

  $('#close-lightbox').addEventListener('click', () => modal.close());
  $('#modal-prev').addEventListener('click', () => openModal(curIdx - 1));
  $('#modal-next').addEventListener('click', () => openModal(curIdx + 1));
  modal.addEventListener('close', () => Scene3D.setPaused(false));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

  // Keyboard navigation
  addEventListener('keydown', (e) => {
    if (activeTabId !== 'anilar') return;
    if (e.key === 'ArrowRight') modal.open ? openModal(curIdx + 1) : stepGallery(1);
    if (e.key === 'ArrowLeft') modal.open ? openModal(curIdx - 1) : stepGallery(-1);
  });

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
  document.addEventListener('visibilitychange',sync27);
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

    if (id === 'anilar') initGallery();
    Scene3D.setTab(id);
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



