// Notifica push "Dati Wilson aggiornati" — lanciata da wilson_sync.yml
// dopo il dispatcher.
//
// Parte a ogni run che ha importato almeno un file con esito ok
// (esito_import.json), a qualsiasi ora. L'ultimo invio del giorno resta
// registrato in push_notifiche_inviate.
// Non fa mai fallire il sync: ogni errore viene solo stampato nel log.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (service_role),
//      VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, ESITO_FILE (default esito_import.json)

const fs = require('fs');
const webpush = require('web-push');
const { createClient } = require('@supabase/supabase-js');

const NOMI_TIPO = {
  ordine: ['ordine', 'ordini'], ddt: ['DDT', 'DDT'], tracking: ['tracking', 'tracking'],
  rolling: ['rolling', 'rolling'], cedi: ['CEDI', 'CEDI'], gamma: ['gamma', 'gamma'],
  avanzamento: ['avanzamento', 'avanzamento'], monitoraggio: ['monitoraggio', 'monitoraggio'],
  listino: ['listino', 'listini'],
};

function oraRoma(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map(p => [p.type, p.value]));
  return {
    giorno: `${parts.year}-${parts.month}-${parts.day}`,
    ora: Number(parts.hour),
    hhmm: `${parts.hour}:${parts.minute}`,
  };
}

function riepilogo(okPerTipo) {
  return Object.entries(okPerTipo)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => {
      const [s, p] = NOMI_TIPO[t] || [t, t];
      return `${n} ${n === 1 ? s : p}`;
    }).join(', ');
}

async function main() {
  const file = process.env.ESITO_FILE || 'esito_import.json';
  if (!fs.existsSync(file)) { console.log('Nessun esito import: niente notifica.'); return; }
  const esito = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!esito.ok) { console.log('Nessun file importato con successo: niente notifica.'); return; }

  const now = oraRoma();

  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (!SUPABASE_SERVICE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.log('⚠️  Mancano SUPABASE_SERVICE_KEY o le chiavi VAPID nei secrets: notifica non inviata.');
    return;
  }

  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

  const { data: subs, error: errSubs } = await sb.from('push_iscrizioni').select('endpoint, p256dh, auth');
  if (errSubs) { console.log('⚠️  Lettura push_iscrizioni fallita:', errSubs.message); return; }
  if (!subs?.length) { console.log('Nessun dispositivo iscritto alle notifiche.'); return; }

  const n = esito.ok;
  const body = `${riepilogo(esito.ok_per_tipo || {}) || `${n} file`} importati alle ${now.hhmm}` +
    (esito.errori ? ` (${esito.errori} con errori)` : '');
  const payload = JSON.stringify({ title: 'Dati Wilson aggiornati', body, tag: `wilson-sync-${Date.now()}`, url: './' });

  webpush.setVapidDetails('https://github.com/loriscuba/Wilson', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  let inviate = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload, { TTL: 6 * 3600, urgency: 'normal' });
      inviate++;
      await sb.from('push_iscrizioni').update({ ultimo_invio_ok: new Date().toISOString() }).eq('endpoint', s.endpoint);
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        console.log('Iscrizione scaduta, rimossa:', s.endpoint.slice(0, 60));
        await sb.from('push_iscrizioni').delete().eq('endpoint', s.endpoint);
      } else {
        console.log('⚠️  Invio fallito:', e.statusCode, e.body || e.message);
      }
    }
  }

  if (inviate) {
    await sb.from('push_notifiche_inviate').upsert(
      { giorno: now.giorno, inviata_at: new Date().toISOString(), testo: body, dispositivi: inviate },
      { onConflict: 'giorno' });
    console.log(`📲 Notifica inviata a ${inviate} dispositivo/i: ${body}`);
  } else {
    console.log('Nessuna notifica consegnata.');
  }
}

main().catch(e => console.log('⚠️  Errore notifica push (il sync resta ok):', e.message));
