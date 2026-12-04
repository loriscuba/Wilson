"""
WILSON - Dispatcher principale
Legge i file dalla cartella /allegati (o da Gmail) e li smista al parser giusto.

Uso manuale su cartella:
  python dispatcher.py --cartella ./allegati/

Uso su file singolo:
  python dispatcher.py --file Conferma_Ordine_0221562795.PDF

Il dispatcher riconosce automaticamente il tipo di file dal nome:
  Conferma_Ordine_*.PDF       → parse_ordine.py
  Consegna_*_-_Bolla_*.PDF   → parse_ddt.py
  DN_<consegna>_<data>.pdf   → parse_ddt.py
  XXXXXXXXXX.txt              → parse_tracking.py (numero = consegna DDT)
  *rolling_consuntivo*.xlsx   → parse_rolling.py
  *Monitoraggio_cedi*.xlsx    → parse_cedi.py

Dipendenze:
  pip install pdfplumber openpyxl supabase
"""

import os
import re
import glob
import json
import argparse
from functools import lru_cache
from supabase import create_client

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_KEY"]

# Import parser
from parse_ordine   import importa        as importa_ordine
from parse_ddt      import importa_ddt
from parse_tracking import importa_tracking


# ============================================================
# RICONOSCIMENTO TIPO FILE
# ============================================================

def tipo_file(filename):
    """
    Ritorna il tipo di file in base al nome.
    Valori: 'ordine' | 'ddt' | 'tracking' | 'rolling' | 'cedi' | 'sconosciuto'
    """
    nome = os.path.basename(filename).lower()
    # Prefisso data/ora aggiunto dalla macro Outlook "ScaricaOrdini":
    # "20261104_091916_1_Conferma Ordine 0222009397.PDF" → "conferma ordine 0222009397.pdf"
    nome = re.sub(r'^\d{8}_\d{6}_(\d+_)?', '', nome)
    nome_norm = re.sub(r'\s+', '_', nome)  # "Conferma Ordine" → "conferma_ordine"
    ext  = os.path.splitext(nome)[1]

    # PDF
    if ext == '.pdf':
        if nome_norm.startswith('conferma_ordine_'):
            return 'ordine'
        if nome_norm.startswith('consegna_') and 'bolla' in nome_norm:
            return 'ddt'
        if re.match(r'dn_\d+_\d{8}\.pdf$', nome_norm):
            return 'ddt'
        if nome_norm.startswith('avanzamento_fatturati'):
            return 'avanzamento'
        if 'monitoraggio_promo' in nome_norm:
            return 'monitoraggio'
        if nome_norm.startswith('griglie_fl_listino') or 'listino' in nome_norm and 'griglie' in nome_norm:
            return 'listino'
        # Nome non standard (es. "0000080781.pdf" allegato alle mail BRT
        # "Avviso affidamento spedizione"): riconosci il DDT Fischer dal contenuto.
        if _pdf_sembra_ddt(filename):
            return 'ddt'
        return 'sconosciuto'

    # TXT: nome = solo cifre (numero consegna)
    if ext == '.txt':
        base = os.path.splitext(nome)[0]
        if base.isdigit() and len(base) == 10:
            return 'tracking'
        return 'sconosciuto'

    # Excel
    if ext in ('.xlsx', '.xls'):
        if 'rolling_consuntivo' in nome:
            return 'rolling'
        if 'monitoraggio_cedi' in nome:
            return 'cedi'
        if 'penetrazione_gamma_prodotti' in nome_norm or 'multipoint_report' in nome_norm:
            return 'gamma'
        return 'sconosciuto'

    return 'sconosciuto'


@lru_cache(maxsize=None)
def _pdf_sembra_ddt(filepath):
    """True se la prima pagina del PDF ha l'intestazione del DDT Fischer."""
    if not os.path.isfile(filepath):
        return False
    try:
        import pdfplumber
        with pdfplumber.open(filepath) as pdf:
            txt = (pdf.pages[0].extract_text() or '') if pdf.pages else ''
    except Exception:
        return False
    return ('Documento di Trasporto' in txt
            and re.search(r'Consegna:\s+\d{10}', txt) is not None
            and re.search(r'DDT:\s+\w+', txt) is not None)


# ============================================================
# LOG IMPORTAZIONE
# ============================================================

def log_importazione(client, filename, tipo, esito, errore=None):
    """Salva il log di ogni file processato."""
    try:
        client.table("importazioni").insert({
            "file_nome":  os.path.basename(filename),
            "tipo":       tipo,
            "esito":      esito,
            "errore":     errore,
        }).execute()
    except:
        pass  # il log non deve bloccare il flusso


# ============================================================
# DISPATCHER
# ============================================================

def dispatch(filepath, client):
    """Processa un singolo file e lo smista al parser corretto."""
    filename = os.path.basename(filepath)
    t = tipo_file(filepath)

    print(f"\n{'='*55}")
    print(f"📂 {filename}")
    print(f"   Tipo: {t.upper()}")

    if t == 'ordine':
        ok = importa_ordine(filepath, client)
        log_importazione(client, filepath, t, 'ok' if ok else 'errore')
        return ok

    elif t == 'ddt':
        from parse_ddt import importa_ddt
        ok = importa_ddt(filepath, client)
        log_importazione(client, filepath, t, 'ok' if ok else 'errore')
        return ok

    elif t == 'tracking':
        ok = importa_tracking(filepath, client)
        log_importazione(client, filepath, t, 'ok' if ok else 'errore')
        return ok

    elif t == 'rolling':
        try:
            from parse_rolling import importa_rolling
            ok = importa_rolling(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_rolling.py non ancora disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    elif t == 'cedi':
        try:
            from parse_cedi import importa_cedi
            ok = importa_cedi(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_cedi.py non ancora disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    elif t == 'gamma':
        try:
            from parse_gamma import importa_gamma
            ok = importa_gamma(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_gamma.py non ancora disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    elif t == 'avanzamento':
        try:
            from parse_avanzamento import importa_avanzamento
            ok = importa_avanzamento(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_avanzamento.py non disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    elif t == 'monitoraggio':
        try:
            from parse_monitoraggio import importa_monitoraggio
            ok = importa_monitoraggio(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_monitoraggio.py non disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    elif t == 'listino':
        try:
            from parse_listino import importa_listino
            ok = importa_listino(filepath, client)
            log_importazione(client, filepath, t, 'ok' if ok else 'errore')
            return ok
        except ImportError:
            print("  ⚠️  parse_listino.py non disponibile — file ignorato")
            log_importazione(client, filepath, t, 'skip', 'parser non disponibile')
            return False

    else:
        print(f"  ⚠️  Tipo non riconosciuto — file ignorato")
        log_importazione(client, filepath, t, 'skip', 'tipo non riconosciuto')
        return False


# ============================================================
# MAIN
# ============================================================

def main():
    parser = argparse.ArgumentParser(
        description="Wilson Dispatcher — smista i file Fischer al parser giusto"
    )
    parser.add_argument("--file",     help="Singolo file da processare")
    parser.add_argument("--cartella", help="Cartella con tutti i file da processare")
    args = parser.parse_args()

    client = create_client(SUPABASE_URL, SUPABASE_KEY)

    # Raccoglie i file
    files = []
    if args.cartella:
        for ext in ('*.PDF', '*.pdf', '*.xlsx', '*.xls', '*.txt'):
            files += glob.glob(os.path.join(args.cartella, ext))
        files = sorted(set(files))
    elif args.file:
        files = [args.file]
    else:
        parser.print_help()
        return

    if not files:
        print("❌ Nessun file trovato")
        return

    # Riepilogo tipi trovati
    print(f"\n📦 {len(files)} file trovati:")
    contatori = {}
    for f in files:
        t = tipo_file(f)
        contatori[t] = contatori.get(t, 0) + 1
    for t, n in sorted(contatori.items()):
        print(f"   {t}: {n}")

    # Ordine di processing importante:
    # 1. Ordini (prima)
    # 2. DDT (collegati agli ordini)
    # 3. Tracking (collegati ai DDT)
    # 4. Excel (indipendenti)
    ORDINE_PROCESSING = ['ordine', 'ddt', 'tracking', 'rolling', 'cedi', 'gamma', 'avanzamento', 'monitoraggio', 'listino', 'sconosciuto']
    files_ordinati = sorted(files, key=lambda f: ORDINE_PROCESSING.index(tipo_file(f))
                            if tipo_file(f) in ORDINE_PROCESSING else 99)

    # Processa
    ok = errori = skip = 0
    ignorati = []
    ok_per_tipo = {}
    for f in files_ordinati:
        t = tipo_file(f)
        if t == 'sconosciuto':
            skip += 1
            ignorati.append(os.path.basename(f))
            print(f"  ⏭️  Non riconosciuto, resta in Inbox: {os.path.basename(f)}")
            continue
        result = dispatch(f, client)
        if result:
            ok += 1
            ok_per_tipo[t] = ok_per_tipo.get(t, 0) + 1
        else:
            errori += 1

    print(f"\n{'='*55}")
    print(f"✅ OK: {ok} | ❌ Errori: {errori} | ⏭️  Skip: {skip}")

    # Il workflow non sposta in processed/ i file non riconosciuti,
    # così restano visibili in Inbox invece di sparire in silenzio.
    with open("file_ignorati.json", "w") as fh:
        json.dump(ignorati, fh)

    # Esito per la notifica push "Dati aggiornati" (scripts/notifica_push.js)
    with open("esito_import.json", "w") as fh:
        json.dump({"ok": ok, "errori": errori, "skip": skip, "ok_per_tipo": ok_per_tipo}, fh)


if __name__ == "__main__":
    main()
