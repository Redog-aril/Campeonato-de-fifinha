const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Store = (() => {
  const LS = 'fifa26-estado', SS = 'fifa26-admin', UIK = 'fifa26-ui', LK = 'fifa26-';
  const CFG = () => window.CONFIG || {};
  const arr = v => Array.isArray(v) ? v : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const str = v => v == null ? '' : String(v);

  /* ---------- Presets da roleta (Clubes e Seleções) ---------- */
  const PRESETS = {
    clubes: { label: 'Clubes', noun: 'clube', items: ['Real Madrid', 'PSG', 'Liverpool', 'Roma', 'Atlético de Madrid', 'Barcelona', 'Manchester City', 'Manchester United', 'Bayern de Munique', 'Arsenal', 'Chelsea', 'Real Betis', 'Inter de Milão'] },
    selecoes: { label: 'Seleções', noun: 'seleção', items: ['Brasil', 'Itália', 'França', 'Argentina', 'Inglaterra', 'Alemanha', 'Espanha', 'Portugal'] }
  };
  // Texto curto para caber na fatia da roleta (o nome completo continua sendo o que vale no sorteio).
  const SHORT = { 'Manchester City': 'Man. City', 'Manchester United': 'Man. United', 'Bayern de Munique': 'Bayern', 'Paris Saint-Germain': 'PSG', 'Atlético de Madrid': 'Atlético', 'Inter de Milão': 'Inter', 'Bayer Leverkusen': 'Leverkusen', 'FC Barcelona': 'Barcelona' };
  const keyOf = s => str(s).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  // Tira espaços sobrando e nomes repetidos (ignora maiúsculas e acentos), mantendo a primeira ocorrência.
  const dedupe = list => {
    const seen = new Set(), out = [];
    arr(list).forEach(x => { const n = str(x).trim().replace(/\s+/g, ' '), k = keyOf(n); if (n && !seen.has(k)) { seen.add(k); out.push(n); } });
    return out;
  };
  const defRoulette = () => ({ preset: 'clubes', lists: { clubes: PRESETS.clubes.items.slice(), selecoes: PRESETS.selecoes.items.slice() } });
  const normRoulette = raw => {
    const r = obj(raw), l = obj(r.lists), d = defRoulette();
    return { preset: r.preset === 'selecoes' ? 'selecoes' : 'clubes', lists: { clubes: Array.isArray(l.clubes) ? dedupe(l.clubes) : d.lists.clubes, selecoes: Array.isArray(l.selecoes) ? dedupe(l.selecoes) : d.lists.selecoes } };
  };

  const blank = () => ({ updatedAt: 0, players: [], tournament: null, pastTournaments: [], roulette: defRoulette(), hall: [], ui: { open: false } });
  const api = { state: blank(), draft: false, PRESETS, SHORT, dedupe, defRoulette, normRoulette };
  api.uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
  api.isAdmin = () => { try { return sessionStorage.getItem(SS) === '1'; } catch (e) { return false; } };
  api.toTeams = list => dedupe(list).map(n => ({ name: n, short: SHORT[n] || n }));
  // Todos os nomes de times/seleções conhecidos (para sugestões de digitação).
  api.allTeamNames = () => dedupe([].concat(api.state.roulette.lists.clubes, api.state.roulette.lists.selecoes, PRESETS.clubes.items, PRESETS.selecoes.items, arr(CFG().TEAMS).map(t => t && t.name)));

  // Deixa qualquer JSON (antigo, incompleto ou com campos null) num formato seguro para as telas.
  api.normalize = raw => {
    const s = obj(raw), out = { ...blank(), ...s };
    out.updatedAt = Number(s.updatedAt) || 0;
    out.players = arr(s.players).filter(p => p && p.id != null).map(p => ({ ...p, name: str(p.name), nick: str(p.nick), foto: str(p.foto), goals: Number(p.goals) || 0, games: Number(p.games) || 0 }));
    out.hall = arr(s.hall).filter(h => h && typeof h === 'object').map((h, i) => ({ ...h, id: h.id != null ? h.id : 'hall-' + i, team: str(h.team), edition: str(h.edition), player: str(h.player) }));
    out.ui = { ...blank().ui, ...obj(s.ui) };
    out.roulette = normRoulette(s.roulette);
    out.pastTournaments = arr(s.pastTournaments).filter(p => p && typeof p === 'object' && !Array.isArray(p)).map((p, i) => ({
      ...p,
      id: p.id != null ? p.id : 'past-' + i,
      name: str(p.name) || 'Campeonato',
      year: Number(p.year) || null,
      archivedAt: Number(p.archivedAt) || 0,
      champion: str(p.champion), championId: p.championId != null ? p.championId : null, championTeam: str(p.championTeam),
      runnerUp: str(p.runnerUp) || arr(p.ko).filter(m => m && m.stage === 'F' && p.champion).map(m => m.a === p.champion ? str(m.b) : m.b === p.champion ? str(m.a) : '')[0] || '',
      runnerUpId: p.runnerUpId ?? null, third: str(p.third), thirdId: p.thirdId ?? null,
      double: !!p.double, koSize: Number(p.koSize) || 0, played: Number(p.played) || 0, total: Number(p.total) || 0,
      table: arr(p.table).filter(r => r && typeof r === 'object').map(r => ({ ...r, name: str(r.name), team: str(r.team) })),
      ko: arr(p.ko).filter(m => m && typeof m === 'object').map(m => ({ ...m, label: str(m.label), a: str(m.a), b: str(m.b), ta: str(m.ta), tb: str(m.tb), hs: m.hs ?? null, as: m.as ?? null, pen: m.pen ? str(m.pen) : null }))
    }));
    const t = s.tournament;
    if (t && typeof t === 'object' && !Array.isArray(t)) {
      const slotOk = x => x && typeof x === 'object';
      const ok = m => m && m.id != null && slotOk(m.a) && slotOk(m.b);
      out.tournament = {
        ...t,
        id: t.id != null ? t.id : api.uid(),
        name: str(t.name) || 'Campeonato',
        double: !!t.double,
        players: arr(t.players),
        draws: obj(t.draws),
        teamList: dedupe(t.teamList),
        preset: t.preset === 'selecoes' ? 'selecoes' : t.preset === 'clubes' ? 'clubes' : '',
        matches: arr(t.matches).filter(m => m && m.a != null && m.b != null).map(m => ({ ...m, hs: m.hs ?? null, as: m.as ?? null })),
        ko: arr(t.ko).filter(ok).map(m => ({ ...m, hs: m.hs ?? null, as: m.as ?? null, pen: m.pen ?? null })),
        koSize: Number(t.koSize) || 0,
        champion: t.champion != null && t.champion !== '' ? t.champion : null
      };
    } else out.tournament = null;
    return out;
  };

  // Guarda coisas só do navegador (ex.: aba Resenha). Fica fora do estado oficial e do JSON exportado.
  api.local = {
    get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(LK + k)); return v == null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(LK + k, JSON.stringify(v)); } catch (e) {} }
  };

  // Lê o JSON público; se o navegador do admin tiver uma versão local mais nova, usa a local.
  api.init = async () => {
    let remote = blank(), local = null;
    try {
      const base = CFG().STATE_URL || 'data/estado-campeonato.json';
      const r = await fetch(base + (base.includes('?') ? '&' : '?') + 'v=' + Date.now(), { cache: 'no-store' });
      if (r.ok) remote = api.normalize(await r.json());
    } catch (e) {}
    try { local = JSON.parse(localStorage.getItem(LS)); } catch (e) {}
    api.draft = !!(local && typeof local === 'object' && Number(local.updatedAt) > (remote.updatedAt || 0));
    api.state = api.draft ? api.normalize(local) : remote;
    // Estado de gaveta aberta/fechada e sub-aba: preferência do visitante, não conta como alteração publicável.
    try { api.state.ui = { ...api.state.ui, ...obj(JSON.parse(localStorage.getItem(UIK))) }; } catch (e) {}
  };

  api.getUi = k => obj(api.state.ui)[k];
  api.setUi = (k, v) => {
    api.state.ui = { ...obj(api.state.ui), [k]: v };
    try { localStorage.setItem(UIK, JSON.stringify({ ...obj(JSON.parse(localStorage.getItem(UIK))), [k]: v })); } catch (e) {}
  };

  // Redimensiona/recorta a foto (quadrada) e devolve base64 JPEG leve para guardar no perfil/JSON.
  api.imgToData = (file, size = 192) => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const im = new Image(); im.onerror = rej;
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = size;
        const m = Math.min(im.width, im.height);
        c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, size, size);
        res(c.toDataURL('image/jpeg', .72));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });

  api.initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  // Avatar com foto (ou iniciais) e, se crown=true, a coroa animada subindo e descendo.
  api.avatar = (p, o = {}) => {
    const foto = (p && p.foto) || o.foto || '', name = p ? p.name : (o.name || '');
    return `<span class="av ${o.size || ''}${o.crown ? ' crowned' : ''}"><span class="avi"><span>${esc(api.initials(name))}</span>${foto ? `<img src="${esc(foto)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>${o.crown ? '<img class="crown" src="assets/coroa-campeao.png" alt="">' : ''}</span>`;
  };

  // Aviso de "alterações locais não publicadas": fica no rodapé do menu, com um ponto no botão ☰.
  api.paintDraft = () => {
    const on = api.isAdmin() && api.draft;
    const n = $('#draftNote'); if (n) n.hidden = !on;
    const b = $('#menuBtn'); if (b) b.classList.toggle('dot', on);
  };

  api.save = () => {
    api.state.updatedAt = Date.now();
    api.draft = true;
    try { localStorage.setItem(LS, JSON.stringify(api.state)); } catch (e) {}
    api.paintDraft();
  };

  api.exportJson = () => {
    const out = { ...api.state, ui: { open: false } };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'estado-campeonato.json';
    document.body.append(a); a.click(); a.remove();
  };

  // Fundo escuro único para menu e painel de perfis: aparece se qualquer um dos dois estiver aberto.
  api.syncScrim = () => {
    const any = !!document.querySelector('.menu.open, .side.open');
    const s = $('#scrim'); if (s) s.hidden = !any;
    document.body.classList.toggle('noscroll', any);
  };

  api.setMenu = open => {
    const m = $('#menu'), b = $('#menuBtn'); if (!m || !b) return;
    const was = m.classList.contains('open');
    m.classList.toggle('open', open);
    b.setAttribute('aria-expanded', open);
    api.syncScrim();
    if (open) { const x = m.querySelector('.x'); if (x) x.focus(); }
    else if (was && m.contains(document.activeElement)) b.focus();
  };

  // Liga o menu lateral ☰, o botão de Admin (no rodapé do menu) e o modal de PIN. onAuth roda a cada login/logout.
  api.mount = onAuth => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = '<form class="login"><h3>Acesso Admin</h3><label>PIN<input type="password" id="pin" autocomplete="off"></label><p class="err" id="pinErr"></p><div class="acts"><button type="submit" class="btn">Entrar</button><button type="button" class="btn alt" id="pinX">Cancelar</button></div></form>';
    document.body.append(dlg);

    const menu = $('#menu'), burger = $('#menuBtn');
    if (burger) burger.onclick = () => api.setMenu(!(menu && menu.classList.contains('open')));
    if (menu) {
      menu.addEventListener('click', e => { if (e.target.closest('a') || e.target.closest('.x')) api.setMenu(false); });
      // Mantém o Tab dentro do menu enquanto ele está aberto.
      menu.addEventListener('keydown', e => {
        if (e.key !== 'Tab' || !menu.classList.contains('open')) return;
        const f = [...menu.querySelectorAll('a[href],button:not([disabled])')].filter(x => x.offsetParent !== null);
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      });
      const hallLink = menu.querySelector('[data-page="hall"]');
      if (hallLink && document.body.classList.contains('hall')) { hallLink.classList.add('on'); hallLink.setAttribute('aria-current', 'page'); }
      const nr = $('#navRes'); if (nr) nr.hidden = CFG().RESENHA_ATIVA === false;
    }
    const sc = $('#scrim'); if (sc) sc.addEventListener('click', () => api.setMenu(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') api.setMenu(false); });

    const paint = () => {
      const on = api.isAdmin();
      document.body.classList.toggle('is-admin', on);
      const ab = $('#adminBtn'); if (ab) ab.textContent = on ? 'Sair do Admin' : 'Acesso Admin';
      api.paintDraft();
      onAuth && onAuth();
    };
    $('#adminBtn').onclick = () => {
      if (api.isAdmin()) { sessionStorage.removeItem(SS); paint(); }
      else { api.setMenu(false); $('#pin').value = ''; $('#pinErr').textContent = ''; dlg.showModal(); $('#pin').focus(); }
    };
    dlg.querySelector('form').onsubmit = e => {
      e.preventDefault();
      if ($('#pin').value === CONFIG.ADMIN_PIN) { sessionStorage.setItem(SS, '1'); dlg.close(); paint(); }
      else $('#pinErr').textContent = 'PIN incorreto. Tente de novo.';
    };
    $('#pinX').onclick = () => dlg.close();
    const ex = $('#exportBtn'); if (ex) ex.onclick = api.exportJson;
    paint();
  };
  return api;
})();
