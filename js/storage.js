const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Store = (() => {
  const LS = 'fifa26-estado', SS = 'fifa26-admin';
  const blank = () => ({ updatedAt: 0, players: [], tournament: null, hall: [] });
  const api = { state: blank(), draft: false };
  api.uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
  api.isAdmin = () => { try { return sessionStorage.getItem(SS) === '1'; } catch (e) { return false; } };

  // Lê o JSON público; se o navegador do admin tiver uma versão local mais nova, usa a local.
  api.init = async () => {
    let remote = blank(), local = null;
    try {
      const r = await fetch(CONFIG.STATE_URL + '?v=' + Date.now(), { cache: 'no-store' });
      if (r.ok) remote = { ...blank(), ...(await r.json()) };
    } catch (e) {}
    try { local = JSON.parse(localStorage.getItem(LS)); } catch (e) {}
    api.draft = !!(local && local.updatedAt > (remote.updatedAt || 0));
    api.state = api.draft ? { ...blank(), ...local } : remote;
  };

  api.save = () => {
    api.state.updatedAt = Date.now();
    api.draft = true;
    try { localStorage.setItem(LS, JSON.stringify(api.state)); } catch (e) {}
    const n = $('#draftNote'); if (n) n.hidden = false;
  };

  api.exportJson = () => {
    const blob = new Blob([JSON.stringify(api.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'estado-campeonato.json';
    document.body.append(a); a.click(); a.remove();
  };

  // Liga o botão "Acesso Admin" e o modal de PIN. onAuth roda a cada login/logout.
  api.mount = onAuth => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = '<form class="login"><h3>Acesso Admin</h3><label>PIN<input type="password" id="pin" autocomplete="off"></label><p class="err" id="pinErr"></p><div class="acts"><button type="submit" class="btn">Entrar</button><button type="button" class="btn alt" id="pinX">Cancelar</button></div></form>';
    document.body.append(dlg);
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
    $('#exportBtn').onclick = api.exportJson;
    paint();
  };
  return api;
})();
