const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Store = (() => {
  const LS = 'fifa26-estado', SS = 'fifa26-admin', UIK = 'fifa26-ui', LK = 'fifa26-';
  const CFG = () => window.CONFIG || {};
  const blank = () => ({ updatedAt: 0, players: [], tournament: null, hall: [], ui: { open: false } });
  const api = { state: blank(), draft: false };
  api.uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
  api.isAdmin = () => { try { return sessionStorage.getItem(SS) === '1'; } catch (e) { return false; } };

  const arr = v => Array.isArray(v) ? v : [];
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const str = v => v == null ? '' : String(v);

  // Deixa qualquer JSON (antigo, incompleto ou com campos null) num formato seguro para as telas.
  api.normalize = raw => {
    const s = obj(raw), out = { ...blank(), ...s };
    out.updatedAt = Number(s.updatedAt) || 0;
    out.players = arr(s.players).filter(p => p && p.id != null).map(p => ({ ...p, name: str(p.name), nick: str(p.nick), foto: str(p.foto), goals: Number(p.goals) || 0, games: Number(p.games) || 0 }));
    out.hall = arr(s.hall).filter(h => h && typeof h === 'object').map((h, i) => ({ ...h, id: h.id != null ? h.id : 'hall-' + i, team: str(h.team), edition: str(h.edition), player: str(h.player) }));
    out.ui = { ...blank().ui, ...obj(s.ui) };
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
    // Estado de gaveta aberta/fechada: preferência do visitante, não conta como alteração publicável.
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

  api.save = () => {
    api.state.updatedAt = Date.now();
    api.draft = true;
    try { localStorage.setItem(LS, JSON.stringify(api.state)); } catch (e) {}
    const n = $('#draftNote'); if (n) n.hidden = false;
  };

  api.exportJson = () => {
    const out = { ...api.state, ui: { ...obj(api.state.ui), open: false } };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'estado-campeonato.json';
    document.body.append(a); a.click(); a.remove();
  };

  // Liga o botão "Acesso Admin" e o modal de PIN. onAuth roda a cada login/logout.
  api.mount = onAuth => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = '<form class="login"><h3>Acesso Admin</h3><label>PIN<input type="password" id="pin" autocomplete="off"></label><p class="err" id="pinErr"></p><div class="acts"><button type="submit" class="btn">Entrar</button><button type="button" class="btn alt" id="pinX">Cancelar</button></div></form>';
    document.body.append(dlg);
    // Páginas sem o link "Resenha" no menu (ex.: Hall dos Campeões) ganham o atalho para index.html#resenha.
    const nav = document.querySelector('header nav');
    if (nav && CFG().RESENHA_ATIVA !== false && !nav.querySelector('[data-view="resenha"]')) {
      const a = document.createElement('a'); a.href = 'index.html#resenha'; a.textContent = 'Resenha';
      nav.insertBefore(a, nav.querySelector('a[href*="hall"]'));
    }
    const paint = () => {
      const on = api.isAdmin();
      document.body.classList.toggle('is-admin', on);
      $('#adminBtn').textContent = on ? 'Sair do Admin' : 'Acesso Admin';
      const n = $('#draftNote'); if (n) n.hidden = !(on && api.draft);
      onAuth && onAuth();
    };
    $('#adminBtn').onclick = () => {
      if (api.isAdmin()) { sessionStorage.removeItem(SS); paint(); }
      else { $('#pin').value = ''; $('#pinErr').textContent = ''; dlg.showModal(); $('#pin').focus(); }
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
