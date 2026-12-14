(() => {
  const S = () => Store.state;
  function render() {
    const H = [...S().hall].sort((a, b) => (b.year || 0) - (a.year || 0));
    $('#gallery').innerHTML = H.map(h => {
      const p = S().players.find(x => x.id === h.playerId);
      return `<article class="trophy"><div class="yr">${esc(h.year || '')}</div>${Store.avatar(p, { name: h.player, foto: h.foto, size: 'lg', crown: true })}<h2 class="hn">${esc(p ? p.name : h.player)}</h2><span class="badge">Campeão</span><p class="ht">${esc(h.team)}</p><p class="he">${esc(h.edition)}</p>${h.note ? `<p class="hnote">${esc(h.note)}</p>` : ''}${Store.isAdmin() && !h.auto ? `<button class="link" data-rm="${h.id}">Remover</button>` : ''}</article>`;
    }).join('') || '<p class="lead">Nenhum campeão registrado ainda. O primeiro nome entra aqui quando uma final for decidida.</p>';
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
      if (confirm('Remover este campeão do Hall?')) { S().hall = S().hall.filter(h => h.id !== b.dataset.rm); Store.save(); render(); }
    });

    const f = $('#hallForm');
    if (!Store.isAdmin()) { f.innerHTML = ''; return; }
    f.innerHTML = `<h2>Registrar campeão de edição antiga</h2><form class="form" id="hf">
      <label>Jogador<select id="hP">${S().players.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}<option value="">Outro (digite ao lado)</option></select></label>
      <label>Nome, se for outro<input id="hN"></label>
      <label>Edição<input id="hE" required placeholder="Ex.: Copa de Verão"></label>
      <label>Ano<input id="hY" type="number" value="${new Date().getFullYear()}"></label>
      <label>Time campeão<input id="hT" list="teamsDl"></label><datalist id="teamsDl">${Store.allTeamNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>Observação<input id="hO"></label>
      <label>Foto (arquivo, opcional)<input id="hF" type="file" accept="image/*"></label>
      <label>Foto (URL, opcional)<input id="hU" placeholder="https://..."></label>
      <button class="btn" type="submit">Registrar campeão</button></form>`;
    $('#hf').onsubmit = async e => {
      e.preventDefault();
      const pid = $('#hP').value, name = $('#hN').value.trim(), p = S().players.find(x => x.id === pid);
      if (!p && !name) { alert('Escolha um jogador ou digite o nome.'); return; }
      const f = $('#hF').files[0], foto = f ? await Store.imgToData(f).catch(() => '') : $('#hU').value.trim();
      S().hall.push({ id: Store.uid(), foto, playerId: p ? p.id : null, player: p ? p.name : name, edition: $('#hE').value.trim(), year: parseInt($('#hY').value, 10) || null, team: $('#hT').value.trim(), note: $('#hO').value.trim() });
      Store.save(); render();
    };
  }
  Store.init().then(() => Store.mount(render));
})();
