/* Active covers and the viewport use individual particles, never tiled rain textures. */
(() => {
  const active = new Set();
  const rainThemes = new Set(['rain', 'storm', 'autumn']);
  let background = null;
  const weather = {
    stopAll() { for (const effect of [...active]) effect.stop(); },
    setTheme(theme, speed) {
      background?.stop(); background = null;
      if (rainThemes.has(theme)) background = weather.start(document.body, theme, speed, true);
    },
    refreshBackground() { background?.refresh(); },
    start(host, theme, speed, viewport = false) {
      const canvas = document.createElement('canvas');
      canvas.className = viewport ? 'gs-weather-canvas' : 'gs-rain-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      const splashCanvas=viewport?null:document.createElement('canvas');const splashContext=splashCanvas?.getContext('2d');if(splashCanvas){splashCanvas.className='gs-rain-splash-canvas';splashCanvas.setAttribute('aria-hidden','true');(host.parentElement||host).appendChild(splashCanvas);}
      let width, height;
      const ratio = Math.min(window.devicePixelRatio || 1, viewport ? 1.25 : 1.5);
      const context = canvas.getContext('2d');
      if (!context) {splashCanvas?.remove();return { move() {}, refresh() {}, stop() {} };}
      function resize() {
        const mobile = viewport && typeof matchMedia === 'function' && matchMedia('(max-width: 680px), (pointer: coarse)').matches;
        const bounds = viewport ? (mobile && typeof getComputedStyle === 'function' && getComputedStyle(canvas).position === 'fixed' ? canvas.getBoundingClientRect() : null) : host.getBoundingClientRect();
        const nextWidth = Math.max(1, Math.round(bounds?.width || (viewport ? innerWidth : 1)));
        const nextHeight = Math.max(1, Math.round(bounds?.height || (viewport ? innerHeight : 1)));
        if (mobile && nextWidth === width && nextHeight === height) return false;
        width = nextWidth;
        height = nextHeight;
        canvas.width = width * ratio; canvas.height = height * ratio;
        context.scale(ratio, ratio);
        if(splashContext){splashCanvas.width=width*ratio;splashCanvas.height=Math.min(70,height)*ratio;splashContext.scale(ratio,ratio);}
        return true;
      }
      host.appendChild(canvas); resize();
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const count = viewport ? Math.round(Math.min(theme === 'storm' ? 480 : 350, Math.max(65, width * height / (theme === 'storm' ? 3000 : theme === 'autumn' ? 11000 : 7000)))) : theme === 'storm' ? 140 : theme === 'autumn' ? 42 : 62;
      const velocity = viewport ? (theme === 'storm' ? 510 : theme === 'autumn' ? 300 : 360) : theme === 'storm' ? 320 : theme === 'autumn' ? 175 : 230;
      const wind = theme === 'storm' ? -105 : theme === 'autumn' ? -36 : -62;
      const drops = Array.from({ length: count }, () => ({ x: Math.random() * width, y: Math.random() * height, vx: 0, depth: .55 + Math.random() * .75, length: viewport ? 10 + Math.random() * 24 : 6 + Math.random() * 11, alpha: viewport ? .06 + Math.random() * .2 : .15 + Math.random() * .4 }));
      const splashes = [];
      const leaves = viewport && theme === 'autumn' ? Array.from({length:Math.max(4,Math.round(width/180))},()=>({x:Math.random()*width,y:Math.random()*height,phase:Math.random()*6.28,size:2+Math.random()*2,velocity:18+Math.random()*18})) : [];
      let elapsed = 0;
      let pointer = null, frame = null, last = null, stopped = false;
      function draw(now) {
        frame = null;
        if (stopped) return;
        if (!host.isConnected) { effect.stop(); return; }
        const rate = motion.matches ? 0 : speed();
        if (rate > 0 && last !== null && now - last < 14) { frame = requestAnimationFrame(draw); return; }
        const dt = Math.min(32, last !== null ? now - last : 16) / 1000 * rate;
        last = now; elapsed += dt; context.clearRect(0, 0, width, height);splashContext?.clearRect(0,0,width,Math.min(70,height));
        for (const drop of drops) {
          const before = drop.y, vy = velocity * drop.depth, vx = wind * drop.depth + drop.vx;
          drop.y += vy * dt; drop.x += vx * dt;
          drop.vx *= Math.max(0, 1 - dt * 1.3);
          if (pointer && Math.abs(drop.x - pointer.x) < 48) {
            const dx = drop.x - pointer.x;
            const canopy = pointer.y - 18 + dx * dx / 180;
            if (before <= canopy && drop.y >= canopy) {
              const side = dx < 0 ? -1 : 1;
              drop.x = pointer.x + side * 49; drop.y = pointer.y - 5;
              drop.vx = side * (95 + Math.random() * 45);
            }
          }
          if (before < height - 3 && drop.y >= height - 3 && dt > 0) {
            splashes.push({x:drop.x,y:height-3,life:viewport ? .22 : .28,size:viewport?2+Math.random()*4:2+Math.random()*2,alpha:drop.alpha*(viewport ? .8 : 1.1),duration:viewport ? .22 : .28});
            drop.y = -drop.length - Math.random()*40; drop.x = Math.random()*width; drop.vx = 0;
          }
          if (drop.y > height + drop.length) { drop.y = -drop.length; drop.x = Math.random() * width; drop.vx = 0; }
          if (drop.x < -40) drop.x = width + 20;
          if (drop.x > width + 40) drop.x = -20;
          if (pointer && drop.y > pointer.y - 6 && drop.y < pointer.y + 100 && Math.abs(drop.x - pointer.x) < 32) continue;
          context.strokeStyle = theme === 'autumn' ? `rgba(243,208,160,${drop.alpha})` : `rgba(172,205,236,${drop.alpha})`;
          context.lineWidth = (viewport ? .65 : .85) * drop.depth;
          // Each streak is drawn along the same vector that advances the drop.
          context.beginPath(); context.moveTo(drop.x, drop.y);
          context.lineTo(drop.x - vx / vy * drop.length, drop.y - drop.length); context.stroke();
        }
        for (let i=splashes.length-1;i>=0;i--) {
          const splash=splashes[i];splash.life-=dt;if(splash.life<=0){splashes.splice(i,1);continue;}
          const size=splash.size*(1-splash.life/splash.duration);
          const ink=splashContext||context,y=splashContext?Math.min(70,height)-8:splash.y;ink.strokeStyle='rgba(192,214,231,'+(splash.alpha*splash.life/splash.duration)+')';ink.lineWidth=.85;
          ink.beginPath();ink.moveTo(splash.x-size,y-size*.6);ink.lineTo(splash.x,y);ink.lineTo(splash.x+size,y-size*.6);ink.stroke();
        }
        for (const leaf of leaves) {
          leaf.y+=leaf.velocity*dt;leaf.x+=(-8+Math.sin(elapsed*.6+leaf.phase)*7)*dt;
          if(leaf.y>height+12){leaf.y=-12;leaf.x=Math.random()*width;}if(leaf.x<-12)leaf.x=width+12;
          context.fillStyle='rgba(190,136,68,.3)';context.beginPath();context.ellipse(leaf.x,leaf.y,leaf.size*.55,leaf.size,leaf.phase+elapsed*.3,0,Math.PI*2);context.fill();
        }
        if (pointer) {
          context.strokeStyle = theme === 'autumn' ? 'rgba(242,198,143,.35)' : 'rgba(192,222,244,.3)';
          context.lineWidth = 1; context.beginPath();
          context.ellipse(pointer.x, pointer.y + 4, 48, 22, 0, Math.PI, Math.PI * 2); context.stroke();
        }
        if (rate > 0) frame = requestAnimationFrame(draw);
      }
      const onResize = () => { if (!resize()) return; last = null; if (frame) { cancelAnimationFrame(frame); frame = null; } effect.refresh(); };
      const effect = {
        get stopped() { return stopped; },
        refresh() { if (!frame && !stopped) draw(performance.now()); },
        move(x, y) { if (!viewport) pointer = { x, y }; effect.refresh(); },
        stop() {
          stopped = true; cancelAnimationFrame(frame); canvas.remove(); splashCanvas?.remove();active.delete(effect);
          if (viewport) window.removeEventListener('resize', onResize);
          motion.removeEventListener?.('change', effect.refresh);
        }
      };
      if (viewport) window.addEventListener('resize', onResize); else active.add(effect);
      motion.addEventListener?.('change', effect.refresh);
      draw(performance.now()); return effect;
    }
  };
  window.GameShelfRain = weather;
})();
