(() => {
  const S = () => Store.state, adm = () => Store.isAdmin(), T = () => S().tournament || null;
  const CFG = () => window.CONFIG || {};
  const P = id => S().players.find(p => p.id === id);
  const lbl = id => { const p = P(id); return p ? p.name + (p.nick ? ` (${p.nick})` : '') : '?'; };
  const team = id => (T() && T().draws && T().draws[id]) || '';
  const done = m => m.hs != null && m.as != null;
  const phase = t => t.players.some(id => !t.draws[id]) ? 'draw' : !t.ko.length ? 'groups' : t.champion ? 'done' : 'ko';
  const PHASE = { draw: 'Sorteio', groups: 'Fase de grupos', ko: 'Mata-mata', done: 'Encerrado' };
  const PRE = Store.PRESETS;
  let picked = new Set(), view = null, ctab = null;
  const form = { name: '', mode: '1' };

  // Lista de times do campeonato: a "foto" tirada na criação (para edições novas) ou, em JSON antigo, a do config.js.
  const poolOf = t => t.teamList && t.teamList.length ? t.teamList : Store.dedupe((Array.isArray(CFG().TEAMS) ? CFG().TEAMS : []).map(x => x && x.name));

  /* ---------- lógica ---------- */
  const koWin = m => !done(m) ? null : m.hs > m.as ? 'a' : m.as > m.hs ? 'b' : m.pen || null;
  const slot = (t, s) => { if (!s) return null; if (s.p) return s.p; const m = t.ko.find(x => x.id === (s.w || s.l)), w = m && koWin(m); return w ? slot(t, m[s.l ? (w === 'a' ? 'b' : 'a') : w]) : null; };
  const podium = t => { const f = t.ko.find(m => m.stage === 'F'), x = t.ko.find(m => m.stage === 'T'), w = f && koWin(f); return [w ? slot(t, f[w]) : null, w ? slot(t, f[w === 'a' ? 'b' : 'a']) : null, x ? winner(t, x) : null]; };
  const mk = (id, stage, label, a, b) => ({ id, stage, label, a, b, hs: null, as: null, pen: null });
  const third = () => mk('T3', 'T', '3º lugar', { l: 'S1' }, { l: 'S2' });
  const nextName = () => {
    const n = [...S().pastTournaments.map(p => p.name), ...S().hall.map(h => h.edition), T() && T().name].map(x => /^\s*bagres league(?:\s+(\d+))?\s*$/i.exec(x || '')).filter(Boolean).map(m => +m[1] || 1);
    return n.includes(1) ? 'Bagres league ' + (Math.max(...n) + 1) : 'Bagres league';
  };
  // Posições do jogador: [1º, 2º, 3º].
  const places = id => {
    const first = new Set(), me = lbl(id), is = (i, n) => i != null ? i === id : n === me;
    let second = 0, thd = 0;
    S().hall.filter(h => h.playerId === id).forEach(h => first.add(String(h.id).replace('auto-', '')));
    S().pastTournaments.forEach(p => { if (p.championId === id) first.add(String(p.id)); if (is(p.runnerUpId, p.runnerUp)) second++; if (is(p.thirdId, p.third)) thd++; });
    if (T()) { const x = podium(T()); if (x[0] === id) first.add(String(T().id)); if (x[1] === id) second++; if (x[2] === id) thd++; }
    const player = P(id), awards = player && player.podiumAwards || {};
    second += Math.max(0, Math.floor(Number(awards.second) || 0));
    thd += Math.max(0, Math.floor(Number(awards.third) || 0));
    return [first.size, second, thd];
  };
  let pq = '';
  const winner = (t, m) => { const w = m ? koWin(m) : null; return w ? slot(t, m[w]) : null; };

  function standings(t) {
    const r = {};
    t.players.forEach(id => r[id] = { id, P: 0, J: 0, V: 0, E: 0, D: 0, GP: 0, GC: 0 });
    t.matches.filter(done).forEach(m => {
      const a = r[m.a], b = r[m.b];
      a.J++; b.J++; a.GP += m.hs; a.GC += m.as; b.GP += m.as; b.GC += m.hs;
      if (m.hs > m.as) { a.V++; a.P += 3; b.D++; } else if (m.hs < m.as) { b.V++; b.P += 3; a.D++; } else { a.E++; b.E++; a.P++; b.P++; }
    });
    return Object.values(r).map(x => ({ ...x, SG: x.GP - x.GC }))
      .sort((x, y) => y.P - x.P || y.SG - x.SG || y.GP - x.GP || lbl(x.id).localeCompare(lbl(y.id)));
  }

  // Gols e jogos do campeonato em andamento, calculados dos placares (corrigir placar nunca duplica).
  function live(t, id) {
    let g = 0, j = 0;
    const n = v => Number(v) || 0;
    const add = (a, b, hs, as) => { if (a === id) { g += n(hs); j++; } if (b === id) { g += n(as); j++; } };
    t.matches.filter(done).forEach(m => add(m.a, m.b, m.hs, m.as));
    t.ko.filter(done).forEach(m => add(slot(t, m.a), slot(t, m.b), m.hs, m.as));
    return { g, j };
  }

  function genMatches(t) {
    const m = [], ids = t.players;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) m.push({ id: 'g' + m.length, a: ids[i], b: ids[j], hs: null, as: null });
    if (t.double) { const n = m.length; for (let k = 0; k < n; k++) m.push({ id: 'g' + m.length, a: m[k].b, b: m[k].a, hs: null, as: null }); }
    t.matches = m;
  }

  function genKO(t, n) {
    const st = standings(t).map(x => x.id), sd = i => ({ p: st[i - 1], seed: i });
    const semi = (i, a, b) => mk('S' + i, 'S', 'Semifinal ' + i, a, b);
    const base = n === 4 ? [semi(1, sd(1), sd(4)), semi(2, sd(2), sd(3))]
      : [[1, 8], [4, 5], [3, 6], [2, 7]].map((p, i) => mk('Q' + (i + 1), 'Q', 'Quartas ' + (i + 1), sd(p[0]), sd(p[1]))).concat(semi(1, { w: 'Q1' }, { w: 'Q2' }), semi(2, { w: 'Q3' }, { w: 'Q4' }));
    t.ko = base.concat(mk('F', 'F', 'Final', { w: 'S1' }, { w: 'S2' }), third());
    t.koSize = n; syncChampion(t);
  }

  const resetAfter = (t, id) => t.ko.forEach(x => { if ([x.a.w, x.a.l, x.b.w, x.b.l].includes(id)) { x.hs = x.as = x.pen = null; resetAfter(t, x.id); } });

  // Declara o campeão pela final e mantém a entrada automática no Hall.
  function syncChampion(t) {
    const fin = t.ko.find(m => m.stage === 'F'), w = fin ? winner(t, fin) : null, hid = 'auto-' + t.id;
    const old = S().hall.find(h => h.id === hid);
    S().hall = S().hall.filter(h => h.id !== hid);
    t.champion = w;
    if (w) S().hall.push({ id: hid, auto: true, playerId: w, player: lbl(w), edition: t.name, year: old ? old.year : new Date().getFullYear(), team: t.draws[w] || '', note: old ? old.note : '' });
  }

  function newPlayer(name, nick, foto) {
    const p = { id: Store.uid(), name, nick, foto: foto || '', goals: 0, games: 0 };
    S().players.push(p); Store.save(); return p;
  }

  // Resumo da edição que vai para o histórico (nomes em texto, para não depender de perfis que mudem depois).
  function snapshot(t) {
    const hall = S().hall.find(h => h.id === 'auto-' + t.id), nm = id => id ? lbl(id) : '', tm = id => id ? (t.draws[id] || '') : '';
    return {
      id: t.id, name: t.name, year: hall && hall.year ? hall.year : new Date().getFullYear(), archivedAt: Date.now(),
      double: !!t.double, koSize: t.koSize, preset: t.preset || '',
      championId: t.champion || null, champion: nm(t.champion), championTeam: tm(t.champion),
      runnerUpId: podium(t)[1], runnerUp: nm(podium(t)[1]), thirdId: podium(t)[2], third: nm(podium(t)[2]),
      played: t.matches.filter(done).length, total: t.matches.length,
      table: standings(t).map((x, i) => ({ pos: i + 1, name: nm(x.id), team: tm(x.id), P: x.P, J: x.J, V: x.V, E: x.E, D: x.D, GP: x.GP, GC: x.GC, SG: x.SG })),
      ko: t.ko.map(m => {
        const a = slot(t, m.a), b = slot(t, m.b);
        return { id: m.id, stage: m.stage, label: m.stage === 'F' ? 'Grande Final' : m.label, a: nm(a), ta: tm(a), b: nm(b), tb: tm(b), hs: m.hs, as: m.as, pen: m.pen ? nm(m.pen === 'a' ? a : b) : null };
      })
    };
  }

  // Roleta com redesenho quando a fonte do texto termina de carregar (evita fatias com fonte errada).
  function mkWheel(canvas, teams) {
    const w = Roulette.create(canvas);
    let cur = teams; w.setTeams(cur);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (canvas.isConnected) w.setTeams(cur); });
    return { setTeams(t) { cur = t; w.setTeams(t); }, spin: () => w.spin() };
  }
  // Gira a roleta e SEMPRE responde: com o time sorteado ou com null (roleta vazia, já girando, erro ou demora demais).
  // Assim nenhuma tela fica presa em "girando" esperando uma promessa que nunca termina.
  const spinWith = (wheel, limit = 15000) => new Promise(res => {
    let over = false;
    const end = v => { if (!over) { over = true; clearTimeout(timer); res(v || null); } };
    const timer = setTimeout(() => end(null), limit);
    try { Promise.resolve(wheel.spin()).then(end, () => end(null)); } catch (err) { end(null); }
  });

  /* ---------- editor de roleta (presets Clubes/Seleções + itens editáveis) ----------
     o.data() devolve { preset, lists:{clubes,selecoes} } (objeto que o editor altera), o.save() persiste,
     o.changed() avisa a tela, o.open guarda se a lista está aberta (sobrevive a redesenhos). */
  function listEditor(host, o) {
    const cur = () => { const d = o.data(); return { d, items: d.lists[d.preset] }; };
    const countTxt = () => { const n = cur().items.length; return `${n} ${n === 1 ? 'opção' : 'opções'} na roleta`; };
    const touch = () => { o.save(); o.changed && o.changed(); const c = host.querySelector('.rl-count'); if (c) c.textContent = countTxt(); const s = host.querySelector('.rl-sum'); if (s) s.textContent = '· ' + countTxt(); };
    function paint(focusNew) {
      const { d, items } = cur(), pr = PRE[d.preset];
      host.innerHTML = `<div class="rl"><div class="rl-top"><span class="rl-lbl">Roleta de:</span><div class="rs-tabs" role="tablist" aria-label="Lista da roleta">${Object.keys(PRE).map(k => `<button type="button" role="tab" data-pre="${k}" aria-selected="${k === d.preset}">${PRE[k].label}</button>`).join('')}</div></div>
        <details class="rl-det"${o.open.v ? ' open' : ''}><summary>Editar lista <span class="mut rl-sum">· ${countTxt()}</span></summary>
        <ul class="rl-list">${items.map((n, i) => `<li><input value="${esc(n)}" data-i="${i}" maxlength="40" aria-label="${pr.noun[0].toUpperCase() + pr.noun.slice(1)} ${i + 1}"><button type="button" class="rm" data-rm="${i}" aria-label="Remover ${esc(n)}">×</button></li>`).join('') || `<li class="mut">Lista vazia. Adicione ${pr.noun === 'clube' ? 'clubes' : 'seleções'} abaixo.</li>`}</ul>
        <div class="form"><input class="rl-new" maxlength="40" placeholder="Adicionar ${pr.noun}" aria-label="Adicionar ${pr.noun}" autocomplete="off"><button type="button" class="btn alt rl-add">Adicionar</button></div>
        <p class="err rl-err" aria-live="polite"></p>
        <div class="acts"><button type="button" class="link rl-reset">Restaurar padrão de ${pr.label}</button></div></details>
        <p class="mut rl-count">${countTxt()}</p></div>`;
      const err = host.querySelector('.rl-err'), inp = host.querySelector('.rl-new');
      host.querySelector('.rl-det').ontoggle = e => { o.open.v = e.target.open; };
      host.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { if (d.preset === b.dataset.pre) return; d.preset = b.dataset.pre; touch(); paint(); });
      host.querySelectorAll('input[data-i]').forEach(i => i.onchange = () => {
        const idx = +i.dataset.i, v = i.value.trim().replace(/\s+/g, ' '), k = Store.dedupe([v])[0];
        if (!k) { items.splice(idx, 1); touch(); paint(); return; }
        if (items.some((x, j) => j !== idx && Store.dedupe([x, k]).length === 1)) { items.splice(idx, 1); touch(); paint(); host.querySelector('.rl-err').textContent = `"${k}" já estava na lista, o repetido foi removido.`; return; }
        items[idx] = k; i.value = k; err.textContent = ''; touch();
      });
      host.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { items.splice(+b.dataset.rm, 1); touch(); paint(); });
      const add = () => {
        const v = inp.value.trim().replace(/\s+/g, ' '); if (!v) return;
        if (Store.dedupe(items.concat(v)).length === items.length) { err.textContent = `"${v}" já está na lista.`; return; }
        items.push(v); touch(); paint(true);
      };
      host.querySelector('.rl-add').onclick = add;
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      host.querySelector('.rl-reset').onclick = () => { d.lists[d.preset] = PRE[d.preset].items.slice(); touch(); paint(); };
      if (focusNew) { const n = host.querySelector('.rl-new'); if (n) n.focus(); }
    }
    paint();
  }
  const rlOpen = { off: { v: false }, res: { v: false } };

  /* ---------- Campeonato: criar, acompanhar e arquivar ---------- */
  function renderCreate() {
    const el = $('#criar'), t = T();
    el.hidden = !!t;
    if (t) { el.innerHTML = ''; return; }
    if (!adm()) {
      el.innerHTML = `<h2>Nenhum campeonato em andamento</h2><p class="mut">Quando o admin abrir a próxima edição, a classificação, os jogos e o mata-mata aparecem aqui. Enquanto isso, a aba <a href="#resenha" class="lnk">Resenha</a> está liberada para sorteios entre amigos.</p>`;
      return;
    }
    el.innerHTML = `<div class="cr-head"><span class="cr-k">Próxima edição</span><h2>Criar novo campeonato</h2><p class="mut">Nenhum campeonato em andamento. Escolha os participantes, a lista da roleta e abra a edição.</p></div>
      <div class="form"><label>Nome da edição<input id="tName" value="${esc(form.name || nextName())}"></label>
      <label>Formato<select id="tMode"><option value="1">Turno único</option><option value="2" ${form.mode === '2' ? 'selected' : ''}>Turno e returno</option></select></label></div>
      <fieldset><legend>Participantes (4 a 12)</legend>
      <div class="picks">${S().players.map(p => `<label class="pick"><input type="checkbox" data-pick="${esc(p.id)}" ${picked.has(p.id) ? 'checked' : ''}>${esc(lbl(p.id))}</label>`).join('') || '<p class="mut">Nenhum jogador salvo ainda. Cadastre abaixo.</p>'}</div>
      <div class="form"><input id="npName" placeholder="Novo jogador" aria-label="Nome do novo jogador"><input id="npNick" placeholder="Apelido (opcional)" aria-label="Apelido"><button class="btn alt" id="npAdd" type="button">Cadastrar</button></div></fieldset>
      <fieldset><legend>Roleta de times</legend><p class="mut">Cada participante recebe um time diferente. A lista precisa ter pelo menos tantas opções quanto participantes.</p><div id="rlOff"></div><p class="rl-hint" id="tHint" aria-live="polite"></p></fieldset>
      <button class="btn big" id="tCreate" type="button">Criar campeonato</button><p class="err" id="tErr" aria-live="polite"></p>`;
    const list = () => Store.dedupe(S().roulette.lists[S().roulette.preset]);
    const hint = () => {
      const n = [...picked].filter(P).length, l = list().length, h = $('#tHint');
      h.textContent = `${n} participante${n === 1 ? '' : 's'} · ${l} ${l === 1 ? 'opção' : 'opções'} na roleta de ${PRE[S().roulette.preset].label}`;
      h.classList.toggle('bad', l < n);
    };
    listEditor($('#rlOff'), { data: () => S().roulette, save: () => Store.save(), changed: hint, open: rlOpen.off });
    hint();
    $('#tName').oninput = e => { form.name = e.target.value; };
    $('#tMode').onchange = e => { form.mode = e.target.value; };
    el.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); hint(); });
    $('#npAdd').onclick = () => { const n = $('#npName').value.trim(); if (n) { picked.add(newPlayer(n, $('#npNick').value.trim()).id); render(); } };
    $('#tCreate').onclick = () => {
      const ids = [...picked].filter(P), l = list(), pre = S().roulette.preset;
      if (ids.length < 4 || ids.length > 12) { $('#tErr').textContent = 'Escolha entre 4 e 12 participantes para montar o mata-mata.'; return; }
      if (l.length < ids.length) { $('#tErr').textContent = `A roleta de ${PRE[pre].label} tem ${l.length} ${l.length === 1 ? 'opção' : 'opções'} e há ${ids.length} participantes. Adicione mais opções para que ninguém repita time.`; return; }
      S().tournament = { id: Store.uid(), name: $('#tName').value.trim() || nextName(), double: $('#tMode').value === '2', players: ids, draws: {}, teamList: l, preset: pre, matches: [], ko: [], koSize: 0, champion: null };
      picked = new Set(); form.name = ''; form.mode = '1';
      Store.setUi('open', true); ctab = 'grupos'; Store.setUi('ctab', ctab);
      Store.save(); render();
    };
  }

  // "Encerrar e arquivar": guarda o resumo no histórico, soma gols/jogos aos perfis e libera a próxima edição.
  function archive(t) {
    const hint = t.champion ? 'O campeão continua no Hall.' : 'Ainda não há campeão: a edição fica no histórico sem campeão.';
    const open3 = t.ko.some(m => m.stage === 'T') && !podium(t)[2] ? ' A disputa de 3º lugar ainda não foi decidida.' : '';
    if (!confirm(`Encerrar e arquivar "${t.name}"? A edição vai para Campeonatos passados, gols e jogos serão somados aos perfis e você poderá criar a próxima. ${hint}${open3}`)) return;
    syncChampion(t);
    const snap = snapshot(t), already = S().pastTournaments.some(x => x.id === snap.id);
    // Gols e jogos entram nos perfis uma única vez por edição (arquivar de novo a mesma edição não soma outra vez).
    if (!already) t.players.forEach(id => { const p = P(id), s = live(t, id); if (p) { p.goals += s.g; p.games += s.j; } });
    S().pastTournaments = [snap, ...S().pastTournaments.filter(x => x.id !== snap.id)];
    S().tournament = null; Store.save(); render();
  }

  function renderCamp() {
    const el = $('#camp'), t = T();
    if (!t) { el.innerHTML = ''; return; }
    const ph = phase(t), next = t.players.find(id => !t.draws[id]), pre = t.preset ? PRE[t.preset].label : '';
    const used = Object.values(t.draws), avail = Store.toTeams(poolOf(t)).filter(x => !used.includes(x.name)), wheel = ph === 'draw' && adm() && avail.length > 0;
    const finish = !adm() || ph === 'draw' ? '' : ph === 'done'
      ? `<div class="finish ready"><div><b>Campeonato concluído</b><p>Encerre e arquive para salvar esta edição em Campeonatos passados, somar gols e jogos aos perfis e liberar a criação da próxima.</p></div><button class="btn" id="tArchive" type="button">Encerrar e arquivar</button></div>`
      : `<div class="finish"><div><b>Fechar esta edição?</b><p>Para abrir o próximo campeonato, encerre e arquive este. Se ainda não houver campeão, ele fica no histórico sem campeão.</p></div><button class="btn alt" id="tArchive" type="button">Encerrar e arquivar</button></div>`;
    el.innerHTML = `<h2>${esc(t.name)}</h2><p class="mut">${PHASE[ph]}, ${t.players.length} jogadores, ${t.double ? 'turno e returno' : 'turno único'}${pre ? ', roleta de ' + esc(pre) : ''}</p>
      ${t.champion ? `<div class="champbox">${Store.avatar(P(t.champion), { size: 'lg', crown: true })}<div><small>Campeão</small><b>${esc(lbl(t.champion))}</b><span>com ${esc(team(t.champion))}</span><button class="link" id="replay" type="button">Rever celebração</button></div></div>` : ''}
      ${ph === 'draw' && !adm() ? '<p class="mut">O admin está sorteando os times.</p>' : ''}
      ${ph === 'draw' && adm() && !avail.length ? '<p class="err">Não há times livres na roleta para os jogadores que faltam. Reinicie o campeonato e aumente a lista.</p>' : ''}
      <div class="${wheel ? 'split' : ''}">
      ${wheel ? `<div><p class="who-now">Sorteando para ${Store.avatar(P(next), { size: 'sm' })}<b>${esc(lbl(next))}</b></p><div class="wheel"><canvas id="wheel" width="640" height="640" aria-label="Roleta de times"></canvas><i class="ptr"></i></div><button class="btn big" id="spin" type="button">Girar roleta</button><button class="link skip" id="skip" type="button">Pular roleta</button><p id="spinMsg" class="champ" aria-live="polite" hidden></p></div>` : ''}
      <div><ul class="draws">${t.players.map(id => `<li><span>${esc(lbl(id))}</span><b>${esc(team(id)) || '<i class="mut">aguardando</i>'}</b></li>`).join('')}</ul>
      ${adm() && ph === 'draw' ? '<div class="acts"><button class="btn alt danger" id="tReset" type="button">Reiniciar campeonato</button></div>' : ''}</div></div>
      ${finish}
      ${adm() && ph !== 'draw' ? '<div class="acts"><button class="btn alt danger" id="tReset" type="button">Reiniciar campeonato</button></div>' : ''}`;
    if (wheel) {
      const R = mkWheel($('#wheel'), avail);
      // Só vale se ainda for o mesmo campeonato, o jogador ainda esperar time e o time seguir livre (evita sorteio duplicado após um redesenho).
      const give = tm => {
        if (T() !== t || t.draws[next] || Object.values(t.draws).includes(tm.name)) return false;
        t.draws[next] = tm.name;
        if (!t.players.some(id => !t.draws[id])) genMatches(t);
        Store.save(); return true;
      };
      $('#spin').onclick = async e => {
        const btn = e.currentTarget, skip = $('#skip');
        btn.disabled = skip.disabled = true;
        const tm = await spinWith(R);
        if (!tm || !give(tm)) {
          if (btn.isConnected) btn.disabled = skip.disabled = false;
          if (tm) render();
          return;
        }
        const m = $('#spinMsg'); if (m) { m.hidden = false; m.textContent = `${lbl(next)} ficou com ${tm.name}!`; }
        setTimeout(render, 1800);
      };
      $('#skip').onclick = () => { if (give(avail[rnd(avail.length)])) render(); };
    }
    const rp = $('#replay'); if (rp) rp.onclick = () => fx(t.champion);
    const rs = $('#tReset'), ar = $('#tArchive');
    if (rs) rs.onclick = () => {
      if (!confirm('Reiniciar o campeonato? Sorteio, placares e mata-mata serão apagados.')) return;
      S().hall = S().hall.filter(h => h.id !== 'auto-' + t.id); S().tournament = null; Store.save(); render();
    };
    if (ar) ar.onclick = () => archive(t);
  }

  /* ---------- Campeonatos passados ---------- */
  function renderPast() {
    const el = $('#passados'), L = S().pastTournaments;
    const sc = (a, b, pen) => (a == null || b == null) ? 'x' : `${a} x ${b}`;
    el.innerHTML = `<h2 id="pastT">Campeonatos passados</h2>` + (L.length ? L.map(p => {
      const pl = p.championId != null ? P(p.championId) : null;
      const tab = p.table.length ? `<div class="scroll"><table><thead><tr><th>#</th><th class="nm">Jogador</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>SG</th></tr></thead><tbody>${p.table.map(r => `<tr><td>${esc(r.pos)}</td><td class="nm">${esc(r.name)}<small>${esc(r.team)}</small></td><td class="pts">${esc(r.P)}</td><td>${esc(r.J)}</td><td>${esc(r.V)}</td><td>${esc(r.E)}</td><td>${esc(r.D)}</td><td>${esc(r.SG)}</td></tr>`).join('')}</tbody></table></div>` : '';
      const ko = p.ko.length ? `<h3>Mata-mata</h3><div class="pk">${p.ko.map(m => `<div class="${m.stage === 'F' ? 'f' : ''}"><span class="pl">${esc(m.label)}</span><span class="pm">${esc(m.a || '?')} <b>${esc(sc(m.hs, m.as))}</b> ${esc(m.b || '?')}${m.pen ? `<small>Pênaltis: ${esc(m.pen)}</small>` : ''}</span></div>`).join('')}</div>` : '';
      const meta = [p.total ? `${p.played} de ${p.total} jogos com placar` : '', p.double ? 'turno e returno' : 'turno único', p.koSize ? `mata-mata Top ${p.koSize}` : '', p.runnerUp ? `2º ${p.runnerUp}` : '', p.third ? `3º ${p.third}` : ''].filter(Boolean).join(' · ');
      return `<details class="pastd${p.champion ? ' has' : ''}"><summary>${p.champion ? Store.avatar(pl, { size: 'sm', name: p.champion }) : ''}<span class="pi"><b>${esc(p.name)}</b><span class="ps">${esc(p.year || '')}${p.year ? ' · ' : ''}${p.champion ? `Campeão: <em>${esc(p.champion)}</em>${p.championTeam ? ' (' + esc(p.championTeam) + ')' : ''}` : 'Sem campeão definido'}</span></span></summary>
        <div class="past-body">${tab || ko ? tab + ko : '<p class="mut">Resumo desta edição não disponível.</p>'}<p class="mut pmeta">${esc(meta)}</p></div></details>`;
    }).join('') : '<p class="mut">Nenhuma edição arquivada ainda. Quando o admin usar "Encerrar e arquivar", a edição aparece aqui com campeão e resumo.</p>');
  }

  /* ---------- Classificação, Jogos e Mata-mata ---------- */
  function renderTable() {
    const el = $('#tabela'), t = T();
    if (!t) { el.innerHTML = ''; return; }
    if (phase(t) === 'draw') { el.innerHTML = '<h2>Classificação</h2><p class="mut">A tabela aparece depois do sorteio.</p>'; return; }
    el.innerHTML = `<h2>Classificação</h2><div class="scroll"><table><thead><tr><th>#</th><th class="nm">Jogador</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th></tr></thead><tbody>
      ${standings(t).map((x, i) => `<tr class="${i < 4 ? 'q' : i < 8 ? 'q2' : ''}"><td>${i + 1}</td><td class="nm">${esc(lbl(x.id))}<small>${esc(team(x.id))}</small></td><td class="pts">${x.P}</td><td>${x.J}</td><td>${x.V}</td><td>${x.E}</td><td>${x.D}</td><td>${x.GP}</td><td>${x.GC}</td><td>${x.SG}</td></tr>`).join('')}
      </tbody></table></div><small>Faixa escura: Top 4. Faixa clara: 5º ao 8º (Top 8). Desempate: pontos, saldo, gols pró.</small>`;
  }

  const progress = () => { const t = T(), el = $('#gProg'); if (t && el) el.textContent = `${t.matches.filter(done).length} de ${t.matches.length} jogos com placar`; };

  function renderGames() {
    const el = $('#jogos'), t = T();
    if (!t) { el.innerHTML = ''; return; }
    if (!t.matches.length) { el.innerHTML = '<h2>Jogos</h2><p class="mut">Os confrontos são gerados quando o sorteio termina.</p>'; return; }
    const sc = (m, k) => adm() ? `<input class="n" type="number" min="0" inputmode="numeric" data-g="${m.id}" data-side="${k}" value="${m[k] ?? ''}" aria-label="Gols de ${esc(lbl(k === 'hs' ? m.a : m.b))}">` : `<span>${m[k] ?? '–'}</span>`;
    const y = el.querySelector('.mlist')?.scrollTop || 0;
    el.innerHTML = `<h2>Jogos</h2><p class="mut" id="gProg"></p><div class="mlist">${t.matches.map(m => `<div class="m"><span class="r">${esc(lbl(m.a))}<small>${esc(team(m.a))}</small></span><span class="sc">${sc(m, 'hs')}<i class="vs">x</i>${sc(m, 'as')}</span><span class="l">${esc(lbl(m.b))}<small>${esc(team(m.b))}</small></span></div>`).join('')}</div>`;
    el.querySelector('.mlist').scrollTop = y;
    progress();
  }

  function koCard(t, m) {
    const slots = [m.a || {}, m.b || {}];
    const ids = slots.map(s => slot(t, s));
    const ready = Boolean(ids[0] && ids[1]);
    const w = koWin(m), fin = m.stage === 'F', thirdMatch = m.stage === 'T';
    const scoreValue = value => {
      if (value == null || value === '') return '';
      const n = Number(value);
      return Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : '';
    };
    const row = (s, side, i) => {
      const id = ids[i], k = side === 'a' ? 'hs' : 'as';
      let who;
      if (id) {
        const player = P(id);
        const seed = Number(s.seed);
        const seedBadge = Number.isFinite(seed) && seed > 0 ? `<span class="seed">${Math.floor(seed)}º</span>` : '';
        who = `<div class="who player">${seedBadge}<span class="player-copy"><strong>${esc(lbl(id))}</strong><small>${esc(team(id))}</small></span></div>`;
      } else {
        const from = s.w || s.l, source = t.ko.find(x => x.id === from);
        const sourceName = source ? source.label : 'fase anterior';
        who = `<div class="who pending"><span class="slot-label">${s.l ? 'Perdedor' : 'Vencedor'} de ${esc(sourceName)}</span></div>`;
      }
      const value = scoreValue(m[k]);
      const score = adm() && ready
        ? `<input class="n" type="number" min="0" inputmode="numeric" data-ko="${esc(m.id)}" data-side="${k}" value="${value}" aria-label="Gols de ${esc(lbl(id))}">`
        : `<b class="score">${value === '' ? '–' : value}</b>`;
      return `<div class="row ${w === side ? 'win' : ''}">${who}${score}</div>`;
    };
    let pen = '';
    if (ready && done(m) && Number(m.hs) === Number(m.as)) {
      pen = adm()
        ? `<select data-ko="${esc(m.id)}" data-side="pen" aria-label="Vencedor nos pênaltis"><option value="">Vencedor nos pênaltis</option><option value="a" ${m.pen === 'a' ? 'selected' : ''}>${esc(lbl(ids[0]))}</option><option value="b" ${m.pen === 'b' ? 'selected' : ''}>${esc(lbl(ids[1]))}</option></select>`
        : m.pen ? `<small class="pen">${fin ? 'Decidida nos pênaltis' : 'Pênaltis'}: ${esc(lbl(ids[m.pen === 'a' ? 0 : 1]))}</small>` : '';
      if (adm() && fin && m.pen) pen += `<small class="pen">Decidida nos pênaltis: ${esc(lbl(ids[m.pen === 'a' ? 0 : 1]))}</small>`;
    }
    const classes = ['bm', fin ? 'fin' : '', thirdMatch ? 'third' : ''].filter(Boolean).join(' ');
    const heading = fin ? 'Grande Final' : thirdMatch ? '3º Lugar' : m.label;
    return `<div class="${classes}" data-m="${esc(m.id)}" data-stage="${esc(m.stage)}"><h3>${esc(heading)}</h3>${row(slots[0], 'a', 0)}${row(slots[1], 'b', 1)}${pen}</div>`;
  }

  /* ---------- Chaveamento: conectores SVG e renderização do campo ---------- */
  // As linhas são medidas nos cartões já renderizados, em coordenadas do próprio .bk (o SVG cobre o .bk inteiro).
  // Sólidas: vencedor → próxima fase. Tracejadas: perdedor da semifinal → 3º lugar.
  // Só existem no campo espelhado: nos layouts empilhado e de duas colunas o CSS esconde o SVG (display:none).
  function drawLinks() {
    const bk = document.querySelector('.bk'), t = T();
    const svg = bk && bk.querySelector('.bk-svg');
    if (!svg || !t) return;
    const R = bk.getBoundingClientRect(); // força o layout (e as container queries) antes de ler o display do SVG
    if (!R.width || !R.height || getComputedStyle(svg).display === 'none') { if (svg.firstChild) svg.textContent = ''; return; }
    const box = id => {
      const e = bk.querySelector(`.bm[data-m="${id}"]`);
      if (!e) return null;
      const r = e.getBoundingClientRect(), l = r.left - R.left, top = r.top - R.top;
      return { l, r: l + r.width, b: top + r.height, cx: l + r.width / 2, cy: top + r.height / 2 };
    };
    const n = v => Math.round(v * 2) / 2;
    let paths = '';
    t.ko.forEach(m => ['a', 'b'].forEach(k => {
      const s = m[k] || {}, from = s.w || s.l;
      const a = from && box(from), z = a && box(m.id);
      if (!z) return;
      const src = t.ko.find(x => x.id === from), on = src && winner(t, src) ? ' on' : '';
      const toRight = a.cx < z.cx, x2 = toRight ? z.l : z.r;
      if (s.l) {
        // Perdedor: desce do centro da semifinal e entra pela lateral do 3º lugar.
        paths += `<path class="l${on}" data-from="${esc(from)}" data-to="${esc(m.id)}" d="M${n(a.cx)} ${n(a.b)}V${n(z.cy)}H${n(x2)}"/>`;
      } else {
        const x1 = toRight ? a.r : a.l;
        paths += `<path class="w${on}" data-from="${esc(from)}" data-to="${esc(m.id)}" d="M${n(x1)} ${n(a.cy)}H${n((x1 + x2) / 2)}V${n(z.cy)}H${n(x2)}"/>`;
      }
    }));
    svg.setAttribute('viewBox', `0 0 ${R.width} ${R.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = paths;
  }

  let ro = null, linkFrame = 0;
  // Redesenha no próximo quadro (vários pedidos no mesmo quadro viram um só).
  const scheduleLinks = () => {
    if (linkFrame) return;
    linkFrame = requestAnimationFrame(() => { linkFrame = 0; drawLinks(); });
  };
  function watchBracket(bk) {
    if (ro) ro.disconnect();
    ro = null;
    if (!bk) return;
    drawLinks(); // o DOM novo já está medido: sem quadro sem linhas depois de cada placar
    if (window.ResizeObserver) {
      // O observador roda depois do layout e antes da pintura: as linhas acompanham o redimensionamento sem atraso.
      ro = new ResizeObserver(() => drawLinks());
      [bk, bk.closest('.bk-scroll'), ...bk.querySelectorAll('.bm, .champion-plaque, .third-wrap')].filter(Boolean).forEach(node => ro.observe(node));
    }
    scheduleLinks();
  }
  window.addEventListener('resize', scheduleLinks);
  window.addEventListener('orientationchange', scheduleLinks);
  if (document.fonts) {
    // Fonte carregada depois da primeira pintura muda a altura dos cartões e, com ela, a posição das linhas.
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', scheduleLinks);
    if (document.fonts.ready) document.fonts.ready.then(scheduleLinks);
  }
  // Gaveta abrindo/fechando: refaz ao fim da transição (o ResizeObserver já cobre as mudanças de tamanho).
  document.addEventListener('transitionend', e => {
    if (e.target && (e.target.id === 'gBody' || e.target.id === 'gaveta')) scheduleLinks();
  });

  function renderKO() {
    const el = $('#ko'), t = T();
    if (!t) { el.innerHTML = ''; watchBracket(null); return; }
    if (phase(t) === 'draw') {
      el.innerHTML = '<h2>Mata-mata</h2><p class="mut">O chaveamento aparece depois da fase de grupos.</p>';
      watchBracket(null); return;
    }
    const ctl = adm() ? `<div class="acts">${[4, 8].map(n => `<button class="btn alt" data-gen="${n}" ${t.players.length < n ? 'disabled' : ''}>${t.ko.length ? 'Mudar para' : 'Gerar'} Top ${n}</button>`).join('')}</div>` : '';
    if (!t.ko.length) {
      el.innerHTML = '<h2>Mata-mata</h2><p class="mut">Definido ao fim da fase de grupos: Top 4 (semifinais) ou Top 8 (quartas, semifinais e final), sempre com disputa de 3º lugar.</p>' + ctl;
      watchBracket(null);
    } else {
      const championId = t.champion;
      const match = id => t.ko.find(x => x.id === id);
      // O tamanho vem da própria chave (k4 só semifinais; k8 com quartas), não de um campo que pode estar desatualizado.
      const quarters = t.ko.filter(m => m.stage === 'Q').length, size = quarters >= 4 ? 8 : quarters ? 6 : 4;
      // Quartas de cada lado = as partidas que alimentam a semifinal daquele lado.
      const feeders = id => { const m = match(id); return m ? [m.a, m.b].map(s => s && s.w).filter(Boolean) : []; };
      const roundCol = (ids, side) => {
        const ms = ids.map(match).filter(Boolean);
        if (!ms.length) return '';
        const stage = ms[0].stage;
        return `<div class="bcol st-${esc(stage)} ${side}" data-round="${esc(stage)}">${ms.map(m => `<div class="bn">${koCard(t, m)}</div>`).join('')}</div>`;
      };
      const finalMatch = match('F'), thirdMatch = match('T3');
      const finalBlock = finalMatch ? `<div class="bcol st-F center-col" data-round="F">
        <div class="final-wrap"><div class="bn">${koCard(t, finalMatch)}</div></div>
        ${thirdMatch ? `<section class="third-wrap" aria-label="Disputa pelo terceiro lugar"><div class="bn">${koCard(t, thirdMatch)}</div></section>` : ''}
        ${championId ? `<div class="champion-plaque"><span class="plaque-k">🏆 CAMPEÃO DA BAGRES LEAGUE</span><div class="plaque-main">${Store.avatar(P(championId), { size: 'md', crown: true })}<span><b>${esc(lbl(championId))}</b><small>${esc(team(championId))}</small></span></div></div>` : ''}
      </div>` : '';
      const columns = [
        roundCol(feeders('S1'), 'left-side qualifier-col'),
        roundCol(['S1'], 'left-side semi-col'),
        finalBlock,
        roundCol(['S2'], 'right-side semi-col'),
        roundCol(feeders('S2'), 'right-side qualifier-col')
      ].join('');

      el.innerHTML = `<h2>Mata-mata</h2><div class="bk-scroll"><div class="bk-pitch k${size}"><div class="bk k${size}${championId ? ' has-champ' : ''}"><svg class="bk-svg" aria-hidden="true"></svg>${columns}</div></div></div>${ctl}`;
      watchBracket(el.querySelector('.bk'));
    }
    el.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => {
      const n = +b.dataset.gen, pend = t.matches.filter(m => !done(m)).length;
      const msg = t.ko.length ? 'Isso apaga os placares do mata-mata atual. Continuar?' : pend ? `Ainda há ${pend} jogo(s) sem placar na fase de grupos. Gerar mesmo assim?` : '';
      if (msg && !confirm(msg)) return;
      genKO(t, n); ctab = 'ko'; Store.setUi('ctab', ctab); Store.save(); render();
    });
  }

  // Sub-abas do campeonato: só uma lista fica na tela de cada vez.
  function renderTabs() {
    const t = T(), ok = ['grupos', 'ko'];
    if (!ctab) { const s = Store.getUi('ctab'); ctab = ok.includes(s) ? s : 'grupos'; }
    ok.forEach(k => { const e = $(k === 'grupos' ? '#duo' : '#ko'); if (e) e.hidden = !t || k !== ctab; });
    document.querySelectorAll('#subtabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === ctab));
    if (ctab === 'ko') scheduleLinks();
  }

  // Cabeçalho da gaveta: nome do campeonato em andamento e status; clicar expande/recolhe.
  function renderHead() {
    const t = T(), g = $('#gaveta');
    g.hidden = !t;
    if (!t) return;
    const open = !!Store.getUi('open');
    g.classList.toggle('open', open);
    g.classList.toggle('won', !!t.champion);
    $('#gHead').setAttribute('aria-expanded', open);
    $('#gKick').textContent = t.champion ? 'Campeonato concluído' : 'Campeonato em andamento';
    $('#gTitle').innerHTML = esc(t.name) + (t.champion ? '<img class="crown-s" src="assets/coroa-campeao.png" alt="">' : '');
    $('#gStatus').innerHTML = t.champion ? `Campeão: <b>${esc(lbl(t.champion))}</b>` : `Em andamento <span>· ${PHASE[phase(t)]}</span>`;
  }

  // Celebração do campeão: card grande, coroa subindo e descendo + confete leve. Fecha ao clicar, Esc ou botão.
  function fx(id) {
    const el = $('#champFx'), p = P(id), t = T(); if (!p || !t) return;
    const cores = ['#FFFFFF', '#7fb297', '#D4AF37', '#F5F7F6'];
    const cf = Array.from({ length: 46 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 3).toFixed(2)}s;animation-duration:${(3 + Math.random() * 3).toFixed(2)}s;background:${cores[i % 4]}"></i>`).join('');
    const fin = t.ko.find(m => m.stage === 'F'), fa = fin ? slot(t, fin.a) : null, fb = fin ? slot(t, fin.b) : null;
    const line = fin && done(fin) && fa && fb ? `<p class="cf-final">${esc(lbl(fa))} <b>${fin.hs} x ${fin.as}</b> ${esc(lbl(fb))}${fin.hs === fin.as && fin.pen ? '<small>decidida nos pênaltis</small>' : ''}</p>` : '';
    el.innerHTML = `<div class="cf-rays" aria-hidden="true"></div><div class="cf-confetti" aria-hidden="true">${cf}</div><div class="cf-card" role="dialog" aria-modal="true" aria-label="Campeão"><span class="cf-ed">${esc(t.name)}</span><p class="cf-k">Grande campeão</p>${Store.avatar(p, { size: 'xxl', crown: true })}<h2>${esc(lbl(id))}</h2><p class="cf-team">${esc(team(id))}</p>${line}<button class="btn" id="cfX" type="button">Fechar</button></div>`;
    el.hidden = false; $('#cfX').focus();
  }
  const closeFx = () => { const e = $('#champFx'); e.hidden = true; e.innerHTML = ''; };

  function renderProfiles() {
    const el = $('#perfis'), t = T();
    const count = value => { const n = Number(value); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
    const number = value => count(value).toLocaleString('pt-BR');
    const roster = S().players.map(p => ({ p, podium: places(p.id) }))
      .sort((x, y) => count(y.podium[0]) - count(x.podium[0]) || count(y.podium[1]) - count(x.podium[1]) || count(y.podium[2]) - count(x.podium[2]) || String(x.p.name).localeCompare(String(y.p.name)));
    const leader = roster.length && count(roster[0].podium[0]) > 0 ? roster[0].p.id : null;
    const medal = ['assets/medalha-ouro.png','assets/medalha-prata.png','assets/medalha-bronze.png'];
    el.innerHTML = `<div class="ph"><div><span class="ph-kicker">BAGRES LEAGUE</span><h2>Perfis dos jogadores</h2></div><button class="x" id="perfX" type="button" aria-label="Fechar perfis">×</button></div>${adm() ? '<div class="form profile-form"><input id="pName" placeholder="Nome do jogador" aria-label="Nome"><input id="pNick" placeholder="Apelido" aria-label="Apelido"><input id="pFile" type="file" accept="image/*" aria-label="Foto (opcional)"><button class="btn alt" id="pAdd" type="button">Cadastrar jogador</button></div>' : ''}
      <input id="pQ" type="search" placeholder="⌕  Buscar jogador" aria-label="Buscar jogador" value="${esc(pq)}">
      <div class="profiles">${roster.map(({p,podium:c}) => {
        const current = t ? live(t,p.id) : {g:0,j:0};
        const games = count(p.games) + count(current.j), goals = count(p.goals) + count(current.g), titles = count(c[0]);
        const isTopChampion = p.id === leader;
        return `<article class="prof pc${isTopChampion ? ' champ' : ''}" data-n="${esc(lbl(p.id).toLowerCase())}">
          <div class="who">${isTopChampion ? '<span class="pc-ribbon">🏆 CAMPEÃO MAIS VITORIOSO</span>' : '<span class="pc-ribbon">JOGADOR</span>'}${Store.avatar(p,{size:'lg',crown:isTopChampion})}<h3>${esc(p.name || 'Jogador')}</h3><p class="pc-nick">${esc(p.nick || 'Sem apelido')}</p></div>
          <dl class="pod" aria-label="Histórico no pódio">${[['Campeão',c[0],'s1'],['Vice',c[1],'s2'],['3º lugar',c[2],'s3']].map(([label,value,cls],i)=>`<div class="pod-row"><img class="pod-medal ${cls}" src="${medal[i]}" alt="Medalha de ${label}"><dt>${label}</dt><dd>${number(value)}</dd></div>`).join('')}</dl>
          <dl class="st" aria-label="Estatísticas do jogador">${[['⚽','Jogos',games],['🥅','Gols',goals],['🏆','Títulos',titles]].map(([icon,label,value],i)=>`<div class="metric m${i+1}"><dt><span aria-hidden="true">${icon}</span>${label}</dt><dd>${number(value)}</dd></div>`).join('')}</dl>
          ${adm() ? `<div class="pa" aria-label="Ações do administrador"><button class="link" type="button" data-edit="${esc(p.id)}">Editar</button><button class="link" type="button" data-foto="${esc(p.id)}">Foto</button><button class="link" type="button" data-url="${esc(p.id)}">Foto (URL)</button><button class="link" type="button" data-nofoto="${esc(p.id)}" ${p.foto ? '' : 'disabled'}>Sem foto</button><button class="link danger" type="button" data-del="${esc(p.id)}">Excluir</button><input type="file" accept="image/*" hidden data-file="${esc(p.id)}"></div><div class="award-admin"><span>Registrar pódio</span><label>🥈 Vice <input type="number" min="0" step="1" value="${number((p.podiumAwards||{}).second)}" data-award="second" data-player="${esc(p.id)}" aria-label="Quantidade de vice-campeonatos"></label><label>🥉 3º lugar <input type="number" min="0" step="1" value="${number((p.podiumAwards||{}).third)}" data-award="third" data-player="${esc(p.id)}" aria-label="Quantidade de terceiros lugares"></label></div>` : ''}
        </article>`;
      }).join('') || '<p class="mut empty-profiles">Nenhum jogador cadastrado.</p>'}</div>`;

    const filter = () => el.querySelectorAll('.pc').forEach(card => { card.hidden = !card.dataset.n.includes(pq.trim().toLowerCase()); });
    $('#pQ').oninput = e => { pq = e.target.value; filter(); }; filter();
    el.querySelectorAll('[data-award]').forEach(input => input.onchange = () => {
      const p = P(input.dataset.player); if (!p) return;
      p.podiumAwards = p.podiumAwards || {};
      p.podiumAwards[input.dataset.award] = Math.max(0, Math.floor(Number(input.value) || 0));
      Store.save(); renderProfiles();
    });
    const add = $('#pAdd');
    if (add) add.onclick = async () => { const n=$('#pName').value.trim(),f=$('#pFile').files[0]; if(!n)return; newPlayer(n,$('#pNick').value.trim(),f?await Store.imgToData(f).catch(()=> ''):''); render(); };
    el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const p=P(b.dataset.edit),n=prompt('Nome do jogador:',p.name);if(n===null)return;p.name=n.trim()||p.name;const k=prompt('Apelido (opcional):',p.nick||'');if(k!==null)p.nick=k.trim();Store.save();render();});
    el.querySelectorAll('[data-foto]').forEach(b=>b.onclick=()=>el.querySelector(`[data-file="${b.dataset.foto}"]`).click());
    el.querySelectorAll('[data-url]').forEach(b=>b.onclick=()=>{const p=P(b.dataset.url),u=prompt('Endereço (URL) da foto:',/^data:/.test(p.foto||'')?'':(p.foto||''));if(u===null)return;p.foto=u.trim();Store.save();render();});
    el.querySelectorAll('[data-nofoto]').forEach(b=>b.onclick=()=>{if(!b.disabled){P(b.dataset.nofoto).foto='';Store.save();render();}});
    el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const p=P(b.dataset.del);if(t&&t.players.includes(p.id)){alert('Esse jogador está no campeonato atual. Reinicie ou arquive o campeonato antes de excluir.');return;}if(confirm(`Excluir o perfil de ${p.name}?`)){S().players=S().players.filter(x=>x!==p);picked.delete(p.id);Store.save();render();}});
  }

  /* ---------- Resenha / Sorteio (fora do campeonato oficial) ----------
     Nada aqui chama Store.save(), mexe em players/tournament/hall ou entra no JSON exportado.
     O que o visitante sorteia (e a lista de times que ele editar) fica só no navegador dele. */
  const resOn = () => CFG().RESENHA_ATIVA !== false;
  const resOpen = () => CFG().RESENHA_PUBLICA !== false || adm();
  const rnd = n => { const lim = 0x100000000 - (0x100000000 % n), b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= lim); return b[0] % n; };
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const RD = (() => {
    const d = Store.local.get('resenha', {}), o = d && typeof d === 'object' ? d : {}, l = o.lists && typeof o.lists === 'object' ? o.lists : {};
    return {
      mode: o.mode === 'jogos' ? 'jogos' : 'roleta',
      who: typeof o.who === 'string' ? o.who : '',
      norepeat: o.norepeat !== false,
      withTeams: o.withTeams !== false,
      preset: o.preset === 'selecoes' ? 'selecoes' : 'clubes',
      lists: { clubes: Array.isArray(l.clubes) ? Store.dedupe(l.clubes) : PRE.clubes.items.slice(), selecoes: Array.isArray(l.selecoes) ? Store.dedupe(l.selecoes) : PRE.selecoes.items.slice() },
      names: Array.isArray(o.names) ? o.names.filter(x => typeof x === 'string' && x.trim()).slice(0, 24) : [],
      hist: Array.isArray(o.hist) ? o.hist.filter(h => h && h.team).slice(0, 20) : [],
      used: Array.isArray(o.used) ? o.used.filter(x => typeof x === 'string') : [],
      games: null, wheel: null, spinning: false, pending: false, refilled: false
    };
  })();
  const rSave = () => Store.local.set('resenha', { mode: RD.mode, who: RD.who, norepeat: RD.norepeat, withTeams: RD.withTeams, preset: RD.preset, lists: RD.lists, names: RD.names, hist: RD.hist, used: RD.used });
  const rTeams = () => Store.toTeams(RD.lists[RD.preset]);

  // Times ainda disponíveis na roleta de resenha; se todos já saíram, reabastece.
  function rPool() {
    const all = rTeams();
    if (!RD.norepeat) return all;
    const free = all.filter(x => !RD.used.includes(x.name));
    if (free.length || !all.length) return free;
    RD.used = []; RD.refilled = true; rSave();
    return all;
  }

  // Sorteia confrontos entre os nomes (e, se pedido, um time para cada um). Quem sobra descansa.
  function rDraw() {
    const names = shuffle(RD.names), pool = rTeams(), rest = names.length % 2 ? names.pop() : null;
    let bag = [];
    const nextTeam = () => { if (!pool.length) return ''; if (!bag.length) bag = shuffle(pool); return bag.pop().name; };
    const games = [];
    for (let i = 0; i < names.length; i += 2) games.push({ a: names[i], b: names[i + 1], ta: RD.withTeams ? nextTeam() : '', tb: RD.withTeams ? nextTeam() : '' });
    RD.games = { games, rest, restTeam: rest && RD.withTeams ? nextTeam() : '' };
  }

  const gamesText = () => !RD.games ? '' : RD.games.games.map(g => `${g.a}${g.ta ? ' (' + g.ta + ')' : ''} x ${g.b}${g.tb ? ' (' + g.tb + ')' : ''}`).concat(RD.games.rest ? [`Folga: ${RD.games.rest}${RD.games.restTeam ? ' (' + RD.games.restTeam + ')' : ''}`] : []).join('\n');

  function renderResenha() {
    const el = $('#rBody'); if (!el) return;
    if (RD.spinning) { RD.pending = true; return; } // redesenha quando o giro terminar (ver lockResenha)
    if (!resOpen()) {
      el.innerHTML = '<div class="card"><h2>Resenha restrita</h2><p class="mut">Os sorteios de resenha estão liberados só para o admin. Use "Acesso Admin" no menu ☰.</p></div>';
      return;
    }
    const pn = S().players.map(p => p.name).filter(Boolean);
    el.innerHTML = `<p class="rs-note">Aqui é só resenha: nada do que for sorteado conta para a tabela, gols, jogos, títulos ou o Hall dos Campeões. A lista de times editada aqui fica só neste navegador.</p>
      <div class="card"><div id="rlRes"></div><div class="rs-tabs" role="tablist" aria-label="Tipo de sorteio">
        <button type="button" role="tab" data-rmode="roleta" aria-selected="${RD.mode === 'roleta'}">Time para um jogador</button>
        <button type="button" role="tab" data-rmode="jogos" aria-selected="${RD.mode === 'jogos'}">Confrontos rápidos</button></div>
      <div id="rPane">${RD.mode === 'roleta' ? paneRoleta(pn) : paneJogos(pn)}</div></div>`;
    listEditor($('#rlRes'), {
      data: () => RD, save: rSave, open: rlOpen.res,
      changed: () => {
        if (RD.spinning) return;
        const had = !!$('#rWheel'), has = rTeams().length > 0;
        if (RD.mode === 'roleta' && had !== has) { renderResenha(); return; }
        if (RD.mode === 'roleta' && RD.wheel) { RD.wheel.setTeams(rPool()); paintHist(); }
      }
    });
    el.querySelectorAll('[data-rmode]').forEach(b => b.onclick = () => { RD.mode = b.dataset.rmode; rSave(); renderResenha(); });
    RD.mode === 'roleta' ? bindRoleta() : bindJogos();
  }

  function paneRoleta(pn) {
    if (!rTeams().length) return '<p class="mut">A lista da roleta está vazia. Adicione itens em "Editar lista" ou restaure o padrão.</p>';
    return `<div class="rs-split"><div>
      <label class="rs-who">Quem vai girar?<input id="rWho" list="rPlayers" maxlength="40" autocomplete="off" placeholder="Nome do jogador ou convidado" value="${esc(RD.who)}"></label><datalist id="rPlayers">${pn.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="wheel lg"><canvas id="rWheel" width="640" height="640" aria-label="Roleta de times"></canvas><i class="ptr"></i></div>
      <label class="chk"><input type="checkbox" id="rNoRep" ${RD.norepeat ? 'checked' : ''}>Não repetir times já sorteados</label>
      <button class="btn big" id="rSpin" type="button">Girar roleta</button><button class="link skip" id="rSkip" type="button">Pular roleta</button>
      <p id="rMsg" class="champ" aria-live="polite" hidden></p></div>
      <div><h3>Sorteados na resenha</h3><ul class="draws" id="rHist"></ul><p class="mut" id="rLeft"></p>
      <div class="acts"><button class="btn alt" id="rClear" type="button">Limpar sorteados</button></div></div></div>`;
  }

  function paintHist() {
    const h = $('#rHist'); if (!h) return;
    h.innerHTML = RD.hist.map(x => `<li><span>${esc(x.who || 'Alguém')}</span><b>${esc(x.team)}</b></li>`).join('') || '<li class="mut">Nada sorteado ainda.</li>';
    const all = rTeams(), left = RD.norepeat ? all.filter(x => !RD.used.includes(x.name)).length : all.length;
    $('#rLeft').textContent = RD.norepeat ? `${left} de ${all.length} times ainda na roleta.` : `Todos os ${all.length} times na roleta.`;
  }

  function rRecord(who, tm) {
    RD.who = who; RD.hist.unshift({ who, team: tm.name, at: Date.now() }); RD.hist = RD.hist.slice(0, 20);
    if (!RD.used.includes(tm.name)) RD.used.push(tm.name);
    rSave();
  }
  function rSay(who, tm) {
    const m = $('#rMsg'); if (!m) return;
    m.hidden = false; m.textContent = (who ? `${who} ficou com ${tm.name}!` : `Time sorteado: ${tm.name}!`) + (RD.refilled ? ' Todos os times já tinham saído, a roleta foi reabastecida.' : '');
  }

  // Trava/destrava a aba Resenha durante o giro. Sempre volta ao normal: o giro termina, falha ou estoura o tempo
  // (spinWith), e qualquer redesenho pedido no meio do giro (troca de aba, login/logout) é feito ao destravar.
  function lockResenha(on) {
    RD.spinning = on;
    [$('#rlRes'), document.querySelector('#rBody .rs-tabs[aria-label="Tipo de sorteio"]')].forEach(node => { if (node) node.inert = on; });
    ['#rSpin', '#rSkip', '#rWho', '#rNoRep', '#rClear'].forEach(sel => { const node = $(sel); if (node) node.disabled = on; });
    if (!on && RD.pending) { RD.pending = false; if (view === 'resenha') renderResenha(); }
  }

  function bindRoleta() {
    if (!$('#rWheel')) return;
    RD.wheel = mkWheel($('#rWheel'), rPool());
    paintHist();
    $('#rWho').oninput = e => { RD.who = e.target.value; rSave(); };
    $('#rNoRep').onchange = e => { RD.norepeat = e.target.checked; rSave(); RD.wheel.setTeams(rPool()); paintHist(); };
    $('#rClear').onclick = () => { RD.hist = []; RD.used = []; rSave(); RD.wheel.setTeams(rPool()); const m = $('#rMsg'); m.hidden = true; paintHist(); };
    $('#rSpin').onclick = async () => {
      if (RD.spinning) return;
      RD.refilled = false;
      const pool = rPool();
      if (!pool.length) return;
      RD.wheel.setTeams(pool);
      const who = $('#rWho').value.trim().slice(0, 40), m = $('#rMsg');
      m.hidden = true;
      lockResenha(true);
      const tm = await spinWith(RD.wheel);
      if (tm) rRecord(who, tm);
      lockResenha(false);
      if (tm) { rSay(who, tm); paintHist(); }
    };
    $('#rSkip').onclick = () => {
      RD.refilled = false;
      const pool = rPool(); if (!pool.length) return;
      const who = $('#rWho').value.trim().slice(0, 40), tm = pool[rnd(pool.length)];
      rRecord(who, tm); renderResenha(); rSay(who, tm);
    };
  }

  function paneJogos(pn) {
    const low = RD.names.map(n => n.toLowerCase()), reg = pn.map(n => n.toLowerCase());
    const guests = RD.names.filter(n => !reg.includes(n.toLowerCase()));
    return `<div class="rs-split"><div>
      <h3>Quem joga?</h3><p class="mut">Toque nos jogadores ou adicione convidados (mínimo de 2).</p>
      <div class="chips" id="rChips">${pn.map(n => `<button type="button" class="chip" data-rp="${esc(n)}" aria-pressed="${low.includes(n.toLowerCase())}">${esc(n)}</button>`).join('')}${guests.map(n => `<span class="chip on">${esc(n)}<button type="button" class="x" data-rg="${esc(n)}" aria-label="Remover ${esc(n)}">×</button></span>`).join('')}</div>
      <div class="form"><input id="rGuest" maxlength="40" placeholder="Convidado" aria-label="Nome do convidado" autocomplete="off"><button class="btn alt" id="rAddG" type="button">Adicionar</button></div>
      <label class="chk"><input type="checkbox" id="rTeams" ${RD.withTeams ? 'checked' : ''}>Sortear um time para cada jogador</label>
      <button class="btn big" id="rDraw" type="button">Sortear confrontos</button><p class="err" id="rErr" aria-live="polite"></p>
      <div class="acts"><button class="btn alt" id="rNames" type="button">Limpar nomes</button></div></div>
      <div><h3>Confrontos</h3><div id="rGames"></div></div></div>`;
  }

  function paintGames() {
    const g = $('#rGames'); if (!g) return;
    if (!RD.games) { g.innerHTML = '<p class="mut">Os confrontos aparecem aqui depois do sorteio.</p>'; return; }
    const { games, rest, restTeam } = RD.games;
    g.innerHTML = games.map(x => `<div class="m plain"><span class="r">${esc(x.a)}<small>${esc(x.ta)}</small></span><span class="sc"><i class="vs">x</i></span><span class="l">${esc(x.b)}<small>${esc(x.tb)}</small></span></div>`).join('')
      + (rest ? `<p class="mut rs-rest">Folga: <b>${esc(rest)}</b>${restTeam ? ` (${esc(restTeam)})` : ''}</p>` : '')
      + '<div class="acts"><button class="btn alt" id="rCopy" type="button">Copiar resultado</button></div>';
    $('#rCopy').onclick = async e => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(gamesText()); b.textContent = 'Copiado!'; } catch (err) { b.textContent = 'Não foi possível copiar'; }
      setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar resultado'; }, 1800);
    };
  }

  function bindJogos() {
    paintGames();
    const toggle = n => { const i = RD.names.findIndex(x => x.toLowerCase() === n.toLowerCase()); i >= 0 ? RD.names.splice(i, 1) : RD.names.push(n); RD.games = null; rSave(); renderResenha(); };
    document.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => toggle(b.dataset.rp));
    document.querySelectorAll('[data-rg]').forEach(b => b.onclick = () => toggle(b.dataset.rg));
    const add = () => {
      const n = $('#rGuest').value.trim().slice(0, 40);
      if (!n || RD.names.some(x => x.toLowerCase() === n.toLowerCase()) || RD.names.length >= 24) return;
      RD.names.push(n); RD.games = null; rSave(); renderResenha(); const i = $('#rGuest'); if (i) i.focus();
    };
    $('#rAddG').onclick = add;
    $('#rGuest').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    $('#rTeams').onchange = e => { RD.withTeams = e.target.checked; rSave(); };
    $('#rNames').onclick = () => { RD.names = []; RD.games = null; rSave(); renderResenha(); };
    $('#rDraw').onclick = () => {
      if (RD.names.length < 2) { $('#rErr').textContent = 'Escolha pelo menos 2 nomes para sortear.'; return; }
      $('#rErr').textContent = ''; rDraw(); paintGames();
    };
  }

  /* ---------- troca de visão (Campeonato, Resenha) e painel de Perfis, guiados pelo menu ☰ ---------- */
  function setSide(o) {
    const a = $('#perfAside'); if (!a) return;
    const was = a.classList.contains('open');
    a.classList.toggle('open', o); Store.syncScrim();
    if (o) { const x = $('#perfX'); if (x && !was) x.focus(); }
    else if (was && a.contains(document.activeElement)) { const b = $('#menuBtn'); if (b) b.focus(); }
  }
  function closeSide() {
    if (location.hash === '#perfis') history.replaceState(null, '', '#' + (view || 'campeonato'));
    setSide(false); syncMenuMarks();
  }
  function syncMenuMarks() {
    const perf = $('#perfAside') && $('#perfAside').classList.contains('open'), cur = perf ? 'perfis' : view;
    document.querySelectorAll('.mn [data-view]').forEach(a => {
      const on = a.dataset.view === cur;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function syncView(scroll) {
    const h = location.hash, v = h === '#resenha' && resOn() ? 'resenha' : h === '#perfis' ? (view || 'campeonato') : 'campeonato';
    const changed = v !== view, isR = v === 'resenha';
    view = v;
    $('#viewCamp').hidden = isR;
    $('#resenha').hidden = !isR;
    setSide(h === '#perfis');
    syncMenuMarks();
    if (isR) renderResenha();
    else if (changed) scheduleLinks();
    if (scroll && changed) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => syncView(true));

  function render() { const c = T(); if (c && c.ko.some(m => m.id === 'S2') && !c.ko.some(m => m.stage === 'T')) c.ko.push(third()); renderHead(); renderCreate(); renderCamp(); renderTabs(); renderTable(); renderGames(); renderKO(); renderPast(); renderProfiles(); syncView(false); }

  // Placares: só o admin recebe campos de edição; a mudança atualiza tabela e perfis sem duplicar contagem.
  document.addEventListener('change', async e => {
    const d = e.target.dataset;
    if (!adm()) return;
    if (d.file) {
      const f = e.target.files[0], p = P(d.file); if (!f || !p) return;
      try { p.foto = await Store.imgToData(f); Store.save(); render(); } catch (err) { alert('Não foi possível ler essa imagem.'); }
      return;
    }
    const t = T(); if (!t) return;
    const num = v => v === '' ? null : Math.max(0, parseInt(v, 10) || 0);
    if (d.g) {
      const m = t.matches.find(x => x.id === d.g);
      if (!m || (d.side !== 'hs' && d.side !== 'as')) return;
      m[d.side] = num(e.target.value);
      Store.save(); renderTable(); renderProfiles(); progress();
    } else if (d.ko) {
      const m = t.ko.find(x => x.id === d.ko);
      if (!m || !['hs', 'as', 'pen'].includes(d.side) || !slot(t, m.a) || !slot(t, m.b)) return;
      const before = winner(t, m), hadChamp = t.champion;
      if (d.side === 'pen') m.pen = e.target.value === 'a' || e.target.value === 'b' ? e.target.value : null;
      else { m[d.side] = num(e.target.value); if (m.hs !== m.as) m.pen = null; }
      // Mudou o vencedor (ou o perdedor da semifinal): tudo que dependia dele volta a "sem placar".
      if (winner(t, m) !== before) resetAfter(t, m.id);
      syncChampion(t); Store.save(); render();
      if (t.champion && t.champion !== hadChamp) fx(t.champion);
    }
  });

  document.addEventListener('click', e => {
    if (e.target.closest('#perfX') || e.target.id === 'scrim') { if ($('#perfAside').classList.contains('open')) closeSide(); }
    const tb = e.target.closest('#subtabs [data-tab]');
    if (tb) { ctab = tb.dataset.tab; Store.setUi('ctab', ctab); renderTabs(); }
    const f = $('#champFx');
    if (!f.hidden && (e.target === f || e.target.id === 'cfX')) closeFx();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    closeFx(); if ($('#perfAside').classList.contains('open')) closeSide();
  });
  $('#gHead').onclick = () => {
    if (!T()) return;
    Store.setUi('open', !Store.getUi('open')); renderHead();
    scheduleLinks(); setTimeout(scheduleLinks, 480);
  };

  Store.init().then(() => Store.mount(render));
})();
