// ── Impostazioni → Token GitHub ───────────────────────────────────────────────

function _renderTokenSection() {
  const root = document.getElementById('cfg-token-root');
  if (!root) return;
  const saved = localStorage.getItem('github_token') || '';
  root.innerHTML = `
    <p class="b-sec" style="margin-top:0">token github — aggiorna dati</p>
    <div class="b-panel" style="padding:1rem 1.25rem;display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div style="display:flex;flex-direction:column;gap:5px;flex:1;min-width:220px">
        <label style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text2);letter-spacing:.06em">
          Personal Access Token (scope: workflow)
        </label>
        <input type="password" id="cfg-github-token" class="filter-input" style="width:100%;font-family:monospace"
          value="${saved}" placeholder="ghp_…">
      </div>
      <button class="btn-nuova-stat" onclick="salvaGithubToken()" style="flex-shrink:0">
        Salva token
      </button>
      <span id="cfg-token-status" style="font-size:13px;color:var(--text2);align-self:center">
        ${saved ? '✓ Token configurato' : '— Non configurato'}
      </span>
    </div>`;
}

function salvaGithubToken() {
  const val = document.getElementById('cfg-github-token')?.value.trim() || '';
  if (val) {
    localStorage.setItem('github_token', val);
  } else {
    localStorage.removeItem('github_token');
  }
  const status = document.getElementById('cfg-token-status');
  if (status) status.textContent = val ? '✓ Salvato' : '— Rimosso';
}

// ── Impostazioni → Soglia ordinato oltre mese ────────────────────────────────
// Ordini con consegna prevista entro l'N-esimo giorno lavorativo del mese
// successivo contano nel fatturato stimato del mese corrente (migration 013).

const OLTRE_MESE_CHIAVE = 'oltre_mese_soglia_gg_lavorativi';

async function _renderOltreMeseSection() {
  const root = document.getElementById('cfg-oltre-mese-root');
  if (!root) return;
  let soglia = 2;
  try {
    const { data } = await sb.from('impostazioni_app').select('valore').eq('chiave', OLTRE_MESE_CHIAVE).maybeSingle();
    if (data?.valore != null) soglia = Number(data.valore);
  } catch (e) { console.error('Errore lettura soglia oltre mese:', e); }
  root.innerHTML = `
    <p class="b-sec" style="margin-top:0">fatturato stimato — ordinato oltre mese</p>
    <div class="b-panel" style="padding:1rem 1.25rem;display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div style="display:flex;flex-direction:column;gap:5px;flex:1;min-width:220px">
        <label for="cfg-oltre-soglia" style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text2);letter-spacing:.06em">
          Conta nel mese le consegne fino al giorno lavorativo n° del mese dopo
        </label>
        <input type="number" id="cfg-oltre-soglia" class="filter-input" min="0" max="10" step="1" style="width:100px" value="${soglia}">
        <span style="font-size:12px;color:var(--text2)">0 = non includere l'oltre mese. Dai dati storici: 1°-2° giorno quasi sempre fatturato nel mese, 3° circa metà, dal 4° quasi mai.</span>
      </div>
      <button class="btn-nuova-stat" onclick="salvaSogliaOltreMese()" style="flex-shrink:0">Salva soglia</button>
      <span id="cfg-oltre-status" style="font-size:13px;color:var(--text2);align-self:center"></span>
    </div>`;
}

async function salvaSogliaOltreMese() {
  const status = document.getElementById('cfg-oltre-status');
  const val = parseInt(document.getElementById('cfg-oltre-soglia')?.value, 10);
  if (!Number.isInteger(val) || val < 0 || val > 10) {
    if (status) status.textContent = 'Valore tra 0 e 10';
    return;
  }
  const { error } = await sb.from('impostazioni_app').upsert(
    { chiave: OLTRE_MESE_CHIAVE, valore: val, updated_at: new Date().toISOString() },
    { onConflict: 'chiave' }
  );
  if (status) status.textContent = error ? 'Errore: ' + error.message : '✓ Salvato';
}

// ── Impostazioni → Gestione clienti ──────────────────────────────────────────

let _cfgRows      = [];
let _cfgQuery     = '';
let _cfgSettori   = [];   // [{id, nome}]
let _cfgCategorie = [];   // [{id, nome}]

async function _loadLookups() {
  if (_cfgSettori.length && _cfgCategorie.length) return;
  const [sRes, cRes] = await Promise.all([
    sb.from('settori').select('id, nome').order('nome'),
    sb.from('categorie').select('id, nome').order('nome'),
  ]);
  _cfgSettori   = sRes.data  || [];
  _cfgCategorie = cRes.data  || [];
}

async function loadImpostazioni() {
  if (typeof _renderNotificheSection === 'function') _renderNotificheSection();
  _renderTokenSection();
  _renderOltreMeseSection();
  loadGammaConfig();
  const root = document.getElementById('cfg-clienti-root');
  if (!root) return;
  root.innerHTML = '<div class="loading">Caricamento…</div>';

  try {
    const [rollingRes, cfgRes, clientiRes] = await Promise.all([
      sb.from('rolling_fatturato')
        .select('codice_cliente, ragione_sociale')
        .eq('data_aggiornamento', await getLatestRollingDate())
        .order('ragione_sociale'),
      sb.from('clienti_config').select('codice_cliente, ragione_sociale, attivo, note, ordina_di_persona'),
      sb.from('clienti').select('codice_cliente, ragione_sociale, indirizzo, civico, citta, provincia, cap, settore_id, categoria_id, attivo, solo_destinazione, settori(nome), categorie(nome)'),
      _loadLookups(),
    ]);

    const cfgMap = Object.fromEntries(
      (cfgRes.data || []).map(r => [String(r.codice_cliente), r])
    );
    const clientiMap = Object.fromEntries(
      (clientiRes.data || []).map(r => [String(r.codice_cliente), r])
    );

    const rollingCodes = new Set((rollingRes.data || []).map(r => String(r.codice_cliente)));
    const cfgCodes     = new Set((cfgRes.data || []).map(r => String(r.codice_cliente)));

    const onlyCfg = (cfgRes.data || [])
      .filter(r => !rollingCodes.has(String(r.codice_cliente)));

    const onlyClienti = (clientiRes.data || [])
      .filter(r => !rollingCodes.has(String(r.codice_cliente)) && !cfgCodes.has(String(r.codice_cliente)));

    const _mkRow = (codice, nome, cli, cfg) => ({
      codice,
      nome:              cfg?.ragione_sociale || nome || cli?.ragione_sociale || '—',
      citta:             cli?.citta      || '—',
      provincia:         cli?.provincia  || '',
      cap:               cli?.cap        || '',
      indirizzo:         cli?.indirizzo  || '',
      civico:            cli?.civico     || '',
      settoreId:         cli?.settore_id || null,
      settoreNome:       cli?.settori?.nome || '—',
      categoriaId:       cli?.categoria_id || null,
      categoriaNome:     cli?.categorie?.nome || '—',
      attivo:            cfg ? cfg.attivo : true,
      note:              cfg?.note || '',
      ordinaDiPersona:   cfg?.ordina_di_persona || false,
      soloDestinazione:  cli?.solo_destinazione || false,
      inCfg:             !!cfg,
      anagraficaAttiva:  cli ? cli.attivo : true,
      inAnag:            !!cli,
    });

    _cfgRows = [
      ...(rollingRes.data || []).map(r => {
        const cod = String(r.codice_cliente);
        return _mkRow(cod, r.ragione_sociale, clientiMap[cod], cfgMap[cod]);
      }),
      ...onlyCfg.map(r => {
        const cod = String(r.codice_cliente);
        return _mkRow(cod, r.ragione_sociale, clientiMap[cod], r);
      }),
      ...onlyClienti.map(r => _mkRow(String(r.codice_cliente), r.ragione_sociale, r, null)),
    ];

    _cfgQuery = '';
    _renderImpostazioni(root);
  } catch (err) {
    root.innerHTML = `<p style="color:var(--red);padding:1rem">Errore: ${err.message}</p>`;
  }
}

function _renderImpostazioni(root) {
  const esclusi      = _cfgRows.filter(r => !r.attivo).length;
  const disattivi    = _cfgRows.filter(r => !r.anagraficaAttiva).length;
  const diPersona    = _cfgRows.filter(r => r.ordinaDiPersona).length;
  const soloDest     = _cfgRows.filter(r => r.soloDestinazione).length;
  root.innerHTML = `
    <p class="b-sec">gestione clienti — inclusi/esclusi da dashboard e budget</p>
    <p style="font-size:12px;color:var(--text2);margin-bottom:1rem">
      <strong>Visibile</strong>: compare nella sezione Clienti.
      <strong>Dashboard</strong>: compare nel top-15 e nel budget.
      <strong>Solo DDT</strong>: destinazione pura, esclusa da statistiche e clienti.
      · <strong>${disattivi}</strong> disattivati · <strong>${esclusi}</strong> esclusi da dashboard
      · <strong>${diPersona}</strong> ordinano di persona · <strong>${soloDest}</strong> solo destinazione
    </p>
    <div class="cfg-toolbar" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:.75rem">
      <input type="text" class="b-srch" id="cfg-srch" placeholder="cerca cliente…"
        value="${_cfgQuery}" oninput="onCfgSearch(this.value)" style="flex:1;min-width:180px">
      <button class="btn-nuova-stat" onclick="openNuovoClienteModal()" style="white-space:nowrap">
        + Nuovo cliente
      </button>
    </div>
    <div class="b-panel" style="padding:.5rem 1rem;overflow-x:auto">
      <table class="b-tbl" id="cfg-table">
        <thead><tr>
          <th>Codice</th>
          <th>Ragione sociale</th>
          <th>Città</th>
          <th style="text-align:center">Visibile</th>
          <th style="text-align:center">Dashboard</th>
          <th style="text-align:center">Di persona</th>
          <th style="text-align:center">Solo DDT</th>
          <th>Note</th>
          <th></th>
        </tr></thead>
        <tbody id="cfg-tbody"></tbody>
      </table>
    </div>`;
  _renderCfgRows();
}

function _renderCfgRows() {
  const tbody = document.getElementById('cfg-tbody');
  if (!tbody) return;
  const q = _cfgQuery.toLowerCase();
  const visible = q
    ? _cfgRows.filter(r => r.nome.toLowerCase().includes(q) || r.codice.includes(q))
    : _cfgRows;

  if (!visible.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="padding:1.5rem;text-align:center;color:var(--text2)">Nessun cliente trovato</td></tr>`;
    return;
  }

  tbody.innerHTML = visible.map(r => `
    <tr class="${!r.anagraficaAttiva ? 'cfg-row-off' : r.soloDestinazione ? 'cfg-row-dest' : !r.attivo ? 'cfg-row-nodash' : ''}">
      <td style="font-size:12px;color:var(--text2)">${r.codice}</td>
      <td>${r.nome}</td>
      <td style="font-size:12px;color:var(--text2)">${r.citta}</td>
      <td style="text-align:center">
        <label class="cfg-toggle" title="${r.anagraficaAttiva ? 'Visibile in Clienti — clicca per disattivare' : 'Disattivato — clicca per riattivare'}">
          <input type="checkbox" ${r.anagraficaAttiva ? 'checked' : ''}
            onchange="toggleAnagraficaAttiva('${r.codice}', this.checked)">
          <span class="cfg-slider"></span>
        </label>
      </td>
      <td style="text-align:center">
        <label class="cfg-toggle" title="${r.attivo ? 'Clicca per escludere da dashboard' : 'Clicca per includere in dashboard'}">
          <input type="checkbox" ${r.attivo ? 'checked' : ''}
            onchange="toggleClienteAttivo('${r.codice}', this.checked)">
          <span class="cfg-slider"></span>
        </label>
      </td>
      <td style="text-align:center">
        <label class="cfg-toggle" title="${r.ordinaDiPersona ? 'Ordina di persona (clicca per rimuovere)' : 'Clicca per segnare come ordina di persona'}">
          <input type="checkbox" ${r.ordinaDiPersona ? 'checked' : ''}
            onchange="toggleOrdinaDiPersona('${r.codice}', this.checked)">
          <span class="cfg-slider"></span>
        </label>
      </td>
      <td style="text-align:center">
        <label class="cfg-toggle" title="${r.soloDestinazione ? 'Solo destinazione DDT — clicca per rimuovere' : 'Clicca per marcare come solo destinazione DDT'}">
          <input type="checkbox" ${r.soloDestinazione ? 'checked' : ''}
            onchange="toggleSoloDestinazione('${r.codice}', this.checked)">
          <span class="cfg-slider"></span>
        </label>
      </td>
      <td>
        <input class="cfg-note-inp" type="text" value="${r.note}"
          placeholder="es. filiale, intercompany…"
          onchange="saveClienteNote('${r.codice}', this.value)">
      </td>
      <td style="text-align:right;padding-right:4px">
        <button class="cfg-edit-btn" onclick="openEditClienteModal('${r.codice}')" title="Modifica anagrafica">
          <i class="ti ti-pencil"></i>
        </button>
      </td>
    </tr>`).join('');
}

// ── Toggle handlers ───────────────────────────────────────────────────────────

async function toggleAnagraficaAttiva(codice, attivo) {
  const row = _cfgRows.find(r => r.codice === codice);
  if (row) row.anagraficaAttiva = attivo;
  _renderCfgRows();
  try {
    await sb.from('clienti').update({ attivo }).eq('codice_cliente', codice);
    _clientiData = [];
  } catch (err) {
    if (row) row.anagraficaAttiva = !attivo;
    _renderCfgRows();
    console.error('Errore:', err.message);
  }
}

async function toggleClienteAttivo(codice, attivo) {
  const row = _cfgRows.find(r => r.codice === codice);
  if (row) { row.attivo = attivo; row.inCfg = true; }
  _renderCfgRows();
  try {
    const nome = row?.nome && row.nome !== '—' ? row.nome : null;
    await sb.from('clienti_config').upsert(
      { codice_cliente: codice, ragione_sociale: nome, attivo, note: row?.note || null,
        ordina_di_persona: row?.ordinaDiPersona || false },
      { onConflict: 'codice_cliente' }
    );
    _clientiEsclusi     = null;
    _ordinaDiPersonaSet = null;
    _rollingEnriched    = null;
  } catch (err) {
    console.error('Errore salvataggio:', err.message);
  }
}

async function toggleOrdinaDiPersona(codice, val) {
  const row = _cfgRows.find(r => r.codice === codice);
  if (row) { row.ordinaDiPersona = val; row.inCfg = true; }
  try {
    const nome = row?.nome && row.nome !== '—' ? row.nome : null;
    await sb.from('clienti_config').upsert(
      { codice_cliente: codice, ragione_sociale: nome, attivo: row?.attivo ?? true,
        note: row?.note || null, ordina_di_persona: val },
      { onConflict: 'codice_cliente' }
    );
    _ordinaDiPersonaSet = null;
    _rollingEnriched    = null;
  } catch (err) {
    console.error('Errore salvataggio:', err.message);
  }
}

async function toggleSoloDestinazione(codice, val) {
  const row = _cfgRows.find(r => r.codice === codice);
  if (row) row.soloDestinazione = val;
  _renderCfgRows();
  try {
    if (row?.inAnag) {
      await sb.from('clienti').update({ solo_destinazione: val }).eq('codice_cliente', codice);
    } else {
      // Cliente non ancora in anagrafica: crea il record minimo
      await sb.from('clienti').upsert(
        { codice_cliente: codice, ragione_sociale: row?.nome || codice, solo_destinazione: val, attivo: true },
        { onConflict: 'codice_cliente' }
      );
      if (row) row.inAnag = true;
    }
    _rollingEnriched = null;
  } catch (err) {
    if (row) row.soloDestinazione = !val;
    _renderCfgRows();
    console.error('Errore salvataggio:', err.message);
  }
}

async function saveClienteNote(codice, note) {
  const row = _cfgRows.find(r => r.codice === codice);
  if (row) row.note = note;
  try {
    await sb.from('clienti_config').upsert(
      { codice_cliente: codice, note: note || null, attivo: row?.attivo ?? true,
        ordina_di_persona: row?.ordinaDiPersona || false },
      { onConflict: 'codice_cliente' }
    );
  } catch (err) {
    console.error('Errore salvataggio nota:', err.message);
  }
}

function onCfgSearch(q) {
  _cfgQuery = q;
  _renderCfgRows();
}

// ── Impostazioni → Gestione gamma config ──────────────────────────────────────

let _gammaCfgRows = [];

async function loadGammaConfig() {
  const root = document.getElementById('cfg-gamma-root');
  if (!root) return;
  root.innerHTML = '<div class="loading">Caricamento gamma…</div>';
  try {
    const { data, error } = await sb.from('gamma_config')
      .select('id, settore, codice_articolo, nome_prodotto, tipo, immagine_url, ordine, attivo')
      .order('settore').order('ordine');
    if (error) throw error;
    _gammaCfgRows = data || [];
    _renderGammaConfig(root);
  } catch (err) {
    root.innerHTML = `<p style="color:var(--red);padding:1rem">Errore: ${err.message}</p>`;
  }
}

function _renderGammaConfig(root) {
  const settori = [...new Set(_gammaCfgRows.map(r => r.settore))].sort();
  root.innerHTML = `
    <p class="b-sec" style="margin-top:0">configurazione gamma per settore</p>
    <div class="b-panel" style="padding:1rem 1.25rem;margin-bottom:1rem">
      <p style="font-size:12px;color:var(--text2);margin-bottom:.75rem">
        Aggiungi prodotti target per settore. Compaiono nel dettaglio gamma di ogni cliente.
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr 1fr;gap:8px;align-items:end">
        <div><label class="cfg-lbl">Settore</label>
          <input id="gcfg-settore" class="filter-input" placeholder="es. ALIMENTARI" style="width:100%"></div>
        <div><label class="cfg-lbl">Nome prodotto</label>
          <input id="gcfg-nome" class="filter-input" placeholder="es. Ketchup 1kg" style="width:100%"></div>
        <div><label class="cfg-lbl">Codice articolo</label>
          <input id="gcfg-cod" class="filter-input" placeholder="es. KET001" style="width:100%"></div>
        <div><label class="cfg-lbl">Tipo</label>
          <input id="gcfg-tipo" class="filter-input" placeholder="es. Immancabile" style="width:100%"></div>
        <div><label class="cfg-lbl">URL immagine</label>
          <input id="gcfg-img" class="filter-input" placeholder="https://…" style="width:100%"></div>
      </div>
      <button class="btn-nuova-stat" style="margin-top:10px" onclick="addGammaProdotto()">+ Aggiungi prodotto</button>
    </div>
    ${settori.length ? settori.map(s => {
      const rows = _gammaCfgRows.filter(r => r.settore === s);
      return `<div class="b-panel" style="padding:.75rem 1rem;margin-bottom:.75rem">
        <p class="b-sec" style="margin-top:0;margin-bottom:.5rem">${s}</p>
        <table class="b-tbl" style="width:100%">
          <thead><tr><th>Nome prodotto</th><th>Codice</th><th>Tipo</th><th style="text-align:center">Attivo</th><th></th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td>${r.nome_prodotto}</td>
            <td style="font-size:12px;color:var(--text2)">${r.codice_articolo || '—'}</td>
            <td style="font-size:12px;color:var(--text2)">${r.tipo || '—'}</td>
            <td style="text-align:center">
              <label class="cfg-toggle"><input type="checkbox" ${r.attivo ? 'checked' : ''} onchange="toggleGammaProdottoAttivo(${r.id}, this.checked)"><span class="cfg-slider"></span></label>
            </td>
            <td style="text-align:center"><button class="btn-del-cfg" onclick="deleteGammaProdotto(${r.id})">✕</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
    }).join('') : '<p style="color:var(--text2);font-size:13px;padding:.5rem 0">Nessun prodotto configurato.</p>'}`;
}

async function addGammaProdotto() {
  const settore = document.getElementById('gcfg-settore')?.value.trim();
  const nome    = document.getElementById('gcfg-nome')?.value.trim();
  const codice  = document.getElementById('gcfg-cod')?.value.trim()  || null;
  const tipo    = document.getElementById('gcfg-tipo')?.value.trim() || null;
  const img     = document.getElementById('gcfg-img')?.value.trim()  || null;
  if (!settore || !nome) { alert('Settore e nome prodotto sono obbligatori'); return; }
  try {
    const { error } = await sb.from('gamma_config').insert({
      settore, nome_prodotto: nome, codice_articolo: codice, tipo, immagine_url: img,
      ordine: (_gammaCfgRows.filter(r => r.settore === settore).length + 1), attivo: true,
    });
    if (error) throw error;
    await loadGammaConfig();
  } catch (err) { alert('Errore: ' + err.message); }
}

async function toggleGammaProdottoAttivo(id, attivo) {
  try {
    await sb.from('gamma_config').update({ attivo }).eq('id', id);
    const row = _gammaCfgRows.find(r => r.id === id);
    if (row) row.attivo = attivo;
  } catch (err) { console.error('Errore:', err.message); }
}

async function deleteGammaProdotto(id) {
  if (!confirm('Eliminare questo prodotto?')) return;
  try {
    await sb.from('gamma_config').delete().eq('id', id);
    _gammaCfgRows = _gammaCfgRows.filter(r => r.id !== id);
    const root = document.getElementById('cfg-gamma-root');
    if (root) _renderGammaConfig(root);
  } catch (err) { alert('Errore: ' + err.message); }
}
