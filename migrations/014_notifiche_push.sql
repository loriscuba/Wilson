-- Migration 014: notifiche push "Dati Wilson aggiornati".
--
-- push_iscrizioni: i dispositivi iscritti dal cruscotto (Impostazioni →
--   Notifiche). Li scrive il cruscotto da utente autenticato; ogni utente
--   vede e modifica solo le proprie iscrizioni (user_id = auth.uid()).
-- push_notifiche_inviate: un record per giorno (ora di Roma) quando la
--   notifica del mattino è partita, così ne parte al massimo una al giorno.
--   Nessuna policy: la usa solo il workflow con la chiave service_role.
--
-- Nessuna policy aperta al ruolo anon.

CREATE TABLE IF NOT EXISTS public.push_iscrizioni (
    endpoint    text PRIMARY KEY,
    user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    p256dh      text NOT NULL,
    auth        text NOT NULL,
    user_agent  text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    ultimo_invio_ok timestamptz
);

ALTER TABLE public.push_iscrizioni ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_iscrizioni_proprie" ON public.push_iscrizioni;
CREATE POLICY "push_iscrizioni_proprie" ON public.push_iscrizioni
    FOR ALL TO authenticated
    USING (user_id = (select auth.uid()))
    WITH CHECK (user_id = (select auth.uid()));

CREATE TABLE IF NOT EXISTS public.push_notifiche_inviate (
    giorno      date PRIMARY KEY,
    inviata_at  timestamptz NOT NULL DEFAULT now(),
    testo       text,
    dispositivi int
);

ALTER TABLE public.push_notifiche_inviate ENABLE ROW LEVEL SECURITY;
