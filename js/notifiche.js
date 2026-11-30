// ── Notifiche push "Dati aggiornati" ─────────────────────────────────────────
// Registra il service worker (sw.js) e, su richiesta, iscrive questo
// dispositivo alle notifiche. L'iscrizione va in Supabase (push_iscrizioni,
// migration 014); il workflow wilson_sync.yml manda la notifica dopo il primo
// import riuscito del mattino.
// Su iPhone funziona solo con il cruscotto aggiunto alla schermata Home.

let _wilsonSwReg = null;

function _pushSupportato() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function _urlB64ToUint8Array(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

async function _registraSw() {
  if (!('serviceWorker' in navigator)) return null;
  if (_wilsonSwReg) return _wilsonSwReg;
  try {
    _wilsonSwReg = await navigator.serviceWorker.register('sw.js', { scope: './' });
  } catch (e) {
    console.warn('Service worker non registrato:', e);
  }
  return _wilsonSwReg;
}

async function _statoNotifiche() {
  if (!_pushSupportato()) {
    const ios = /iphone|ipad/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (ios && !standalone) return { testo: 'Su iPhone: apri il cruscotto da Safari, Condividi → "Aggiungi alla schermata Home", poi attiva da lì.', attivo: false, puo: false };
    return { testo: 'Questo browser non supporta le notifiche push.', attivo: false, puo: false };
  }
  if (Notification.permission === 'denied') {
    return { testo: 'Notifiche bloccate: riattivale dalle impostazioni del telefono/browser per Wilson.', attivo: false, puo: false };
  }
  const reg = await _registraSw();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub
    ? { testo: '✓ Attive su questo dispositivo', attivo: true, puo: true }
    : { testo: '— Non attive su questo dispositivo', attivo: false, puo: true };
}

async function _renderNotificheSection() {
  const root = document.getElementById('cfg-notifiche-root');
  if (!root) return;
  const st = await _statoNotifiche();
  root.innerHTML = `
    <p class="b-sec" style="margin-top:0">notifiche — dati aggiornati</p>
    <div class="b-panel" style="padding:1rem 1.25rem;display:flex;flex-direction:column;gap:10px">
      <div style="font-size:13px;color:var(--text2)">
        Una notifica al giorno, al primo aggiornamento dei dati del mattino (entro le 13:00).
      </div>
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        ${st.puo && !st.attivo ? `<button class="btn-nuova-stat" onclick="attivaNotifiche()">Attiva notifiche</button>` : ''}
        ${st.attivo ? `<button class="btn-nuova-stat" onclick="provaNotifica()">Prova</button>
                       <button class="btn-nuova-stat" onclick="disattivaNotifiche()" style="background:var(--bg2,#eee);color:var(--text)">Disattiva</button>` : ''}
        <span id="cfg-notifiche-status" style="font-size:13px;color:var(--text2)">${st.testo}</span>
      </div>
    </div>`;
}

function _setNotificheStatus(t) {
  const el = document.getElementById('cfg-notifiche-status');
  if (el) el.textContent = t;
}

async function attivaNotifiche() {
  try {
    const key = window.__env?.VAPID_PUBLIC_KEY;
    if (!key) { _setNotificheStatus('Chiave VAPID mancante in env.js'); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { _setNotificheStatus('Permesso non concesso'); return; }
    const reg = await _registraSw();
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: _urlB64ToUint8Array(key),
      });
    }
    const j = sub.toJSON();
    const { error } = await sb.from('push_iscrizioni').upsert({
      endpoint:   j.endpoint,
      p256dh:     j.keys.p256dh,
      auth:       j.keys.auth,
      user_agent: navigator.userAgent.slice(0, 300),
    }, { onConflict: 'endpoint' });
    if (error) throw error;
    await _renderNotificheSection();
  } catch (e) {
    console.error(e);
    _setNotificheStatus('Errore: ' + (e.message || e));
  }
}

async function disattivaNotifiche() {
  try {
    const reg = await _registraSw();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await sb.from('push_iscrizioni').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    await _renderNotificheSection();
  } catch (e) {
    _setNotificheStatus('Errore: ' + (e.message || e));
  }
}

async function provaNotifica() {
  const reg = await _registraSw();
  if (!reg) return;
  await reg.showNotification('Wilson', {
    body: 'Prova: le notifiche funzionano su questo dispositivo.',
    icon: 'icons/icon-192.png',
    tag: 'wilson-prova',
  });
}

// Registra il service worker a ogni apertura (serve per ricevere le push).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { _registraSw(); });
}
