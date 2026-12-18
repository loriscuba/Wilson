-- Migration 017: incentivo quadrimestrale 2026 per EF 90 S.r.l. (cod. 556834).
--
-- Accordo di riferimento: lettera Fischer del 03/03/2026 "Incentive quadrimestrali
-- 2026" (rif. MM/MR/FDT). Periodo di validità: singolo quadrimestre 2026
-- (gen-apr, mag-ago, set-dic).
--   € 6.500 → 2,0%  ·  € 7.500 → 3,0%  ·  € 8.000 → 4,0%  ·  € 9.000 → 5,0%
-- Fatturato = imponibile merce al netto degli sconti di testata; escluse le
-- forniture segnalate per iscritto relative a commesse gestite e appoggiate da
-- Fischer (da registrare in incentivi_rettifiche). Premio riconosciuto come sconto
-- ad importo sugli ordini inseriti dal quadrimestre successivo.
--
-- Usa le tabelle e la view della migration 010 (v_incentivi_quadrimestrali, già
-- security_invoker = on): basta aggiungere gli scaglioni, il riquadro nella scheda
-- cliente compare in automatico. Nessuna nuova policy RLS.

INSERT INTO incentivi_scaglioni (codice_cliente, anno, soglia, aliquota_pct, nota) VALUES
  ('556834', 2026, 6500, 2.0, 'Lettera Fischer 03/03/2026 – Incentive quadrimestrali 2026'),
  ('556834', 2026, 7500, 3.0, 'Lettera Fischer 03/03/2026 – Incentive quadrimestrali 2026'),
  ('556834', 2026, 8000, 4.0, 'Lettera Fischer 03/03/2026 – Incentive quadrimestrali 2026'),
  ('556834', 2026, 9000, 5.0, 'Lettera Fischer 03/03/2026 – Incentive quadrimestrali 2026')
ON CONFLICT (codice_cliente, anno, soglia) DO NOTHING;
