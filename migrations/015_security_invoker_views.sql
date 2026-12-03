-- Migration 015: correzioni segnalate dall'advisor di sicurezza Supabase.
--
-- 1) Sei view erano SECURITY DEFINER (default storico di Postgres): leggevano
--    le tabelle con i permessi del proprietario e ignoravano la RLS di chi
--    le interroga. Passano a security_invoker = on, come le altre view di
--    Wilson (v_budget_mensile_raggiunto, v_incentivi_quadrimestrali,
--    v_oltre_mese_stimato). Le definizioni non cambiano.
--
-- 2) La funzione event trigger public.rls_auto_enable() (SECURITY DEFINER,
--    usata dall'event trigger "ensure_rls") era eseguibile da PUBLIC, quindi
--    anche da anon e authenticated. Si toglie EXECUTE a tutti tranne il
--    proprietario: l'event trigger continua a funzionare perché Postgres non
--    controlla il permesso EXECUTE quando lancia una funzione di trigger.
--
-- 3) Le 4 funzioni trigger updated_at non avevano search_path fisso
--    (advisor "function_search_path_mutable"). Usano solo NOW(), che sta in
--    pg_catalog, quindi search_path vuoto è sicuro.
--
-- 4) tracking aveva solo la policy di lettura per anon: da utente loggato
--    (authenticated) la tabella risulta vuota, e con security_invoker anche
--    le colonne di tracking in v_ddt_dettaglio e v_ordini_con_spedizione
--    sarebbero vuote. Si aggiunge la lettura per authenticated, come già
--    fatto per righe_ddt e prodotti.
--
-- Nessuna policy o permesso nuovo aperto al ruolo anon. Questa migration
-- TOGLIE ad anon il permesso EXECUTE su rls_auto_enable().
--
-- Da eseguire nel SQL editor di Supabase (come owner / service role).

BEGIN;

-- 1) View in security_invoker
ALTER VIEW public.v_ddt_dettaglio          SET (security_invoker = on);
ALTER VIEW public.v_ordini_con_spedizione  SET (security_invoker = on);
ALTER VIEW public.v_performance_clienti    SET (security_invoker = on);
ALTER VIEW public.v_ordini_dettaglio       SET (security_invoker = on);
ALTER VIEW public.v_fatturato_mensile      SET (security_invoker = on);
ALTER VIEW public.v_ordini_stats           SET (security_invoker = on);

-- 2) rls_auto_enable(): niente EXECUTE per anon/authenticated
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 3) search_path fisso per le funzioni trigger updated_at
ALTER FUNCTION public.update_clienti_config_updated_at()      SET search_path = '';
ALTER FUNCTION public.update_pipeline_modifiche_updated_at()  SET search_path = '';
ALTER FUNCTION public.update_promo_clienti_updated_at()       SET search_path = '';
ALTER FUNCTION public.update_visite_note_bozze_updated_at()   SET search_path = '';

-- 4) tracking leggibile anche da authenticated
DROP POLICY IF EXISTS "authenticated_read" ON public.tracking;
CREATE POLICY "authenticated_read" ON public.tracking
    FOR SELECT TO authenticated USING (true);

COMMIT;

-- Verifica (facoltativa):
--   SELECT relname, reloptions FROM pg_class
--    WHERE relnamespace = 'public'::regnamespace AND relkind = 'v';
--   SELECT has_function_privilege('anon', 'public.rls_auto_enable()', 'execute');  -- false
