const Roulette = (() => {
  const TAU = Math.PI * 2;
  const COLORS = [['#1B3B2B', '#fff'], ['#fff', '#0E1411'], ['#0E1411', '#fff'], ['#F5F7F6', '#1B3B2B'], ['#234A37', '#fff'], ['#dfe6e2', '#0E1411']];
  const pick = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;

  function create(canvas) {
    const ctx = canvas.getContext('2d'), S = canvas.width, c = S / 2, r = c - 6;
    let teams = [], rot = 0, spinning = false;

    function draw() {
      ctx.clearRect(0, 0, S, S);
      const n = teams.length;
      if (!n) { ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.fillStyle = '#e4eae6'; ctx.fill(); return; }
      const a = TAU / n;
      teams.forEach((t, i) => {
        const [bg, fg] = COLORS[i % COLORS.length];
        ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, r, rot + i * a, rot + (i + 1) * a); ctx.closePath();
        ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = '#0E1411'; ctx.lineWidth = 2; ctx.stroke();
        ctx.save(); ctx.translate(c, c); ctx.rotate(rot + (i + .5) * a);
        ctx.fillStyle = fg; ctx.textAlign = 'right'; ctx.font = '700 ' + Math.round(S / 22) + 'px "Barlow Condensed", sans-serif';
        ctx.fillText(t.short || t.name, r - 16, 8); ctx.restore();
      });
      ctx.beginPath(); ctx.arc(c, c, S / 16, 0, TAU); ctx.fillStyle = '#0E1411'; ctx.fill();
    }

    // Sorteia o time com crypto.getRandomValues e anima a roleta até ele parar sob o ponteiro (topo).
    function spin() {
      return new Promise(res => {
        const n = teams.length;
        if (!n || spinning) return;
        spinning = true;
        const idx = pick(n), a = TAU / n;
        const base = -Math.PI / 2 - (idx + .5 + (Math.random() - .5) * .7) * a;
        const end = base + TAU * Math.ceil((rot + 6 * TAU - base) / TAU);
        const r0 = rot, t0 = performance.now();
        const dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 800 : 5000;
        const step = now => {
          const k = Math.min(1, (now - t0) / dur);
          rot = r0 + (end - r0) * (1 - Math.pow(1 - k, 3));
          draw();
          if (k < 1) requestAnimationFrame(step); else { spinning = false; res(teams[idx]); }
        };
        requestAnimationFrame(step);
      });
    }
    return { setTeams(t) { teams = t; draw(); }, spin };
  }
  return { create };
})();
