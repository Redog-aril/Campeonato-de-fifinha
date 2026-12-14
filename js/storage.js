const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Store = (() => {
  const LS = 'fifa26-estado', SS = 'fifa26-admin', UIK = 'fifa26-ui';
  const blank = () => ({ updatedAt: 0, players: [], tournament: null, hall: [], ui: {} });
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
    // Estado de gaveta aberta/fechada: preferência do visitante, não conta como alteração publicável.
    try { api.state.ui = { ...(api.state.ui || {}), ...(JSON.parse(localStorage.getItem(UIK)) || {}) }; } catch (e) {}
  };

  api.getUi = k => (api.state.ui || {})[k];
  api.setUi = (k, v) => {
    api.state.ui = { ...(api.state.ui || {}), [k]: v };
    try { localStorage.setItem(UIK, JSON.stringify({ ...(JSON.parse(localStorage.getItem(UIK)) || {}), [k]: v })); } catch (e) {}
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
    const out = { ...api.state, ui: { ...(api.state.ui || {}), open: false } };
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
