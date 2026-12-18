-- Migration 016: incentivo quadrimestrale 2026 per F.lli Trotta S.r.l. (cod. 975885).
--
-- Accordo di riferimento: lettera Fischer del 16/02/2026 "Incentive quadrimestrale
-- 2026". Periodo di validità: singolo quadrimestre 2026 (gen-apr, mag-ago, set-dic).
--   € 5.500 → 2,0%  ·  € 6.000 → 3,0%  ·  € 7.000 → 4,0%
-- Fatturato = imponibile merce al netto degli sconti di testata; escluse le
-- forniture segnalate per iscritto relative a commesse gestite e appoggiate da
-- Fischer (da registrare in incentivi_rettifiche). Premio riconosciuto come sconto
-- ad importo sugli ordini del quadrimestre successivo.
--
-- Usa le tabelle e la view della migration 010 (v_incentivi_quadrimestrali, già
-- security_invoker = on): basta aggiungere gli scaglioni, il riquadro nella scheda
-- cliente compare in automatico. Nessuna nuova policy RLS.

INSERT INTO incentivi_scaglioni (codice_cliente, anno, soglia, aliquota_pct, nota) VALUES
  ('975885', 2026, 5500, 2.0, 'Lettera Fischer 16/02/2026 – Incentive quadrimestrale 2026'),
  ('975885', 2026, 6000, 3.0, 'Lettera Fischer 16/02/2026 – Incentive quadrimestrale 2026'),
  ('975885', 2026, 7000, 4.0, 'Lettera Fischer 16/02/2026 – Incentive quadrimestrale 2026')
ON CONFLICT (codice_cliente, anno, soglia) DO NOTHING;
