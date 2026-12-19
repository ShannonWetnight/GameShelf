/* One background per shelf. Card highlights use the existing clipped ambience layer. */
(() => {
  const circle = Math.PI * 2;
  const strandHeight = 48;
  const seasons = new Set(['winter', 'spring', 'summer']);
  let active;

  function crystal(forked) {
    const path = new Path2D();
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * circle / 6), y = Math.sin(i * circle / 6);
      path.moveTo(0, 0);
      path.lineTo(x, y);
      if (forked) {
        path.moveTo(.8 * x - .24 * y, .8 * y + .24 * x);
        path.lineTo(.53 * x, .53 * y);
        path.lineTo(.8 * x + .24 * y, .8 * y - .24 * x);
      }
    }
    return path;
  }

  const wrapping = ['#db3451', '#168b89', '#8353ad', '#e78832', '#3275bc'];
  const bow = new Path2D('M0 0 C-11 -12 -12 3 0 0 C12 3 11 -12 0 0 M0 0 L-4 4 M0 0 L4 4');
  const drift = new Path2D('M-13 0Q-10 -4 -5 -2Q-2 -1 2 -2Q8 -5 13 0Q7 2 -3 1Z');
  function present(ctx, x, y, size, index, angle = 0, depth = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size / 20, size / 20);
    const top = index % 2 ? -18 : -13;
    ctx.fillStyle = wrapping[index % wrapping.length];
    ctx.fillRect(-10, top, 20, -top);
    ctx.fillStyle = '#340e4144';
    ctx.fillRect(-10, top + 3, 20, 2);
    ctx.fillStyle = ctx.strokeStyle = index % 3 ? '#ffda7a' : '#fff6da';
    ctx.fillRect(-2, top, 4, -top);
    ctx.fillRect(-11, top, 22, 2);
    if (depth) {
      ctx.save();
      ctx.scale(1, depth);
      ctx.fillStyle = '#93bddb';
      ctx.fill(drift);
      ctx.translate(0, -.7);
      ctx.fillStyle = '#eefbff';
      ctx.fill(drift);
      ctx.restore();
    }
    ctx.translate(0, top);
    ctx.lineWidth = 1.6;
    ctx.stroke(bow);
    ctx.restore();
  }

  // A pair at each trace, then Rudolph alone at the front. Mirror the entire team at the sleigh origin.
  const deer = new Path2D('M-12 -4 L-17 -6 -20 -4 -15 0 -10 1 Q-9 10 4 7 L13 4 16 0 10 1 Q6 -2 -5 0 L-10 -9Z');
  const antlers = new Path2D('M-12 -6 Q-12 -15 -5 -17 M-10 -12 L-5 -12 -3 -15 M-9 -14 L-10 -18');
  const sled = new Path2D('M-5 -5 Q2 1 20 -3 L40 -12 37 4 Q25 12 3 7Z');
  function sleigh(ctx, x, y, scale, time, direction) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-direction * scale, scale);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffcf79';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, 8);
    ctx.quadraticCurveTo(-15, 19, 37, 13);
    ctx.moveTo(7, 7); ctx.lineTo(5, 14);
    ctx.moveTo(30, 6); ctx.lineTo(33, 13);
    ctx.stroke();
    function oval(x, y, rx, ry, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, circle);
      ctx.fill();
    }
    oval(29, -11, 12, 11, '#b17945');
    oval(11, -9, 10, 12, '#ed3443');
    oval(9, -21, 8, 9, '#fff7df');
    oval(6, -24, 6, 4, '#ffbc91');
    oval(10, -30, 8, 6, '#f53b47');
    oval(9, -27, 9, 2, '#fff');
    oval(19, -30, 3, 3, '#fff');
    ctx.fillStyle = '#c51e40';
    ctx.fill(sled);
    ctx.stroke(sled);
    ctx.beginPath();
    ctx.moveTo(4, -10);
    ctx.quadraticCurveTo(-100, 13, -218, -6);
    ctx.lineWidth = 1;
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      ctx.save();
      const lead = i === 8, stride = Math.sin(time * 8 + i);
      ctx.translate(-31 - 46 * Math.floor(i / 2) - (i % 2) * 13, (lead ? -4 : i % 2 ? 10 : -12) + stride * 2);
      ctx.fillStyle = ctx.strokeStyle = i % 2 || lead ? '#c67a42' : '#915436';
      ctx.fill(deer);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-6, 5); ctx.lineTo(-14 + stride * 5, 11);
      ctx.moveTo(6, 5); ctx.lineTo(14 - stride * 4, 11);
      ctx.stroke();
      ctx.strokeStyle = '#ffe0a0';
      ctx.lineWidth = 1.5;
      ctx.stroke(antlers);
      oval(-9, 0, 3, 1.6, '#ffd663');
      if (lead) {
        ctx.shadowColor = '#ff1313';
        ctx.shadowBlur = 8;
        oval(-19, -4, 4, 4, '#ff2336');
        oval(-20, -5, 1.5, 1.5, '#ffdfbd');
      }
      ctx.restore();
    }
    ctx.restore();
  }

  const teamScale = width => Math.min(width / 900, 1.55);
  function christmas(ctx, width, height, bulb, star, progress) {
    const size = Math.min(height * .54, width * .68, 560);
    const x = width - size * .39, base = height - size * .07;
    const scale = teamScale(width);
    const slots = [-.32, .17, -.15, .31, .01, -.24, .245, -.073].map((offset, i) => ({
      x: x + offset * size, y: base + (i % 3 - 1) * size * .018,
      size: size * (.074 + (i % 3) * .012)
    }));
    const distance = width + 284 * scale;
    function route(t) {
      const direction = progress.flight.direction;
      const travel = t * distance / 14 - 240 * scale;
      return {direction, x: direction > 0 ? travel : width - travel,
        y: height * .31 + Math.sin(t * 1.4) * height * .038};
    }
    function launch(count) {
      if (progress.flight) return false;
      const direction = progress.direction ? -progress.direction : Math.random() < .5 ? -1 : 1;
      progress.direction = direction;
      // Approaching from the left, release early enough to land before exiting.
      const overTree = ((direction > 0 ? x : width - x) + 240 * scale) * 14 / distance;
      progress.flight = {start: progress.time, direction, drops: Array.from({length: Math.min(count, 3 - progress.landed)}, (_, i) => {
        const at = Math.min(10.8, overTree) + (i - 1) * .42;
        return {at, index: 5 + progress.landed + i};
      })};
      progress.next = progress.clock + 36 + Math.random() * 16;
      return true;
    }
    const tiers = Array.from({length: 7}, (_, i) => {
      const edge = new Path2D(), snow = new Path2D();
      edge.moveTo(0, -24);
      edge.lineTo(-32, 1);
      snow.moveTo(-32, 1);
      for (let j = -32; j < 32; j += 8) {
        const y = 4 - Math.abs(j + 4) / 10;
        edge.quadraticCurveTo(j + 2, y + 5, j + 8, y);
        snow.quadraticCurveTo(j + 3, y + 1, j + 8, y - 3);
      }
      snow.lineTo(0, -24);
      return {edge, snow, spread: .25 + i * .13};
    });
    function draw(time, moving) {
      if (!moving) progress.flight = null;
      if (moving && progress.clock >= progress.next) {
        launch(2 + Math.round(Math.random()));
      }
      ctx.save();
      ctx.translate(x, base - size);
      ctx.scale(size / 100, size / 100);
      ctx.fillStyle = '#653f32';
      ctx.fillRect(-3, 80, 6, 20);
      for (let i = tiers.length - 1; i >= 0; i--) {
        const {edge, snow, spread} = tiers[i];
        ctx.save();
        ctx.translate(0, 18 + i * 11);
        ctx.scale(spread, .65 + .055 * i);
        ctx.fillStyle = '#073539';
        ctx.fill(edge);
        ctx.fillStyle = '#bfe6f4';
        ctx.fill(snow);
        ctx.translate(0, -2);
        ctx.fillStyle = i % 2 ? '#116055' : '#10494a';
        ctx.fill(snow);
        ctx.restore();
        for (let j = -i - 1; j <= i + 1; j++) {
          const u = j / (i + 1), bx = u * 24 * spread, by = 16 + i * 11 - u * u * 4;
          bulb(ctx, bx, by, 5, 5 * (j + 8) + (i % 2 ? 3 : 0), time);
          if ((j + i) % 2 === 0) {
            ctx.fillStyle = ['#ff4961', '#78effb', '#ffbb43', '#e690e7'][(j + 2 * i + 4) % 4];
            ctx.beginPath(); ctx.arc(bx, by + 3, 1.65, 0, circle); ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.fillRect(bx - .85, by + 2, .7, .7);
          }
        }
      }
      bulb(ctx, 0, 2, 15, 0, time);
      ctx.translate(0, 2);
      ctx.fillStyle = '#ffec91';
      ctx.fill(star);
      ctx.restore();
      const {flight, landed} = progress;
      for (let i = 0; i < 5 + landed; i++) {
        const p = slots[i];
        present(ctx, p.x, p.y, p.size, i);
      }
      if (!flight) return;
      const t = progress.time - flight.start;
      for (const {at, index} of flight.drops) {
        if (index < 5 + landed || t < at) continue;
        const from = route(at);
        const slot = slots[index], f = Math.min(1, (t - at) / 2.4);
        // Contact comes just above the final slot. Ease into the powder
        // over the next quarter second, growing the lip over the wrapping.
        const sink = 1 - (1 - Math.max(0, Math.min(1, (t - at - 2.4) / .25))) ** 3;
        const contact = slot.y - slot.size * .16;
        present(ctx, from.x + (slot.x - from.x) * f,
          from.y + (contact - from.y) * f * f + slot.size * .16 * sink,
          slot.size, index, -flight.direction * circle * f, sink);
        if (sink === 1) progress.landed++;
      }
      if (t >= 14) progress.flight = null;
    }
    // Only the team's transform needs display-rate updates. Keep the
    // stride and the much larger landscape on the existing paint budget.
    function moveTeam(team, repaint) {
      if (!progress.flight) {
        if (team.isConnected) team.remove();
        return;
      }
      const t = progress.time - progress.flight.start;
      const {x, y, direction} = route(t);
      const origin = direction > 0 ? 50 : 250;
      if (repaint || !team.isConnected) {
        const ink = team.getContext('2d');
        ink.clearRect(0, 0, team.width, team.height);
        const ratio = team.width / 300;
        sleigh(ink, origin * ratio, 42 * ratio, ratio, t, direction);
        if (!team.isConnected) ctx.canvas.after(team);
      }
      // Relative to the team's box so root UI zoom scales both canvases together.
      const left = (x / scale - origin) / 300, top = (y / scale - 42) / 80;
      team.style.transform = `translate3d(${left * 100}%,${top * 100}%,0)`;
    }
    return {draw, launch, moveTeam, state() {
      const {flight, landed} = progress;
      return {tree: {x, base, size}, gifts: slots.slice(0, 5 + landed).map(p => ({...p})),
        santa: flight && {...route(progress.time - flight.start), width: 284 * scale, reindeer: 9, rudolph: true},
        falling: flight?.drops.filter(d => d.index >= 5 + landed && progress.time >= flight.start + d.at).length || 0};
    }};
  }


  // All distances in the tree drawing are relative to a 100-unit spruce. Reuse
  // the paths and lamp gradients across trees, frames and motion changes.
  function winterScene(ctx, width, height, ratio, strand, progress) {
    const depth = Math.min(225, height * .21, 80 + width * .145);
    const tallest = Math.min(width * .31, depth);
    const branch = new Path2D('M0 0 Q-8 16 -30 26 L-23 26 L-33 31 Q-21 33 -13 30 L-16 33 Q-5 32 0 29 Q9 34 19 32 L15 30 Q27 33 33 30 L23 26 L30 26 Q10 16 0 0Z');
    const dust = new Path2D('M0 0 Q-8 16 -30 26 Q-23 28 -16 24 Q-13 27 -7 22 L0 18 Q6 25 13 23 Q20 28 30 26 Q10 16 0 0Z');
    const shade = new Path2D('M0 0 Q10 16 30 26 Q16 24 10 19 L12 22 Q3 18 0 13Z');
    const star = new Path2D('M0 -6 L1.5 -2 6 -2 2.5 1 3.6 5 0 2.8 -3.6 5 -2.5 1 -6 -2 -1.5 -2Z');
    const lamps = ['#ffce55', '#ff6251', '#83fff4', '#ffac41', '#ff8fb3'].map(color => {
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      halo.addColorStop(0, '#fffde4');
      halo.addColorStop(.15, color);
      halo.addColorStop(.28, color + '80');
      halo.addColorStop(1, color + '00');
      return halo;
    });

    function bulb(ink, x, y, radius, index, time) {
      const pulse = .5 + .5 * Math.sin(time * (1.3 + index % 4 * .32) + index * 2.4);
      const size = radius * (.75 + .35 * pulse);
      ink.save();
      ink.translate(x, y);
      ink.scale(size, size);
      ink.globalAlpha = .6 + pulse * .4;
      ink.fillStyle = lamps[index % lamps.length];
      ink.fillRect(-1, -1, 2, 2);
      ink.restore();
    }

    // The strand is clipped to its own shallow strip astride the sticky
    // header border. The existing search highlight remains visible underneath.
    function divider(time) {
      const spans = Math.max(2, Math.round(width / 260));
      const length = width / spans;
      const count = Math.max(4, Math.round(length / 37));
      const sag = width <= 820 ? 7 : 10;
      const top = strandHeight / 2;
      strand.clearRect(0, 0, width, strandHeight);
      for (let i = 0; i < spans; i++) {
        const left = length * i;
        strand.beginPath();
        strand.moveTo(left, top);
        strand.quadraticCurveTo(left + length / 2, top + 2 * sag, left + length, top);
        strand.strokeStyle = '#061e27';
        strand.lineWidth = 4.4;
        strand.stroke();
        strand.strokeStyle = '#57998a';
        strand.lineWidth = 2.6;
        strand.stroke();
        strand.fillStyle = '#183e40';
        for (let j = 0; j < count; j++) {
          const t = (j + .5) / count, x = left + length * t, y = top + 4 * sag * t * (1 - t);
          strand.fillRect(x - 2, y, 4, 4);
          bulb(strand, x, y + 4.5, width <= 820 ? 10 : 11, i * count + j, time);
        }
      }
      // Brass clips sit directly on the divider, including at both viewport edges.
      for (let i = 0; i <= spans; i++) {
        const x = Math.max(3, Math.min(width - 3, length * i));
        strand.fillStyle = '#795332';
        strand.fillRect(x - 3, top - 2, 6, 5);
        strand.fillStyle = '#f3ce88';
        strand.fillRect(x - 2, top - 1, 4, 3);
      }
    }

    // The three strings sag between branch tips. Offset each lamp's pulse so
    // the lights never flash in unison or go completely dark.
    const bulbs = [];
    const strings = new Path2D();
    for (let row = 0; row < 3; row++) {
      const half = 10 + row * 7, y = 29 + row * 20, count = 5 + 2 * row;
      strings.moveTo(-half, y);
      strings.quadraticCurveTo(0, y + 11, half, y - 2);
      for (let i = 0; i < count; i++) {
        const t = (i + .5) / count;
        bulbs.push({x: half * (2 * t - 1), y: y + 22 * t * (1 - t) - 2 * t * t});
      }
    }

    function spruce(ink, x, base, size, lit, time, withBulbs = true) {
      ink.save();
      ink.translate(x, base - size);
      ink.scale(size / 100, size / 100);
      ink.fillStyle = '#183647';
      ink.fillRect(-3, 81, 6, 19);
      for (let i = 4; i >= 0; i--) {
        ink.save();
        ink.translate(0, i * 15);
        ink.scale(.31 + i * .17, .77 + i * .06);
        ink.fillStyle = i % 2 ? '#134657' : '#0c3846';
        ink.fill(branch);
        ink.fillStyle = '#b4dcf5';
        ink.fill(dust);
        ink.fillStyle = '#6695be';
        ink.fill(shade);
        ink.restore();
      }
      if (lit) {
        ink.strokeStyle = '#80603e';
        ink.lineWidth = .85;
        ink.stroke(strings);
        if (withBulbs) {
          const start = Math.round(x);
          bulbs.forEach(({x, y}, i) => bulb(ink, x, y, 8, start + i, time));
        }
        ink.fillStyle = '#ffdf83';
        ink.fill(star);
      }
      ink.restore();
    }

    function spruceBulbs(ink, x, base, size, time) {
      ink.save();
      ink.translate(x, base - size);
      ink.scale(size / 100, size / 100);
      const start = Math.round(x);
      bulbs.forEach(({x, y}, i) => bulb(ink, x, y, 8, start + i, time));
      ink.restore();
    }

    // Build contours once per viewport. The overlapping banks rise independently
    // around fixed tree trunks as the snow settles.
    const span = Math.min(1550, Math.max(540, width));
    const hills = [
      [.81, .16, 2.1, .5, '#7499c0', '#314d78'],
      [.59, .14, 1.7, 3.8, '#a8c9e6', '#527baa'],
      [.36, .12, 2.4, 1.3, '#cdeaff', '#7396c8'],
      [.15, .08, 1.8, 4.5, '#f2fcff', '#a2c9e7']
    ].map(([level, wave, rolls, phase, light, shadow], layer) => {
      const ridge = x => {
        const u = x / span * circle;
        return -depth * (level + wave * Math.cos(u * rolls + phase) + .035 * Math.sin(u * 3.7 + phase));
      };
      const path = new Path2D();
      path.moveTo(-2, 0);
      for (let x = -2; x < width + 6; x += 6) path.lineTo(x, ridge(x));
      path.lineTo(width + 6, 0);
      const wash = ctx.createLinearGradient(0, -depth * (level + wave), 0, -depth * (level - .32));
      wash.addColorStop(0, light);
      wash.addColorStop(1, shadow);
      return {ridge, path, wash, rise: depth * [.25, .19, .12, .06][layer]};
    });

    // Keep the valley open and frame it with small groups of decorated firs.
    const trees = width < 600
      ? [[.07,.55], [.23,.33]]
      : [[.055,.95], [.145,.56], [.31,.4], [.57,.68], [.65,.38]];
    const litTrees = trees.filter(([, scale]) => scale >= .5).map(([at, scale]) => {
      const x = width * at, size = tallest * scale;
      return {x, base: hills[2].ridge(x) + hills[2].rise + size * .02, size};
    });

    function makeLayer() {
      const layer = document.createElement('canvas');
      layer.width = ctx.canvas.width;
      layer.height = ctx.canvas.height;
      const ink = layer.getContext('2d');
      if (!ink) return null;
      ink.scale(ratio, ratio);
      return {canvas: layer, ctx: ink};
    }

    function drawHill(ink, {path, wash}, layer, offset) {
      ink.save();
      ink.translate(0, offset);
      ink.fillStyle = wash;
      ink.fill(path);
      ink.lineWidth = layer < 2 ? 1 : 1.6;
      ink.strokeStyle = layer < 2 ? '#d2eeff80' : '#f6ffffba';
      ink.stroke(path);
      ink.restore();
    }

    // Pre-cache Layer 1 (up to 26 unlit background spruces + Hill 1) once per resize;
    // it translates rigidly with offset while snow settles and is blitted 1:1 once settled.
    const layer1 = makeLayer();
    if (layer1) {
      const ink = layer1.ctx;
      ink.save();
      ink.translate(0, height);
      ink.globalAlpha = .68;
      const count = Math.min(26, Math.max(7, Math.round(width / 84)));
      for (let i = 0; i < count; i++) {
        const x = width * (i + .45 + .28 * Math.sin(i * 2)) / count;
        const size = tallest * (.22 + .23 * Math.sin(i * 3.9) ** 2);
        spruce(ink, x, hills[1].ridge(x) + size * .08, size, false, 0, false);
      }
      ink.globalAlpha = 1;
      drawHill(ink, hills[1], 1, 0);
      ink.restore();
    }

    let settled = null;
    function ensureSettled() {
      if (settled) return settled;
      settled = makeLayer();
      if (!settled) return null;
      const ink = settled.ctx;
      ink.save();
      ink.translate(0, height);
      drawHill(ink, hills[0], 0, 0);
      ink.restore();
      if (layer1) {
        ink.save();
        ink.setTransform(1, 0, 0, 1, 0, 0);
        ink.drawImage(layer1.canvas, 0, 0);
        ink.restore();
      }
      ink.save();
      ink.translate(0, height);
      for (const [at, scale] of trees) {
        const x = width * at, size = tallest * scale;
        spruce(ink, x, hills[2].ridge(x) + hills[2].rise + size * .02, size, scale >= .5, 0, false);
      }
      drawHill(ink, hills[2], 2, 0);
      drawHill(ink, hills[3], 3, 0);
      ink.restore();
      return settled;
    }

    const holiday = christmas(ctx, width, height, bulb, star, progress);
    function paint(time, fullness, moving) {
      if (strand) divider(time);
      if (fullness >= 1 && ensureSettled()) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(settled.canvas, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.translate(0, height);
        for (const tree of litTrees) spruceBulbs(ctx, tree.x, tree.base, tree.size, time);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(0, height);
        hills.forEach((hill, layer) => {
          const offset = hill.rise * (1 - fullness);
          if (layer === 1 && layer1) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, Math.round(offset * ratio));
            ctx.drawImage(layer1.canvas, 0, 0);
            ctx.restore();
            return;
          }
          if (layer === 1) {
            ctx.globalAlpha = .68;
            const count = Math.min(26, Math.max(7, Math.round(width / 84)));
            for (let i = 0; i < count; i++) {
              const x = width * (i + .45 + .28 * Math.sin(i * 2)) / count;
              const size = tallest * (.22 + .23 * Math.sin(i * 3.9) ** 2);
              spruce(ctx, x, hill.ridge(x) + offset + size * .08, size, false, time);
            }
            ctx.globalAlpha = 1;
          }
          if (layer === 2) {
            for (const [at, scale] of trees) {
              const x = width * at, size = tallest * scale;
              spruce(ctx, x, hill.ridge(x) + hill.rise + size * .02, size, scale >= .5, time);
            }
          }
          drawHill(ctx, hill, layer, offset);
        });
        ctx.restore();
      }
      holiday.draw(time, moving);
    }
    function destroy() {
      if (layer1) layer1.canvas.width = layer1.canvas.height = 0;
      if (settled) { settled.canvas.width = settled.canvas.height = 0; settled = null; }
    }
    return {paint, destroy, moveTeam: holiday.moveTeam, launch: holiday.launch, state: holiday.state};
  }

  // Share a bounded set of SVGs across the shelf, including cards built before
  // switching themes. Only the Winter scene installs their background rules.
  function trimImage(width, height, art) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${art}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  function garland(seed) {
    const pick = n => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor(seed / 4294967296 * n);
    };
    const waves = 2 + pick(3), depth = 2 + pick(3);
    const y = x => Math.round(8 - depth * Math.cos(x * waves * circle / 264));
    const greens = ['#176046', '#28865c', '#419669', '#16735a'];
    const jewel = wrapping[pick(wrapping.length)];
    let art = `<defs>
      <g id="fir"><path d="M-10 0L-1 -2 -5 -7 4 -3 2 -6 12 0 2 6 4 3 -5 7 -1 2Z"/>
      <path d="M-8 0H9M-3 -4L2 0 -3 4M3 -3L7 0 3 3" stroke="#abe1a2" stroke-width=".9" fill="none"/></g>
      <g id="berry" fill="#ff3649" stroke="#862034" stroke-width=".8">
      <circle cx="-3" r="3"/><circle cx="3" r="3"/><circle cy="4" r="3"/>
      <path stroke="white" d="M-5 -1h2M1 -1h2M-2 3h2"/></g>
      <g id="ball"><path stroke="#ffe696" stroke-width="3" d="M0 -6V0"/>
      <circle cy="2" r="5" stroke="#ffe394"/><circle cx="-1.6" cy=".4" r="1.4" fill="white"/></g>
      </defs>`;
    const points = [];
    for (let x = 0; x <= 264; x += 6) points.push(`${x},${y(x)}`);
    art += `<polyline points="${points.join(' ')}" fill="none" stroke="#094536" stroke-width="9"/>`;
    for (let x = 0; x <= 264; x += 7 + pick(4)) {
      art += `<use href="#fir" transform="translate(${x} ${y(x)}) rotate(${pick(51) - 25})" fill="${greens[pick(4)]}"/>`;
    }
    for (let x = 14 + pick(16); x < 259; x += 29 + pick(21)) {
      const fill = pick(2) ? jewel : '#f3ae32';
      art += `<use href="#${pick(2) ? 'berry' : 'ball'}" x="${x}" y="${y(x)}" fill="${fill}"/>
        <circle cx="${x + 15}" cy="${y(x + 15)}" r="2" fill="#fff2b2"/>`;
    }
    return trimImage(264, 20, art);
  }

  function winterTrim() {
    const sheet = document.createElement('style');
    const rules = [];
    for (let i = 0; i < 16; i++) {
      const color = ['#ef1237', '#008d50', '#ffb219', '#c71039', '#00a96b'][i % 5];
      const angle = (i % 3 - 1) * 9;
      const knot = trimImage(74, 48, `<defs>
        <linearGradient id="silk" x2="0" y2="1">
          <stop stop-color="#fff0ba"/><stop offset=".17" stop-color="${color}"/>
          <stop offset=".68" stop-color="${color}"/><stop offset="1" stop-color="#430a23" stop-opacity=".76"/>
        </linearGradient>
        <g id="loop" stroke-linejoin="round">
          <path d="M37 18Q29 36 12 37L20 39 18 45Q34 40 39 20" fill="${color}"/>
          <path d="M37 19C20 4 5 -4 5 19Q4 34 37 21Z" fill="url(#silk)"/>
          <path d="M34 20Q6 12 9 23Q12 28 34 20" fill="#39091a" opacity=".44" stroke="none"/>
          <path d="M13 9Q20 8 31 17" fill="none" stroke="white" stroke-opacity=".42" stroke-width="2"/>
        </g></defs>
        <g transform="rotate(${angle} 37 19)" stroke="#ffe39b" stroke-opacity=".65" stroke-width=".9">
          <use href="#loop"/><use href="#loop" transform="translate(74 0) scale(-1 1)"/>
          <rect x="31" y="12" width="12" height="14" rx="5" fill="url(#silk)"/>
        </g>`);
      rules.push(`.gs-evergreen.gs-trim-${i}::before {
        --pine:${garland((i + 1) * 7919)};--return:${36 + i * 3}px;
      }
      .gs-present.gs-trim-${i} {
        --bow:${knot};--silk:${color};--knot:${38 + i * 3}px;--band:${13 + i % 4 * 3}px;
      }`);
    }
    sheet.textContent = rules.join('\n');
    document.head.appendChild(sheet);
    return sheet;
  }

  // Capture before action handlers can stop propagation or replace the card.
  // Static hairlines also work with motion off. Keep only three shelf-wide.
  function frostClicks(host) {
    const marks = [];
    function crack(event) {
      if (!event.detail) return;
      const card = event.target.closest('.gs-grid .gs-card');
      if (!card) return;
      const box = card.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const mark = document.createElement('span');
      mark.className = 'gs-frost-crack';
      mark.setAttribute('aria-hidden', 'true');
      mark.style.setProperty('--x', (event.clientX - box.left) / box.width * 100 + '%');
      mark.style.setProperty('--y', (event.clientY - box.top) / box.height * 100 + '%');
      mark.style.setProperty('--turn', Math.random() + 'turn');
      // Rebuilt cards and their covers can be collected immediately.
      if (marks.length === 3) marks.shift().deref()?.remove();
      marks.push(new WeakRef(mark));
      card.append(mark);
    }
    host.addEventListener('click', crack, true);
    return () => {
      host.removeEventListener('click', crack, true);
      marks.forEach(mark => mark.deref()?.remove());
    };
  }

  function start(theme, speed) {
    const host = document.body;
    const canvas = document.createElement('canvas');
    canvas.className = 'gs-season-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const winter = theme === 'winter', summer = theme === 'summer';
    const team = winter && document.createElement('canvas');
    if (team) {
      team.className = 'gs-winter-team';
      team.setAttribute('aria-hidden', 'true');
      team.width = 600;
      team.height = 160;
    }
    const trim = winter ? winterTrim() : null;
    const clearFrost = winter ? frostClicks(host) : null;
    const progress = winter && {flight: null, clock: 0, time: 0, next: 12, landed: 0};
    const crystals = winter && [crystal(false), crystal(true)];
    const petal = theme === 'spring' && new Path2D('M0 1C-1 .38 -1 -1.45 0 -.73C1 -1.45 1 .38 0 1Z');
    const glow = summer && ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    if (glow) {
      glow.addColorStop(0, '#fffbd5');
      glow.addColorStop(.14, '#ffed87');
      glow.addColorStop(.25, '#ffbe493d');
      glow.addColorStop(1, '#ffb43100');
    }
    const header = winter && host.querySelector('.gs-header');
    const lights = header ? document.createElement('canvas') : null;
    const strand = lights?.getContext('2d');
    if (strand) {
      lights.className = 'gs-winter-strand';
      lights.setAttribute('aria-hidden', 'true');
      header.appendChild(lights);
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const particles = [];
    let width, height, landscape, frame = null, last = null, elapsed = 0;
    const rate = () => motion.matches || host.classList.contains('gs-no-animations') ? 0 : speed();

    function resize() {
      width = innerWidth;
      height = innerHeight;
      // Limit the backing store to about four megapixels, including on 4K displays.
      const ratio = Math.min(window.devicePixelRatio || 1, 1.25, Math.sqrt(4000000 / (width * (height + (strand ? strandHeight : 0)))));
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.scale(ratio, ratio);
      if (strand) {
        lights.width = canvas.width;
        lights.height = strandHeight * ratio;
        strand.scale(ratio, ratio);
      }
      if (winter) {
        landscape?.destroy?.();
        landscape = winterScene(ctx, width, height, ratio, strand, progress);
        const scale = teamScale(width);
        team.style.width = 300 * scale / width * 100 + '%';
        team.style.height = 80 * scale / height * 100 + '%';
      }
      const count = Math.round(winter ? Math.min(260, Math.max(48, width * height / 6800))
                                     : Math.min(68, Math.max(16, width * height / 27000)));
      while (particles.length < count) {
        particles.push({x: Math.random(), y: Math.random(), depth: Math.random(), phase: Math.random() * circle});
      }
      particles.length = count;
      refresh();
    }

    function paint(moving) {
      ctx.clearRect(0, 0, width, height);
      if (winter) landscape.paint(elapsed, moving ? Math.min(1, elapsed / 45) : 1, moving);
      for (const p of particles) {
        const phase = p.phase + elapsed * (.45 + p.depth * .55);
        const drift = (summer ? 4 : 8 + p.depth * 12) * elapsed + Math.sin(phase) * 18;
        const fall = summer ? 7 : winter ? 21 + p.depth * 42 : 15 + p.depth * 18;
        const x = (p.x * (width + 32) + drift + 32) % (width + 32) - 16;
        const y = (p.y * (height + 32) + elapsed * fall) % (height + 32) - 16;
        ctx.save();
        ctx.translate(x, summer ? height - y + 6 * Math.sin(phase) : y);
        ctx.globalAlpha = .2 + p.depth * .48;
        if (summer) {
          const pulse = .5 + .5 * Math.sin(phase * 2);
          const radius = 6 + 8 * p.depth;
          ctx.scale(radius, radius);
          ctx.globalAlpha = .16 + .7 * pulse;
          ctx.fillStyle = glow;
          ctx.fillRect(-1, -1, 2, 2);
        } else if (petal) {
          const radius = 3 + p.depth * 4;
          ctx.rotate(phase);
          ctx.scale(radius * (.65 + .35 * Math.cos(phase * 1.7)), radius);
          ctx.fillStyle = p.phase < Math.PI ? '#ffb2cd' : '#ffebdc';
          ctx.fill(petal);
        } else if (p.depth > .8) {
          const radius = 3.5 + (p.depth - .8) * 24;
          ctx.rotate(phase * .45);
          ctx.scale(radius, radius);
          ctx.lineWidth = 1 / radius;
          ctx.strokeStyle = '#e7fbff';
          ctx.stroke(p.depth > .9 ? crystals[1] : crystals[0]);
        } else {
          ctx.fillStyle = '#d4f3ff';
          ctx.beginPath();
          ctx.arc(0, 0, .6 + p.depth * 1.8, 0, circle);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    let lastFlightFrame = null, lastTeamMove = null;
    function tick(now) {
      frame = null;
      const multiplier = rate();
      // Bound both redraw cost on high-refresh displays and jumps after backgrounding.
      const repaint = !multiplier || last === null || now - last >= 32;
      const moveTeam = repaint || lastTeamMove === null || now - lastTeamMove >= 8;
      if (winter && multiplier) {
        const dt = Math.max(0, now - (lastFlightFrame ?? now)) / 1000;
        progress.time += Math.min(.25, dt) * Math.max(.5, multiplier);
        lastFlightFrame = now;
      }
      if (repaint) {
        if (last !== null && multiplier) {
          const seconds = Math.max(0, now - last) / 1000;
          elapsed += Math.min(.08, seconds) * multiplier;
          if (winter) {
            // Schedule visits in real seconds, even at the slowest nonzero setting.
            progress.clock += seconds;
          }
        }
        last = now;
        paint(multiplier > 0);
      }
      if (winter && moveTeam) {
        lastTeamMove = now;
        landscape.moveTeam(team, repaint);
      }
      if (multiplier > 0) frame = requestAnimationFrame(tick);
    }
    function refresh() {
      if (frame !== null) cancelAnimationFrame(frame);
      last = lastFlightFrame = lastTeamMove = null;
      tick(performance.now());
    }
    function stop() {
      observer.disconnect();
      landscape?.destroy?.();
      if (team) { team.remove(); team.width = team.height = 0; }
      trim?.remove();
      clearFrost?.();
      if (lights) { lights.remove(); lights.width = lights.height = 0; }
      window.removeEventListener('resize', resize);
      motion.removeEventListener('change', refresh);
      if (frame !== null) cancelAnimationFrame(frame);
      canvas.remove();
      canvas.width = canvas.height = 0;
      active = null;
    }

    host.appendChild(canvas);
    // A paused canvas has no next frame on which to notice a removed host.
    const observer = new MutationObserver(() => {
      if (!host.isConnected || canvas.parentNode !== host || (strand && !lights.isConnected)) stop();
      else if ((rate() > 0) !== (frame !== null)) refresh();
    });
    if (strand) observer.observe(header, {childList: true});
    observer.observe(document.documentElement, {childList: true});
    observer.observe(host, {childList: true, attributeFilter: ['class']});
    motion.addEventListener('change', refresh);
    window.addEventListener('resize', resize);
    resize();
    return {stop, refresh, rate,
      trigger: () => winter && rate() > 0 && landscape.launch(3),
      state: () => landscape?.state()
    };
  }

  window.GameShelfSeasons = {
    supports: theme => seasons.has(theme),
    // Stable pseudo-random selection survives sorting, filtering and rebuilding the grid.
    decorateCard(card, id) {
      let hash = 0;
      for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) | 0;
      const style = ['gs-evergreen', 'gs-gingerbread', 'gs-present', null][hash & 3];
      if (!style) return;
      // Mix sequential IDs before selecting placement and artwork.
      const variant = Math.imul(hash ^ (hash >>> 16), 0x9e3779b1) >>> 27;
      card.classList.add(style, variant & 16 ? 'gs-winter-left' : 'gs-winter-right', 'gs-trim-' + (variant & 15));
    },
    triggerSantaFlyby() { return active?.trigger() ?? false; },
    get winterState() { return active?.state() ?? null; },
    get moving() { return active?.rate() > 0; },
    refresh() { active?.refresh(); },
    setTheme(theme, speed) {
      active?.stop();
      if (seasons.has(theme)) active = start(theme, speed);
    }
  };
})();
