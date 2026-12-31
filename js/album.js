// Hanging photo album. A row is a tensioned cord with a damped pendulum at each peg.
function createAlbum(sources, year) {
  const panel = document.querySelector('#panel-anilar');
  const stage = panel.querySelector('#album-lines');
  const night = document.querySelector('#album-night');
  const modal = document.querySelector('#lightbox');
  const full = modal.querySelector('img');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const random = (a,b) => a + Math.random()*(b-a);
  const clamp = (x,a,b) => Math.max(a,Math.min(x,b));
  const two = n => String(n).padStart(2,'0');
  const make = (tag,name) => {
    const node = document.createElement(tag);
    node.className = name;
    return node;
  };
  const photos = sources.map((src,i) => ({
    src, i, ratio:.74, tilt:random(-2,2), depth:random(-6,6), size:random(.93,1.02),
    dy:0, v:0, angle:0, spin:0
  }));
  let rows=[], current=0, active=false, drag=null, ignoreClick=0, raf=0, last=0, width=0;
  let layoutFrame=0;

  function sky() {
    night.style.setProperty('--light-x',random(12,82)+'%');
    night.style.setProperty('--mist','hsla('+random(263,345)+',75%,68%,.32)');
    night.style.setProperty('--shore',Math.random()<.5?'19%':'93%');
    const lights=document.createDocumentFragment();
    for(let i=0;i<(innerWidth<700?26:53);i++){
      const wide=i%6===0;
      const light=make('i',wide?'halo':'');
      const d=wide?random(14,44):random(1,3);
      light.style.cssText='width:'+d+'px;height:'+d+'px;left:'+random(0,100)+'%;top:'+random(0,100)+'%;--phase:'+random(-10,0)+'s;--duration:'+random(4,11)+'s';
      lights.append(light);
    }
    night.replaceChildren(lights);
  }

  function buildPhoto(p) {
    const b=p.button=make('button','memory-print');
    b.type='button';
    b.setAttribute('aria-label','Anı '+(p.i+1)+' / '+photos.length+' · Büyüt');
    b.setAttribute('aria-haspopup','dialog');
    const pivot=make('span','print-pivot'),paper=make('span','print-paper'),pin=make('span','peg');
    pivot.style.cssText='--breeze:'+random(3.2,5.6)+'s;--phase:'+random(-9,0)+'s;--pin:'+random(-6,6)+'deg';
    const windowBox=make('span','print-window');
    const img=p.img=new Image();
    img.alt='Anı '+(p.i+1);
    img.draggable=false;
    img.decoding='async';
    img.onload=()=>{
      const [w,h,angle]=site.album?.sideways?.[p.src]||[];
      p.sideways=img.naturalWidth===w && img.naturalHeight===h;
      p.ratio=p.sideways?h/w:img.naturalWidth/img.naturalHeight;
      p.rotation=p.sideways?angle+'deg':'0deg';
      img.style.rotate=p.rotation;
      scheduleLayout();
    };
    img.src=p.src;
    const mark=make('small','');
    mark.textContent=two(p.i+1)+'  ·  '+year;
    windowBox.append(img);
    paper.append(windowBox,mark);
    pivot.append(paper,pin);
    b.append(pivot);
    b.addEventListener('click',e=>{
      if(!e.detail || performance.now()>ignoreClick) open(p.i);
    });
    b.addEventListener('pointerdown',e=>{
      if(!e.isPrimary || e.button!==0 || motion.matches)return;
      drag={p,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener('pointermove',e=>{
      if(motion.matches)return;
      if(drag?.p===p && drag.id===e.pointerId){
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if(!drag.moved && Math.hypot(dx,dy)<5)return;
        drag.moved=true;
        p.angle=clamp(-dx*.15,-8,8);
        p.dy=clamp(dy*.28,-11,11);
        p.v=p.spin=0;
        wake();
      }else if(!drag && e.pointerType==='mouse'){
        const r=b.getBoundingClientRect();
        b.style.setProperty('--look',((e.clientX-r.left)/r.width-.5)*16+'deg');
        p.spin=clamp(p.spin+clamp(-(e.movementX||0)*.75,-7,7),-45,45);
        wake();
      }
    });
    function release(e){
      if(drag?.id!==e.pointerId)return;
      if(drag.moved)ignoreClick=performance.now()+360;
      drag=null;
      wake();
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,release);
    b.addEventListener('pointerleave',()=>b.style.removeProperty('--look'));
  }

  // The paint layer is only as tall as the wire. Photos stay at original resolution in the DOM.
  function paint(row) {
    const {ctx:c,items,base,sag,bulbs}=row;
    const h=row.h;
    c.clearRect(0,0,width,h);
    const knots=[{x:0,y:base}];
    for(const p of items) {
      const t=p.x/width;
      const y=base+4*t*(1-t)*sag+p.dy;
      const turn=clamp(p.tilt+Math.atan(4*sag*(1-2*t)/width)*19+p.angle,-p.limit,p.limit);
      p.button.style.transform='translate3d('+(p.x-p.w/2).toFixed(2)+'px,'+y.toFixed(2)+'px,0) rotateZ('+turn.toFixed(2)+'deg) rotateY('+(p.depth-p.angle*.65).toFixed(2)+'deg)';
      knots.push({x:p.x,y});
    }
    knots.push({x:width,y:base});
    // A little slack between consecutive loads, with the bulbs on the same quadratic.
    c.beginPath();c.moveTo(0,base);
    const sockets=[];
    for(let j=1;j<knots.length;j++){
      const l=knots[j-1],r=knots[j],span=r.x-l.x;
      const slack=span*.032, mid=(l.y+r.y)/2+slack;
      c.quadraticCurveTo(l.x+span/2,mid,r.x,r.y);
      const inside=j>1 && j<knots.length-1;
      const n=span<180?1:span<310?3:5;
      const gap=inside ? (l.x+items[j-2].w/2+r.x-items[j-1].w/2)/2:0;
      for(let k=0;k<n;k++){
        const pendant=inside && k===(n-1)/2;
        const t=pendant?(gap-l.x)/span:(k+.5)/n;
        sockets.push([l.x+span*t,l.y+(r.y-l.y)*t+2*t*(1-t)*slack,pendant]);
      }
    }
    c.lineCap='round';
    const unit=width<650?.72:1;
    for(const [color,size,pattern] of [['#28111b',5,[]],['#936039',3.8,[]],['#f5c087',2.45,[2,2.4]],['#ffeec7',.75,[]]]){
      c.strokeStyle=color;c.lineWidth=size*unit;c.setLineDash(pattern);c.stroke();
    }
    c.setLineDash([]);
    sockets.forEach(([x,y,pendant],j)=>{
      const length=pendant?bulbs[j%bulbs.length]*1.8+14:bulbs[j%bulbs.length]*unit;
      c.save();c.translate(x,y);c.scale(unit,unit);
      c.fillStyle='#774627';c.fillRect(-.9,0,1.8,length);
      c.translate(0,length);
      const glow=c.createRadialGradient(0,6,0,0,6,30);
      glow.addColorStop(0,'#fff6b8');glow.addColorStop(.14,'#ffc056c9');glow.addColorStop(.46,'#ff93462b');glow.addColorStop(1,'#ff985000');
      c.fillStyle=glow;c.fillRect(-30,-24,60,60);
      c.fillStyle='#8d502b';c.fillRect(-2.2,-2,4.4,5);
      c.fillStyle='#ffd587';c.fillRect(-2,-1,4,1);
      if(pendant){
        // A little faceted, suspended glass star between each pair of prints.
        c.translate(0,9);
        c.shadowBlur=9;c.shadowColor='#ffad41';
        for(let part=0;part<8;part++){
          const a=Math.PI*part/4, b=a+Math.PI/4;
          const r=part%2?3.5:9, s=part%2?9:3.5;
          c.fillStyle=['#fff5b4','#ffc062','#fffde0','#ffda7f'][part%4];
          c.beginPath();c.moveTo(0,0);c.lineTo(r*Math.cos(a),r*Math.sin(a)*1.24);
          c.lineTo(s*Math.cos(b),s*Math.sin(b)*1.24);c.closePath();c.fill();
        }
        c.restore();return;
      }
      c.fillStyle='#fffdcf';c.beginPath();c.ellipse(0,6,3.55,5.4,0,0,Math.PI*2);c.fill();
      c.restore();
    });
  }

  function layout() {
    layoutFrame=0;
    if(!active)return;
    width=stage.clientWidth;
    if(!width)return;
    const columns=width<740?3:4;
    const count=Math.ceil(photos.length/columns);
    // Keep a short last row centred and preserve the original order.
    if(rows.length!==count || rows[0]?.columns!==columns){
      drag=null;
      rows=Array.from({length:count},(_,r)=>{
        const el=make('div','cord-row'),canvas=make('canvas','');
        canvas.setAttribute('aria-hidden','true');
        el.style.setProperty('--drift',(6+r%5*.53)+'s');
        el.style.setProperty('--lag',(-2.2*r)+'s');
        const items=photos.slice(r*columns,(r+1)*columns);
        el.append(canvas,...items.map(p=>p.button));
        return {el,canvas,ctx:canvas.getContext('2d'),columns,items,bulbs:Array.from({length:24},()=>random(3,14))};
      });
      stage.replaceChildren(...rows.map(r=>r.el));
    }
    const mobile=width<740,unit=Math.min(width,mobile?600:1400)/columns;
    const mat=clamp(unit*.046,4.5,12);
    const ratio=Math.min(devicePixelRatio||1,2);
    rows.forEach((row,i)=>{
      row.base=mobile?13:19;
      row.sag=clamp(unit*(i%2?.12:.17),19,53);
      row.h=Math.ceil(row.base+row.sag+70);
      const maxHeight=Math.min(unit*(mobile?1.14:.94),mobile?213:304);
      let bottom=0;
      for(const p of row.items){
        const maxW=unit*(mobile?.735:.73);
        p.w=Math.min(maxW,maxHeight*p.ratio+2*mat)*p.size;
      }
      const occupied=row.items.reduce((sum,p)=>sum+p.w,0);
      const spacing=(unit*row.items.length-occupied)/row.items.length;
      let x=(width-unit*row.items.length)/2+spacing/2;
      for(const p of row.items){
        p.x=x+p.w/2;
        x+=p.w+spacing;
        const height=(p.w-2*mat)/p.ratio;
        p.button.style.width=p.w+'px';
        p.button.style.setProperty('--mat',mat+'px');
        p.button.style.setProperty('--drop',mat*1.35+'px');
        p.stiffness=clamp(11500/height,42,105);
        const photoWidth=p.w-2*mat;
        p.img.parentElement.style.height=height+'px';
        p.img.style.width=(p.sideways?height:photoWidth)+'px';
        p.img.style.height=(p.sideways?photoWidth:height)+'px';
        // Edge clearance limits lateral travel as the sheet swings.
        const margin=Math.min(p.x,width-p.x)-p.w/2;
        p.limit=clamp(Math.atan(Math.max(0,Math.min(margin-4,spacing/2-2))/(height+5*mat))*57-1.6,1,10);
        const t=p.x/width;
        bottom=Math.max(bottom,row.base+4*t*(1-t)*row.sag+height+mat*5);
      }
      row.el.style.height=Math.ceil(bottom+mat*2.7+12)+'px';
      row.canvas.width=Math.round(width*ratio);
      row.canvas.height=Math.round(row.h*ratio);
      row.canvas.style.width=width+'px';
      row.canvas.style.height=row.h+'px';
      row.ctx.setTransform(ratio,0,0,ratio,0,0);
      paint(row);
    });
  }
  function scheduleLayout(){
    if(active && !layoutFrame)layoutFrame=requestAnimationFrame(layout);
  }
  // Neighbouring anchors share tension. A longer print swings more slowly.
  function animate(now){
    raf=0;
    if(!active||document.hidden||modal.open||motion.matches)return;
    if(now-last<30){wake();return}
    const dt=clamp((now-last)/1000,.003,.035);
    last=now;
    let moving=false;
    for(const row of rows){
      const a=row.items;
      if(!a.some(p=>p===drag?.p||p.dy||p.angle||p.v||p.spin))continue;
      a.forEach((p,j)=>{
        if(p===drag?.p)return;
        const tension=(a[j-1]?.dy||0)+(a[j+1]?.dy||0)-2*p.dy;
        p.v+=(48*tension-100*p.dy-13*p.v)*dt;
        const stiffness=p.stiffness;
        p.spin+=(-stiffness*p.angle-5.3*p.spin+16*tension)*dt;
      });
      for(const p of a){
        p.dy=clamp(p.dy+p.v*dt,-12,12);
        p.angle=clamp(p.angle+p.spin*dt,-8,8);
        if(p!==drag?.p){
          if(Math.abs(p.dy)+Math.abs(p.v)+Math.abs(p.angle)+Math.abs(p.spin)<.09){
            p.dy=p.v=p.angle=p.spin=0;
          }else moving=true;
        }
      }
      paint(row);
    }
    if(moving)wake();
  }
  function wake(){
    if(!raf && !motion.matches && !modal.open && active)raf=requestAnimationFrame(animate);
  }
  stage.addEventListener('pointerdown',e=>{
    if(motion.matches||e.target.tagName!=='CANVAS')return;
    const row=rows.find(r=>r.canvas===e.target);
    if(!row)return;
    for(const p of row.items){
      const strength=1/(1+Math.abs(p.x-e.offsetX)/80);
      p.v+=160*strength;
      p.spin+=Math.sign(p.x-e.offsetX)*63*strength;
    }
    wake();
  });
  // A scroll flick gives the nearest cord a small impulse, without intercepting scroll.
  let previousY=0,lastImpulse=0;
  addEventListener('scroll',()=>{
    const dy=scrollY-previousY;
    previousY=scrollY;
    if(!active||modal.open||motion.matches||Math.abs(dy)<8||!rows.length)return;
    const now=performance.now();
    if(now-lastImpulse<220)return;
    lastImpulse=now;
    const n=clamp(Math.floor((scrollY+innerHeight*.42-stage.offsetTop)/Math.max(1,stage.offsetHeight)*rows.length),0,rows.length-1);
    const group=rows[n].items;
    const load=group[dy>0?0:group.length-1];
    load.v+=clamp(dy*1.6,-95,95);
    load.spin+=clamp(-dy*.65,-30,30);
    wake();
  },{passive:true});
  function open(i){
    current=(i+photos.length)%photos.length;
    full.classList.toggle('sideways',Boolean(photos[current].sideways));
    full.style.rotate=photos[current].rotation||'0deg';
    full.src=photos[current].src;
    full.alt='Anı '+(current+1);
    document.querySelector('#lightbox-count').textContent=two(current+1)+' / '+two(photos.length);
    if(!modal.open)modal.showModal();
    if(!motion.matches)full.animate([{opacity:.3,transform:'scale(.94)'},{opacity:1,transform:'scale(1)'}],{duration:280,easing:'ease-out'});
  }
  document.querySelector('#close-lightbox').onclick=()=>modal.close();
  document.querySelector('#modal-prev').onclick=()=>open(current-1);
  document.querySelector('#modal-next').onclick=()=>open(current+1);
  modal.addEventListener('click',e=>{if(e.target===modal||e.target===full.parentElement)modal.close()});
  modal.addEventListener('close',()=>{
    if(!active)return;
    const button=photos[current].button;
    button.focus({preventScroll:true});
    button.scrollIntoView({block:'nearest'});
    wake();
  });
  let swipe;
  modal.addEventListener('touchstart',e=>swipe=e.touches.length===1?e.touches[0]:null,{passive:true});
  modal.addEventListener('touchend',e=>{
    if(!swipe)return;
    const end=e.changedTouches[0],dx=swipe.clientX-end.clientX;
    if(Math.abs(dx)>Math.max(38,Math.abs(swipe.clientY-end.clientY)*1.3))open(current+Math.sign(dx));
    swipe=null;
  },{passive:true});
  addEventListener('keydown',e=>{
    if(!active||!['ArrowRight','ArrowLeft'].includes(e.key))return;
    e.preventDefault();
    const dir=e.key==='ArrowRight'?1:-1;
    if(modal.open)open(current+dir);
    else{
      const focused=photos.findIndex(p=>p.button===document.activeElement);
      current=focused<0?current:(focused+dir+photos.length)%photos.length;
      photos[current].button.focus();
    }
  });
  new ResizeObserver(()=>{if(stage.clientWidth!==width)scheduleLayout()}).observe(stage);
  document.addEventListener('visibilitychange',wake);
  return function setAlbum(visible){
    if(visible===active)return;
    active=visible;
    Scene3D.setPaused(active);
    if(active){
      if(!photos[0].button)photos.forEach(buildPhoto);
      sky();
      layout();
      wake();
    }else{
      if(modal.open)modal.close();
      drag=null;
      night.replaceChildren();
      cancelAnimationFrame(raf);
      raf=0;
    }
  };
}

