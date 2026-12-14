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

  function newPlayer(name, nick, foto) {
    const p = { id: Store.uid(), name, nick, foto: foto || '', goals: 0, games: 0 };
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
      ${t.champion ? `<div class="champbox">${Store.avatar(P(t.champion), { size: 'lg', crown: true })}<div><small>Campeão</small><b>${esc(lbl(t.champion))}</b><span>com ${esc(team(t.champion))}</span><button class="link" id="replay" type="button">Rever celebração</button></div></div>` : ''}
      ${ph === 'draw' && !adm() ? '<p class="mut">O admin está sorteando os times.</p>' : ''}
      <div class="${wheel ? 'split' : ''}">
      ${wheel ? `<div><p class="who-now">Sorteando para ${Store.avatar(P(next), { size: 'sm' })}<b>${esc(lbl(next))}</b></p><div class="wheel"><canvas id="wheel" width="640" height="640" aria-label="Roleta de times"></canvas><i class="ptr"></i></div><button class="btn big" id="spin">Girar roleta</button><p id="spinMsg" class="champ" aria-live="polite" hidden></p></div>` : ''}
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
    const rp = $('#replay'); if (rp) rp.onclick = () => fx(t.champion);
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
        ? `<div class="who">${s.seed ? `<span class="seed">${s.seed}º</span>` : ''}<span>${esc(lbl(id))}<small>${esc(team(id))}</small></span></div>`
        : `<div class="who mut"><span>Vencedor ${esc(t.ko.find(x => x.id === s.w).label)}</span></div>`;
      const score = adm() && ready ? `<input class="n" type="number" min="0" inputmode="numeric" data-ko="${m.id}" data-side="${k}" value="${m[k] ?? ''}" aria-label="Gols">` : `<b>${m[k] ?? ''}</b>`;
      return `<div class="row ${w === side ? 'win' : ''}">${who}${score}</div>`;
    };
    let pen = '';
    if (ready && done(m) && m.hs === m.as) {
      pen = adm()
        ? `<select data-ko="${m.id}" data-side="pen" aria-label="Vencedor nos pênaltis"><option value="">Vencedor nos pênaltis</option><option value="a" ${m.pen === 'a' ? 'selected' : ''}>${esc(lbl(ids[0]))}</option><option value="b" ${m.pen === 'b' ? 'selected' : ''}>${esc(lbl(ids[1]))}</option></select>`
        : m.pen ? `<small class="pen">Pênaltis: ${esc(lbl(ids[m.pen === 'a' ? 0 : 1]))}</small>` : '';
    }
    return `<div class="bm ${m.stage === 'F' ? 'fin' : ''}" data-m="${m.id}"><h3>${m.stage === 'F' ? 'Grande Final' : esc(m.label)}</h3>${row(m.a, 'a', 0)}${row(m.b, 'b', 1)}${pen}</div>`;
  }

  // Conectores do diagrama: lê a posição real dos cards e liga cada jogo ao seguinte (esquerda e direita rumo à final).
  function drawLinks() {
    const bk = document.querySelector('.bk'), t = T();
    if (!bk || !t) return;
    const svg = bk.querySelector('.bk-svg');
    if (getComputedStyle(svg).display === 'none') return;
    const R = bk.getBoundingClientRect();
    const rel = r => ({ l: r.left - R.left, r: r.right - R.left, t: r.top - R.top, b: r.bottom - R.top, cx: (r.left + r.right) / 2 - R.left, cy: (r.top + r.bottom) / 2 - R.top });
    const box = id => { const e = bk.querySelector(`.bm[data-m="${id}"]`); return e && rel(e.getBoundingClientRect()); };
    let h = '';
    t.ko.forEach(m => ['a', 'b'].forEach(k => {
      const s = m[k]; if (!s.w) return;
      const a = box(s.w), b = box(m.id); if (!a || !b) return;
      const right = a.cx < b.cx, x1 = right ? a.r : a.l, x2 = right ? b.l : b.r, xm = (x1 + x2) / 2;
      h += `<path class="${winner(t, t.ko.find(x => x.id === s.w)) ? 'on' : ''}" d="M${x1} ${a.cy}H${xm}V${b.cy}H${x2}"/>`;
    }));
    bk.querySelectorAll('.bye').forEach(c => {
      const b = box(c.dataset.to); if (!b) return;
      const a = rel(c.getBoundingClientRect());
      h += `<path class="on" d="M${b.cx} ${a.b}V${b.t}"/>`;
    });
    svg.setAttribute('width', bk.scrollWidth); svg.setAttribute('height', bk.scrollHeight);
    svg.innerHTML = h;
  }
  let ro = null;
  window.addEventListener('resize', () => requestAnimationFrame(drawLinks));

  function renderKO() {
    const el = $('#ko'), t = T();
    if (!t || phase(t) === 'draw') { el.innerHTML = '<h2>Mata-mata</h2><p class="mut">O chaveamento aparece depois da fase de grupos.</p>'; return; }
    const ctl = adm() ? `<div class="acts">${[4, 6].map(n => `<button class="btn alt" data-gen="${n}" ${t.players.length < n ? 'disabled' : ''}>${t.ko.length ? 'Mudar para' : 'Gerar'} Top ${n}</button>`).join('')}</div>` : '';
    if (!t.ko.length) el.innerHTML = '<h2>Mata-mata</h2><p class="mut">Definido ao fim da fase de grupos: Top 4 (semifinais) ou Top 6 (quartas para 3º ao 6º; 1º e 2º esperam nas semifinais).</p>' + ctl;
    else {
      // Espelhado: lado esquerdo e direito convergem para a Grande Final no centro.
      const order = t.koSize === 6 ? ['QB', 'S1', 'F', 'S2', 'QA'] : ['S1', 'F', 'S2'], cw = t.champion;
      const col = id => {
        const m = t.ko.find(x => x.id === id);
        const bye = t.koSize === 6 && m.stage === 'S' ? `<div class="bye" data-to="${m.id}"><b>${m.a.seed}º ${esc(lbl(m.a.p))}</b><small>vaga direta na semifinal</small></div>` : '';
        const under = m.stage === 'F' && cw ? `<div class="under">${Store.avatar(P(cw), { size: 'md', crown: true })}<b>${esc(lbl(cw))}</b><small>${esc(team(cw))}</small></div>` : '';
        return `<div class="bcol st-${m.stage}"><div class="bn">${bye}${koCard(t, m)}${under}</div></div>`;
      };
      el.innerHTML = `<h2>Mata-mata</h2><div class="bk-scroll"><div class="bk k${t.koSize}${cw ? ' has-champ' : ''}"><svg class="bk-svg" aria-hidden="true"></svg>${order.map(col).join('')}</div></div>` + ctl;
      const bk = el.querySelector('.bk');
      if (window.ResizeObserver) { ro = ro || new ResizeObserver(() => requestAnimationFrame(drawLinks)); ro.disconnect(); ro.observe(bk); }
      requestAnimationFrame(drawLinks);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawLinks);
    }
    el.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => {
      const n = +b.dataset.gen, pend = t.matches.filter(m => !done(m)).length;
      const msg = t.ko.length ? 'Isso apaga os placares do mata-mata atual. Continuar?' : pend ? `Ainda há ${pend} jogo(s) sem placar na fase de grupos. Gerar mesmo assim?` : '';
      if (msg && !confirm(msg)) return;
      genKO(t, n); Store.save(); render();
    });
  }

  // Cabeçalho da gaveta: só nome do campeonato e status; clicar expande/recolhe.
  function renderHead() {
    const t = T(), open = t ? !!Store.getUi('open') : true;
    $('#gaveta').classList.toggle('open', open);
    $('#gaveta').classList.toggle('won', !!(t && t.champion));
    $('#gHead').setAttribute('aria-expanded', open);
    $('#gTitle').innerHTML = t ? esc(t.name) + (t.champion ? '<img class="crown-s" src="assets/coroa-campeao.png" alt="">' : '') : 'Campeonato';
    $('#gStatus').innerHTML = t
      ? (t.champion ? `Campeão: <b>${esc(lbl(t.champion))}</b>` : `Em andamento <span>· ${PHASE[phase(t)]}</span>`)
      : 'Nenhum campeonato em andamento';
  }

  // Celebração do campeão: coroa subindo e descendo + confete leve. Fecha ao clicar, Esc ou botão.
  function fx(id) {
    const el = $('#champFx'), p = P(id); if (!p) return;
    const cores = ['#FFFFFF', '#7fb297', '#D4AF37', '#F5F7F6'];
    const cf = Array.from({ length: 34 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 3).toFixed(2)}s;animation-duration:${(3 + Math.random() * 3).toFixed(2)}s;background:${cores[i % 4]}"></i>`).join('');
    el.innerHTML = `<div class="cf-confetti" aria-hidden="true">${cf}</div><div class="cf-card" role="dialog" aria-modal="true" aria-label="Campeão"><p class="cf-k">Grande campeão</p>${Store.avatar(p, { size: 'xl', crown: true })}<h2>${esc(lbl(id))}</h2><p>${esc(team(id))}</p><button class="btn" id="cfX" type="button">Fechar</button></div>`;
    el.hidden = false; $('#cfX').focus();
  }
  const closeFx = () => { const e = $('#champFx'); e.hidden = true; e.innerHTML = ''; };

  function renderProfiles() {
    const el = $('#perfis'), t = T();
    el.innerHTML = `<div class="ph"><h2>Perfis</h2><button class="x" id="perfX" type="button" aria-label="Fechar perfis">×</button></div>${adm() ? '<div class="form"><input id="pName" placeholder="Novo jogador" aria-label="Nome"><input id="pNick" placeholder="Apelido" aria-label="Apelido"><input id="pFile" type="file" accept="image/*" aria-label="Foto (opcional)"><button class="btn alt" id="pAdd">Cadastrar</button></div>' : ''}
      <div class="profiles">${S().players.map(p => {
        const s = t ? live(t, p.id) : { g: 0, j: 0 }, titles = S().hall.filter(h => h.playerId === p.id).length;
        return `<article class="prof">${Store.avatar(p, { size: 'md', crown: titles > 0 })}<div class="pi"><h3>${esc(p.name)}</h3><p class="mut">${esc(p.nick || '')}</p></div><dl><div><dt>Gols</dt><dd>${p.goals + s.g}</dd></div><div><dt>Jogos</dt><dd>${p.games + s.j}</dd></div><div><dt>Títulos</dt><dd>${titles}</dd></div></dl>${adm() ? `<div class="pa"><button class="link" data-edit="${p.id}">Editar</button><button class="link" data-foto="${p.id}">Foto</button><button class="link" data-url="${p.id}">Foto (URL)</button>${p.foto ? `<button class="link" data-nofoto="${p.id}">Sem foto</button>` : ''}<button class="link" data-del="${p.id}">Excluir</button><input type="file" accept="image/*" hidden data-file="${p.id}"></div>` : ''}</article>`;
      }).join('') || '<p class="mut">Nenhum jogador cadastrado.</p>'}</div>`;
    const add = $('#pAdd');
    if (add) add.onclick = async () => {
      const n = $('#pName').value.trim(), f = $('#pFile').files[0]; if (!n) return;
      newPlayer(n, $('#pNick').value.trim(), f ? await Store.imgToData(f).catch(() => '') : ''); render();
    };
    el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const p = P(b.dataset.edit), n = prompt('Nome do jogador:', p.name);
      if (n === null) return;
      p.name = n.trim() || p.name;
      const k = prompt('Apelido (opcional):', p.nick || ''); if (k !== null) p.nick = k.trim();
      Store.save(); render();
    });
    el.querySelectorAll('[data-foto]').forEach(b => b.onclick = () => el.querySelector(`[data-file="${b.dataset.foto}"]`).click());
    el.querySelectorAll('[data-url]').forEach(b => b.onclick = () => {
      const p = P(b.dataset.url), u = prompt('Endereço (URL) da foto:', /^data:/.test(p.foto || '') ? '' : (p.foto || ''));
      if (u === null) return;
      p.foto = u.trim(); Store.save(); render();
    });
    el.querySelectorAll('[data-nofoto]').forEach(b => b.onclick = () => { P(b.dataset.nofoto).foto = ''; Store.save(); render(); });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const p = P(b.dataset.del);
      if (t && t.players.includes(p.id)) { alert('Esse jogador está no campeonato atual. Reinicie o campeonato antes de excluir.'); return; }
      if (confirm(`Excluir o perfil de ${p.name}?`)) { S().players = S().players.filter(x => x !== p); picked.delete(p.id); Store.save(); render(); }
    });
  }

  function render() { renderHead(); renderCamp(); renderTable(); renderGames(); renderKO(); renderProfiles(); }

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
      t.matches.find(x => x.id === d.g)[d.side] = num(e.target.value);
      Store.save(); renderTable(); renderProfiles(); progress();
    } else if (d.ko) {
      const m = t.ko.find(x => x.id === d.ko), before = winner(t, m), hadChamp = t.champion;
      if (d.side === 'pen') m.pen = e.target.value || null;
      else { m[d.side] = num(e.target.value); if (m.hs !== m.as) m.pen = null; }
      if (winner(t, m) !== before) resetAfter(t, m.id);
      syncChampion(t); Store.save(); render();
      if (t.champion && t.champion !== hadChamp) fx(t.champion);
    }
  });

  document.addEventListener('click', e => {
    const side = $('#perfAside'), set = o => { side.classList.toggle('open', o); $('#scrim').hidden = !o; $('#perfOpen').setAttribute('aria-expanded', o); };
    if (e.target.closest('#perfOpen')) set(true);
    else if (e.target.closest('#perfX') || e.target.id === 'scrim') set(false);
    const f = $('#champFx');
    if (!f.hidden && (e.target === f || e.target.id === 'cfX')) closeFx();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    closeFx(); $('#perfAside').classList.remove('open'); $('#scrim').hidden = true;
  });
  $('#gHead').onclick = () => {
    if (!T()) return;
    Store.setUi('open', !Store.getUi('open')); renderHead();
    setTimeout(drawLinks, 480);
  };

  Store.init().then(() => Store.mount(render));
})();
