(() => {
  const S = () => Store.state, adm = () => Store.isAdmin(), T = () => S().tournament || null;
  const CFG = () => window.CONFIG || {};
  const TEAMS = () => (Array.isArray(CFG().TEAMS) ? CFG().TEAMS : []).filter(x => x && x.name);
  const P = id => S().players.find(p => p.id === id);
  const lbl = id => { const p = P(id); return p ? p.name + (p.nick ? ` (${p.nick})` : '') : '?'; };
  const team = id => (T() && T().draws && T().draws[id]) || '';
  const done = m => m.hs != null && m.as != null;
  const phase = t => t.players.some(id => !t.draws[id]) ? 'draw' : !t.ko.length ? 'groups' : t.champion ? 'done' : 'ko';
  const PHASE = { draw: 'Sorteio', groups: 'Fase de grupos', ko: 'Mata-mata', done: 'Encerrado' };
  let picked = new Set();

  /* ---------- lógica ---------- */
  const koWin = m => !done(m) ? null : m.hs > m.as ? 'a' : m.as > m.hs ? 'b' : m.pen || null;
  const slot = (t, s) => { if (!s) return null; if (s.p) return s.p; const m = s.w ? t.ko.find(x => x.id === s.w) : null; return m ? winner(t, m) : null; };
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

  // Roleta com redesenho quando a fonte do texto termina de carregar (evita fatias com fonte errada).
  function mkWheel(canvas, teams) {
    const w = Roulette.create(canvas);
    let cur = teams; w.setTeams(cur);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (canvas.isConnected) w.setTeams(cur); });
    return { setTeams(t) { cur = t; w.setTeams(t); }, spin: () => w.spin() };
  }

  /* ---------- telas ---------- */
  function renderCamp() {
    const el = $('#camp'), t = T();
    if (!t) {
      const vazio = `<h2>Nenhum campeonato em andamento</h2><p class="mut">${adm() ? 'Crie a próxima edição abaixo.' : 'Quando o admin abrir a próxima edição, a tabela, os jogos e o mata-mata aparecem aqui. Enquanto isso, a aba <a href="#resenha" class="lnk">Resenha</a> está liberada para sorteios entre amigos.'}</p>`;
      if (!adm()) { el.innerHTML = vazio; return; }
      el.innerHTML = vazio + `<div class="form"><label>Nome da edição<input id="tName" value="Campeonato ${new Date().getFullYear()}"></label>
        <label>Formato<select id="tMode"><option value="1">Turno único</option><option value="2">Turno e returno</option></select></label></div>
        <fieldset><legend>Participantes (4 a 12)</legend>
        <div class="picks">${S().players.map(p => `<label class="pick"><input type="checkbox" data-pick="${esc(p.id)}" ${picked.has(p.id) ? 'checked' : ''}>${esc(lbl(p.id))}</label>`).join('') || '<p class="mut">Nenhum jogador salvo ainda. Cadastre abaixo.</p>'}</div>
        <div class="form"><input id="npName" placeholder="Novo jogador" aria-label="Nome do novo jogador"><input id="npNick" placeholder="Apelido (opcional)" aria-label="Apelido"><button class="btn alt" id="npAdd">Cadastrar</button></div></fieldset>
        <button class="btn" id="tCreate">Criar campeonato</button><p class="err" id="tErr"></p>`;
      el.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick));
      $('#npAdd').onclick = () => { const n = $('#npName').value.trim(); if (n) { picked.add(newPlayer(n, $('#npNick').value.trim()).id); render(); } };
      $('#tCreate').onclick = () => {
        const ids = [...picked].filter(P);
        if (ids.length < 4 || ids.length > Math.min(12, TEAMS().length)) { $('#tErr').textContent = 'Escolha entre 4 e 12 participantes (e tenha times suficientes no config) para montar o mata-mata.'; return; }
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
      const used = Object.values(t.draws), R = mkWheel($('#wheel'), TEAMS().filter(x => !used.includes(x.name)));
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
    el.hidden = !t;
    if (!t) { el.innerHTML = ''; return; }
    if (phase(t) === 'draw') { el.innerHTML = '<h2>Classificação</h2><p class="mut">A tabela aparece depois do sorteio.</p>'; return; }
    el.innerHTML = `<h2>Classificação</h2><div class="scroll"><table><thead><tr><th>#</th><th class="nm">Jogador</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th></tr></thead><tbody>
      ${standings(t).map((x, i) => `<tr class="${i < 4 ? 'q' : i < 6 ? 'q2' : ''}"><td>${i + 1}</td><td class="nm">${esc(lbl(x.id))}<small>${esc(team(x.id))}</small></td><td class="pts">${x.P}</td><td>${x.J}</td><td>${x.V}</td><td>${x.E}</td><td>${x.D}</td><td>${x.GP}</td><td>${x.GC}</td><td>${x.SG}</td></tr>`).join('')}
      </tbody></table></div><small>Faixa escura: Top 4. Faixa clara: 5º e 6º (Top 6). Desempate: pontos, saldo, gols pró.</small>`;
  }

  const progress = () => { const t = T(), el = $('#gProg'); if (t && el) el.textContent = `${t.matches.filter(done).length} de ${t.matches.length} jogos com placar`; };

  function renderGames() {
    const el = $('#jogos'), t = T();
    el.hidden = !t;
    if (!t) { el.innerHTML = ''; return; }
    if (!t.matches.length) { el.innerHTML = '<h2>Jogos</h2><p class="mut">Os confrontos são gerados quando o sorteio termina.</p>'; return; }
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
        : `<div class="who mut"><span>Vencedor ${esc((t.ko.find(x => x.id === s.w) || {}).label || '')}</span></div>`;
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
    el.hidden = !t;
    if (!t) { el.innerHTML = ''; return; }
    if (phase(t) === 'draw') { el.innerHTML = '<h2>Mata-mata</h2><p class="mut">O chaveamento aparece depois da fase de grupos.</p>'; return; }
    const ctl = adm() ? `<div class="acts">${[4, 6].map(n => `<button class="btn alt" data-gen="${n}" ${t.players.length < n ? 'disabled' : ''}>${t.ko.length ? 'Mudar para' : 'Gerar'} Top ${n}</button>`).join('')}</div>` : '';
    if (!t.ko.length) el.innerHTML = '<h2>Mata-mata</h2><p class="mut">Definido ao fim da fase de grupos: Top 4 (semifinais) ou Top 6 (quartas para 3º ao 6º; 1º e 2º esperam nas semifinais).</p>' + ctl;
    else {
      // Espelhado: lado esquerdo e direito convergem para a Grande Final no centro.
      const order = t.koSize === 6 ? ['QB', 'S1', 'F', 'S2', 'QA'] : ['S1', 'F', 'S2'], cw = t.champion;
      const col = id => {
        const m = t.ko.find(x => x.id === id); if (!m) return '';
        const bye = t.koSize === 6 && m.stage === 'S' && m.a.p ? `<div class="bye" data-to="${m.id}"><b>${m.a.seed}º ${esc(lbl(m.a.p))}</b><small>vaga direta na semifinal</small></div>` : '';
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
    const t = T(), open = t ? !!Store.getUi('open') : true, g = $('#gaveta');
    g.classList.toggle('open', open);
    g.classList.toggle('empty', !t);
    g.classList.toggle('won', !!(t && t.champion));
    $('#gHead').setAttribute('aria-expanded', open);
    $('#gHead').disabled = !t;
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

  /* ---------- Resenha / Sorteio (fora do campeonato oficial) ----------
     Nada aqui chama Store.save(), mexe em players/tournament/hall ou entra no JSON exportado.
     O que o visitante sorteia fica só no navegador dele (chave própria em localStorage). */
  const resOn = () => CFG().RESENHA_ATIVA !== false;
  const resOpen = () => CFG().RESENHA_PUBLICA !== false || adm();
  const rnd = n => { const lim = 0x100000000 - (0x100000000 % n), b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= lim); return b[0] % n; };
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const RD = (() => {
    const d = Store.local.get('resenha', {}), o = d && typeof d === 'object' ? d : {};
    return {
      mode: o.mode === 'jogos' ? 'jogos' : 'roleta',
      who: typeof o.who === 'string' ? o.who : '',
      norepeat: o.norepeat !== false,
      withTeams: o.withTeams !== false,
      names: Array.isArray(o.names) ? o.names.filter(x => typeof x === 'string' && x.trim()).slice(0, 24) : [],
      hist: Array.isArray(o.hist) ? o.hist.filter(h => h && h.team).slice(0, 20) : [],
      used: Array.isArray(o.used) ? o.used.filter(x => typeof x === 'string') : [],
      games: null, wheel: null, spinning: false, refilled: false
    };
  })();
  const rSave = () => Store.local.set('resenha', { mode: RD.mode, who: RD.who, norepeat: RD.norepeat, withTeams: RD.withTeams, names: RD.names, hist: RD.hist, used: RD.used });

  // Times ainda disponíveis na roleta de resenha; se todos já saíram, reabastece.
  function rPool() {
    const all = TEAMS();
    if (!RD.norepeat) return all;
    const free = all.filter(x => !RD.used.includes(x.name));
    if (free.length || !all.length) return free;
    RD.used = []; RD.refilled = true; rSave();
    return all;
  }

  // Sorteia confrontos entre os nomes (e, se pedido, um time para cada um). Quem sobra descansa.
  function rDraw() {
    const names = shuffle(RD.names), pool = TEAMS(), rest = names.length % 2 ? names.pop() : null;
    let bag = [];
    const nextTeam = () => { if (!pool.length) return ''; if (!bag.length) bag = shuffle(pool); return bag.pop().name; };
    const games = [];
    for (let i = 0; i < names.length; i += 2) games.push({ a: names[i], b: names[i + 1], ta: RD.withTeams ? nextTeam() : '', tb: RD.withTeams ? nextTeam() : '' });
    RD.games = { games, rest, restTeam: rest && RD.withTeams ? nextTeam() : '' };
  }

  const gamesText = () => !RD.games ? '' : RD.games.games.map(g => `${g.a}${g.ta ? ' (' + g.ta + ')' : ''} x ${g.b}${g.tb ? ' (' + g.tb + ')' : ''}`).concat(RD.games.rest ? [`Folga: ${RD.games.rest}${RD.games.restTeam ? ' (' + RD.games.restTeam + ')' : ''}`] : []).join('\n');

  function renderResenha() {
    const el = $('#rBody'); if (!el || RD.spinning) return;
    if (!resOpen()) {
      el.innerHTML = '<div class="card"><h2>Resenha restrita</h2><p class="mut">Os sorteios de resenha estão liberados só para o admin. Use "Acesso Admin" no topo da página.</p></div>';
      return;
    }
    const pn = S().players.map(p => p.name).filter(Boolean);
    el.innerHTML = `<p class="rs-note">Aqui é só resenha: nada do que for sorteado conta para a tabela, gols, jogos, títulos ou o Hall dos Campeões.</p>
      <div class="card"><div class="rs-tabs" role="tablist" aria-label="Tipo de sorteio">
        <button type="button" role="tab" data-rmode="roleta" aria-selected="${RD.mode === 'roleta'}">Time para um jogador</button>
        <button type="button" role="tab" data-rmode="jogos" aria-selected="${RD.mode === 'jogos'}">Confrontos rápidos</button></div>
      <div id="rPane">${RD.mode === 'roleta' ? paneRoleta(pn) : paneJogos(pn)}</div></div>`;
    el.querySelectorAll('[data-rmode]').forEach(b => b.onclick = () => { RD.mode = b.dataset.rmode; rSave(); renderResenha(); });
    RD.mode === 'roleta' ? bindRoleta() : bindJogos();
  }

  function paneRoleta(pn) {
    const total = TEAMS().length;
    if (!total) return '<p class="mut">Nenhum time configurado em js/config.js (CONFIG.TEAMS).</p>';
    return `<div class="rs-split"><div>
      <label class="rs-who">Quem vai girar?<input id="rWho" list="rPlayers" maxlength="40" autocomplete="off" placeholder="Nome do jogador ou convidado" value="${esc(RD.who)}"></label><datalist id="rPlayers">${pn.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="wheel lg"><canvas id="rWheel" width="640" height="640" aria-label="Roleta de times"></canvas><i class="ptr"></i></div>
      <label class="chk"><input type="checkbox" id="rNoRep" ${RD.norepeat ? 'checked' : ''}>Não repetir times já sorteados</label>
      <button class="btn big" id="rSpin" type="button">Girar roleta</button>
      <p id="rMsg" class="champ" aria-live="polite" hidden></p></div>
      <div><h3>Sorteados na resenha</h3><ul class="draws" id="rHist"></ul><p class="mut" id="rLeft"></p>
      <div class="acts"><button class="btn alt" id="rClear" type="button">Limpar sorteados</button></div></div></div>`;
  }

  function paintHist() {
    const h = $('#rHist'); if (!h) return;
    h.innerHTML = RD.hist.map(x => `<li><span>${esc(x.who || 'Alguém')}</span><b>${esc(x.team)}</b></li>`).join('') || '<li class="mut">Nada sorteado ainda.</li>';
    const left = RD.norepeat ? TEAMS().filter(x => !RD.used.includes(x.name)).length : TEAMS().length;
    $('#rLeft').textContent = RD.norepeat ? `${left} de ${TEAMS().length} times ainda na roleta.` : `Todos os ${TEAMS().length} times na roleta.`;
  }

  function bindRoleta() {
    if (!$('#rWheel')) return;
    RD.wheel = mkWheel($('#rWheel'), rPool());
    paintHist();
    $('#rWho').oninput = e => { RD.who = e.target.value; rSave(); };
    $('#rNoRep').onchange = e => { RD.norepeat = e.target.checked; rSave(); RD.wheel.setTeams(rPool()); paintHist(); };
    $('#rClear').onclick = () => { RD.hist = []; RD.used = []; rSave(); RD.wheel.setTeams(rPool()); const m = $('#rMsg'); m.hidden = true; paintHist(); };
    $('#rSpin').onclick = async () => {
      RD.refilled = false;
      const pool = rPool();
      if (!pool.length) return;
      RD.wheel.setTeams(pool);
      const btn = $('#rSpin'), who = $('#rWho').value.trim().slice(0, 40), m = $('#rMsg');
      RD.spinning = true; btn.disabled = true; $('#rWho').disabled = true; $('#rNoRep').disabled = true; m.hidden = true;
      const tm = await RD.wheel.spin();
      RD.spinning = false;
      RD.who = who; RD.hist.unshift({ who, team: tm.name, at: Date.now() }); RD.hist = RD.hist.slice(0, 20);
      if (!RD.used.includes(tm.name)) RD.used.push(tm.name);
      rSave();
      m.hidden = false; m.textContent = (who ? `${who} ficou com ${tm.name}!` : `Time sorteado: ${tm.name}!`) + (RD.refilled ? ' Todos os times já tinham saído, a roleta foi reabastecida.' : '');
      btn.disabled = false; $('#rWho').disabled = false; $('#rNoRep').disabled = false;
      paintHist();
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
    g.innerHTML = games.map(x => `<div class="m"><span class="r">${esc(x.a)}<small>${esc(x.ta)}</small></span><span class="sc">x</span><span>${esc(x.b)}<small>${esc(x.tb)}</small></span></div>`).join('')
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

  /* ---------- troca de visão: Campeonato x Resenha ---------- */
  let view = null;
  const viewFromHash = () => location.hash === '#resenha' && resOn() ? 'resenha' : 'campeonato';
  function syncView(scroll) {
    const v = viewFromHash(), changed = v !== view, isR = v === 'resenha';
    view = v;
    $('#gaveta').hidden = isR;
    $('#resenha').hidden = !isR;
    const nr = $('#navRes'); if (nr) nr.hidden = !resOn();
    document.querySelectorAll('nav [data-view]').forEach(a => {
      const on = a.dataset.view === v;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (isR) renderResenha();
    else if (changed) requestAnimationFrame(drawLinks);
    if (scroll && changed) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => syncView(true));

  function render() { renderHead(); renderCamp(); renderTable(); renderGames(); renderKO(); renderProfiles(); syncView(false); }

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

  const setSide = o => {
    $('#perfAside').classList.toggle('open', o); $('#scrim').hidden = !o; $('#perfOpen').setAttribute('aria-expanded', o);
    if (o) { const x = $('#perfX'); if (x) x.focus(); } else if (document.activeElement && $('#perfAside').contains(document.activeElement)) $('#perfOpen').focus();
  };
  document.addEventListener('click', e => {
    if (e.target.closest('#perfOpen')) setSide(true);
    else if (e.target.closest('#perfX') || e.target.id === 'scrim') setSide(false);
    const f = $('#champFx');
    if (!f.hidden && (e.target === f || e.target.id === 'cfX')) closeFx();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    closeFx(); setSide(false);
  });
  $('#gHead').onclick = () => {
    if (!T()) return;
    Store.setUi('open', !Store.getUi('open')); renderHead();
    setTimeout(drawLinks, 480);
  };

  Store.init().then(() => Store.mount(render));
})();
