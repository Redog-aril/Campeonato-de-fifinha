(() => {
  const S = () => Store.state, adm = () => Store.isAdmin(), T = () => S().tournament;
  const P = id => S().players.find(p => p.id === id);
  const lbl = id => { const p = P(id); return p ? p.name + (p.nick ? ` (${p.nick})` : '') : '?'; };
  const team = id => (T() && T().draws[id]) || '';
  const done = m => m.hs != null && m.as != null;
  const phase = t => t.players.some(id => !t.draws[id]) ? 'draw' : !t.ko.length ? 'groups' : t.champion ? 'done' : 'ko';
  const PHASE = { draw: 'Sorteio', groups: 'Fase de grupos', ko: 'Mata-mata', done: 'Encerrado' };
  let picked = new Set();

  /* ---------- lógica ---------- */
  const koWin = m => !done(m) ? null : m.hs > m.as ? 'a' : m.as > m.hs ? 'b' : m.pen || null;
  const slot = (t, s) => s.p || (s.w ? winner(t, t.ko.find(x => x.id === s.w)) : null);
  const winner = (t, m) => { const w = koWin(m); return w ? slot(t, m[w]) : null; };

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
    const add = (a, b, hs, as) => { if (a === id) { g += hs; j++; } if (b === id) { g += as; j++; } };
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
    const F = { id: 'F', stage: 'F', label: 'Final', a: { w: 'S1' }, b: { w: 'S2' } };
    t.ko = n === 4
      ? [{ id: 'S1', stage: 'S', label: 'Semifinal 1', a: sd(1), b: sd(4) }, { id: 'S2', stage: 'S', label: 'Semifinal 2', a: sd(2), b: sd(3) }, F]
      : [{ id: 'QA', stage: 'Q', label: 'Jogo A', a: sd(3), b: sd(6) }, { id: 'QB', stage: 'Q', label: 'Jogo B', a: sd(4), b: sd(5) },
         { id: 'S1', stage: 'S', label: 'Semifinal 1', a: sd(1), b: { w: 'QB' } }, { id: 'S2', stage: 'S', label: 'Semifinal 2', a: sd(2), b: { w: 'QA' } }, F];
    t.ko.forEach(m => { m.hs = null; m.as = null; m.pen = null; });
    t.koSize = n; syncChampion(t);
  }

  const resetAfter = (t, id) => t.ko.forEach(x => { if (x.a.w === id || x.b.w === id) { x.hs = x.as = x.pen = null; resetAfter(t, x.id); } });

  // Declara o campeão pela final e mantém a entrada automática no Hall.
  function syncChampion(t) {
    const fin = t.ko.find(m => m.stage === 'F'), w = fin ? winner(t, fin) : null, hid = 'auto-' + t.id;
    const old = S().hall.find(h => h.id === hid);
    S().hall = S().hall.filter(h => h.id !== hid);
    t.champion = w;
    if (w) S().hall.push({ id: hid, auto: true, playerId: w, player: lbl(w), edition: t.name, year: old ? old.year : new Date().getFullYear(), team: t.draws[w] || '', note: old ? old.note : '' });
  }

  function newPlayer(name, nick) {
    const p = { id: Store.uid(), name, nick, goals: 0, games: 0 };
    S().players.push(p); Store.save(); return p;
  }

  /* ---------- telas ---------- */
  function renderCamp() {
    const el = $('#camp'), t = T();
    if (!t) {
      if (!adm()) { el.innerHTML = '<h2>Campeonato</h2><p class="mut">Nenhum campeonato em andamento. Volte quando o admin abrir a próxima edição.</p>'; return; }
      el.innerHTML = `<h2>Novo campeonato</h2>
        <div class="form"><label>Nome da edição<input id="tName" value="Campeonato ${new Date().getFullYear()}"></label>
        <label>Formato<select id="tMode"><option value="1">Turno único</option><option value="2">Turno e returno</option></select></label></div>
        <fieldset><legend>Participantes (4 a 12)</legend>
        <div class="picks">${S().players.map(p => `<label class="pick"><input type="checkbox" data-pick="${p.id}" ${picked.has(p.id) ? 'checked' : ''}>${esc(lbl(p.id))}</label>`).join('') || '<p class="mut">Nenhum jogador salvo ainda. Cadastre abaixo.</p>'}</div>
        <div class="form"><input id="npName" placeholder="Novo jogador" aria-label="Nome do novo jogador"><input id="npNick" placeholder="Apelido (opcional)" aria-label="Apelido"><button class="btn alt" id="npAdd">Cadastrar</button></div></fieldset>
        <button class="btn" id="tCreate">Criar campeonato</button><p class="err" id="tErr"></p>`;
      el.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick));
      $('#npAdd').onclick = () => { const n = $('#npName').value.trim(); if (n) { picked.add(newPlayer(n, $('#npNick').value.trim()).id); render(); } };
      $('#tCreate').onclick = () => {
        const ids = [...picked].filter(P);
        if (ids.length < 4 || ids.length > Math.min(12, CONFIG.TEAMS.length)) { $('#tErr').textContent = 'Escolha entre 4 e 12 participantes para poder montar o mata-mata.'; return; }
        S().tournament = { id: Store.uid(), name: $('#tName').value.trim() || 'Campeonato', double: $('#tMode').value === '2', players: ids, draws: {}, matches: [], ko: [], koSize: 0, champion: null };
        picked = new Set(); Store.save(); render();
      };
      return;
    }
    const ph = phase(t), next = t.players.find(id => !t.draws[id]), wheel = ph === 'draw' && adm();
    el.innerHTML = `<h2>${esc(t.name)}</h2><p class="mut">${PHASE[ph]}, ${t.players.length} jogadores, ${t.double ? 'turno e returno' : 'turno único'}</p>
      ${t.champion ? `<p class="champ">Campeão: <b>${esc(lbl(t.champion))}</b> com ${esc(team(t.champion))}</p>` : ''}
      ${ph === 'draw' && !adm() ? '<p class="mut">O admin está sorteando os times.</p>' : ''}
      <div class="${wheel ? 'split' : ''}">
      ${wheel ? `<div><p>Sorteando para <b>${esc(lbl(next))}</b></p><div class="wheel"><canvas id="wheel" width="640" height="640" aria-label="Roleta de times"></canvas><i class="ptr"></i></div><button class="btn big" id="spin">Girar roleta</button><p id="spinMsg" class="champ" aria-live="polite" hidden></p></div>` : ''}
      <div><ul class="draws">${t.players.map(id => `<li><span>${esc(lbl(id))}</span><b>${esc(team(id)) || '<i class="mut">aguardando</i>'}</b></li>`).join('')}</ul>
      ${adm() ? `<div class="acts">${ph === 'done' ? '<button class="btn" id="tArchive">Encerrar e arquivar</button>' : ''}<button class="btn alt danger" id="tReset">Reiniciar campeonato</button></div>` : ''}</div></div>`;
    if (wheel) {
      const used = Object.values(t.draws), R = Roulette.create($('#wheel'));
      R.setTeams(CONFIG.TEAMS.filter(x => !used.includes(x.name)));
      $('#spin').onclick = async e => {
        e.target.disabled = true;
        const tm = await R.spin();
        t.draws[next] = tm.name;
        const m = $('#spinMsg'); m.hidden = false; m.textContent = `${lbl(next)} ficou com ${tm.name}!`;
        if (!t.players.some(id => !t.draws[id])) genMatches(t);
        Store.save(); setTimeout(render, 1800);
      };
    }
    const rs = $('#tReset'), ar = $('#tArchive');
    if (rs) rs.onclick = () => {
      if (!confirm('Reiniciar o campeonato? Sorteio, placares e mata-mata serão apagados.')) return;
      S().hall = S().hall.filter(h => h.id !== 'auto-' + t.id); S().tournament = null; Store.save(); render();
    };
    if (ar) ar.onclick = () => {
      if (!confirm('Arquivar o campeonato? Gols e jogos serão somados aos perfis e o campeão fica no Hall.')) return;
      t.players.forEach(id => { const p = P(id), s = live(t, id); p.goals += s.g; p.games += s.j; });
      S().tournament = null; Store.save(); render();
    };
  }

  function renderTable() {
    const el = $('#tabela'), t = T();
    if (!t || phase(t) === 'draw') { el.innerHTML = '<h2>Classificação</h2><p class="mut">A tabela aparece depois do sorteio.</p>'; return; }
    el.innerHTML = `<h2>Classificação</h2><div class="scroll"><table><thead><tr><th>#</th><th class="nm">Jogador</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th></tr></thead><tbody>
      ${standings(t).map((x, i) => `<tr class="${i < 4 ? 'q' : i < 6 ? 'q2' : ''}"><td>${i + 1}</td><td class="nm">${esc(lbl(x.id))}<small>${esc(team(x.id))}</small></td><td class="pts">${x.P}</td><td>${x.J}</td><td>${x.V}</td><td>${x.E}</td><td>${x.D}</td><td>${x.GP}</td><td>${x.GC}</td><td>${x.SG}</td></tr>`).join('')}
      </tbody></table></div><small>Faixa escura: Top 4. Faixa clara: 5º e 6º (Top 6). Desempate: pontos, saldo, gols pró.</small>`;
  }

  const progress = () => { const t = T(), el = $('#gProg'); if (t && el) el.textContent = `${t.matches.filter(done).length} de ${t.matches.length} jogos com placar`; };

  function renderGames() {
    const el = $('#jogos'), t = T();
    if (!t || !t.matches.length) { el.innerHTML = '<h2>Jogos</h2><p class="mut">Os confrontos são gerados quando o sorteio termina.</p>'; return; }
    const sc = (m, k) => adm() ? `<input class="n" type="number" min="0" inputmode="numeric" data-g="${m.id}" data-side="${k}" value="${m[k] ?? ''}" aria-label="Gols">` : `<span>${m[k] ?? '–'}</span>`;
    el.innerHTML = `<h2>Jogos</h2><p class="mut" id="gProg"></p>${t.matches.map(m => `<div class="m"><span class="r">${esc(lbl(m.a))}<small>${esc(team(m.a))}</small></span><span class="sc">${sc(m, 'hs')}x${sc(m, 'as')}</span><span>${esc(lbl(m.b))}<small>${esc(team(m.b))}</small></span></div>`).join('')}`;
    progress();
  }

  function koCard(t, m) {
    const ids = [slot(t, m.a), slot(t, m.b)], ready = ids[0] && ids[1], w = koWin(m);
    const row = (s, side, i) => {
      const id = ids[i], k = side === 'a' ? 'hs' : 'as';
      const who = id
        ? `<div class="who">${s.seed ? `<span class="seed">${s.seed}º</span>` : ''}<span>${esc(lbl(id))}<small>${esc(team(id))}</small>${m.stage === 'S' && t.koSize === 6 && s.seed ? '<em>vaga direta</em>' : ''}</span></div>`
        : `<div class="who mut">Vencedor ${esc(t.ko.find(x => x.id === s.w).label)}</div>`;
      const score = adm() && ready ? `<input class="n" type="number" min="0" inputmode="numeric" data-ko="${m.id}" data-side="${k}" value="${m[k] ?? ''}" aria-label="Gols">` : `<b>${m[k] ?? ''}</b>`;
      return `<div class="row ${w === side ? 'win' : ''}">${who}${score}</div>`;
    };
    let pen = '';
    if (ready && done(m) && m.hs === m.as) {
      pen = adm()
        ? `<select data-ko="${m.id}" data-side="pen" aria-label="Vencedor nos pênaltis"><option value="">Vencedor nos pênaltis</option><option value="a" ${m.pen === 'a' ? 'selected' : ''}>${esc(lbl(ids[0]))}</option><option value="b" ${m.pen === 'b' ? 'selected' : ''}>${esc(lbl(ids[1]))}</option></select>`
        : m.pen ? `<small class="pen">Pênaltis: ${esc(lbl(ids[m.pen === 'a' ? 0 : 1]))}</small>` : '';
    }
    return `<div class="bm"><h3>${esc(m.label)}</h3>${row(m.a, 'a', 0)}${row(m.b, 'b', 1)}${pen}</div>`;
  }

  function renderKO() {
    const el = $('#ko'), t = T();
    if (!t || phase(t) === 'draw') { el.innerHTML = '<h2>Mata-mata</h2><p class="mut">O chaveamento aparece depois da fase de grupos.</p>'; return; }
    const ctl = adm() ? `<div class="acts">${[4, 6].map(n => `<button class="btn alt" data-gen="${n}" ${t.players.length < n ? 'disabled' : ''}>${t.ko.length ? 'Mudar para' : 'Gerar'} Top ${n}</button>`).join('')}</div>` : '';
    if (!t.ko.length) el.innerHTML = '<h2>Mata-mata</h2><p class="mut">Definido ao fim da fase de grupos: Top 4 (semifinais) ou Top 6 (quartas para 3º ao 6º; 1º e 2º esperam nas semifinais).</p>' + ctl;
    else {
      const cols = [['Q', 'Quartas'], ['S', 'Semifinais'], ['F', 'Final']].filter(([s]) => t.ko.some(m => m.stage === s));
      el.innerHTML = `<h2>Mata-mata</h2><div class="bracket">${cols.map(([s, n]) => `<div class="bcol"><h3>${n}</h3><div class="mlist">${t.ko.filter(m => m.stage === s).map(m => koCard(t, m)).join('')}</div></div>`).join('')}</div>` + ctl;
    }
    el.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => {
      const n = +b.dataset.gen, pend = t.matches.filter(m => !done(m)).length;
      const msg = t.ko.length ? 'Isso apaga os placares do mata-mata atual. Continuar?' : pend ? `Ainda há ${pend} jogo(s) sem placar na fase de grupos. Gerar mesmo assim?` : '';
      if (msg && !confirm(msg)) return;
      genKO(t, n); Store.save(); render();
    });
  }

  function renderProfiles() {
    const el = $('#perfis'), t = T();
    el.innerHTML = `<h2>Perfis</h2>${adm() ? '<div class="form"><input id="pName" placeholder="Novo jogador" aria-label="Nome"><input id="pNick" placeholder="Apelido" aria-label="Apelido"><button class="btn alt" id="pAdd">Cadastrar</button></div>' : ''}
      <div class="profiles">${S().players.map(p => {
        const s = t ? live(t, p.id) : { g: 0, j: 0 }, titles = S().hall.filter(h => h.playerId === p.id).length;
        return `<article class="prof"><h3>${esc(p.name)}</h3><p class="mut">${esc(p.nick || '')}</p><dl><div><dt>Gols</dt><dd>${p.goals + s.g}</dd></div><div><dt>Jogos</dt><dd>${p.games + s.j}</dd></div><div><dt>Títulos</dt><dd>${titles}</dd></div></dl>${adm() ? `<button class="link" data-edit="${p.id}">Editar</button><button class="link" data-del="${p.id}">Excluir</button>` : ''}</article>`;
      }).join('') || '<p class="mut">Nenhum jogador cadastrado.</p>'}</div>`;
    const add = $('#pAdd');
    if (add) add.onclick = () => { const n = $('#pName').value.trim(); if (n) { newPlayer(n, $('#pNick').value.trim()); render(); } };
    el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const p = P(b.dataset.edit), n = prompt('Nome do jogador:', p.name);
      if (n === null) return;
      p.name = n.trim() || p.name;
      const k = prompt('Apelido (opcional):', p.nick || ''); if (k !== null) p.nick = k.trim();
      Store.save(); render();
    });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const p = P(b.dataset.del);
      if (t && t.players.includes(p.id)) { alert('Esse jogador está no campeonato atual. Reinicie o campeonato antes de excluir.'); return; }
      if (confirm(`Excluir o perfil de ${p.name}?`)) { S().players = S().players.filter(x => x !== p); picked.delete(p.id); Store.save(); render(); }
    });
  }

  function render() { renderCamp(); renderTable(); renderGames(); renderKO(); renderProfiles(); }

  // Placares: só o admin recebe campos de edição; a mudança atualiza tabela e perfis sem duplicar contagem.
  document.addEventListener('change', e => {
    const d = e.target.dataset, t = T();
    if (!adm() || !t) return;
    const num = v => v === '' ? null : Math.max(0, parseInt(v, 10) || 0);
    if (d.g) {
      t.matches.find(x => x.id === d.g)[d.side] = num(e.target.value);
      Store.save(); renderTable(); renderProfiles(); progress();
    } else if (d.ko) {
      const m = t.ko.find(x => x.id === d.ko), before = winner(t, m);
      if (d.side === 'pen') m.pen = e.target.value || null;
      else { m[d.side] = num(e.target.value); if (m.hs !== m.as) m.pen = null; }
      if (winner(t, m) !== before) resetAfter(t, m.id);
      syncChampion(t); Store.save(); render();
    }
  });

  Store.init().then(() => Store.mount(render));
})();
