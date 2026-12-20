<p align="center"><img src="synology/PACKAGE_ICON_256.PNG" width="128" alt="Icona PS5Upload Fork"></p>

<h1 align="center">PS5Upload Fork by Savio</h1>

<p align="center">
Invia giochi, app e homebrew alla tua PS5 da qualsiasi browser della rete di casa, con il NAS Synology sempre acceso.
</p>

<p align="center"><b>Created by Savio™</b> — Savio Patruno · saviopatruno@gmail.com</p>

---

## Funzioni
- Interfaccia web con il tema di MacTweaks: pannelli grafite, selezione ambra, levette metalliche con LED di stato
- **Finder NAS**, come il Finder del Mac: tutti i volumi del NAS (Volume 1, Volume 2, dischi USB ed eSATA) con spazio libero, cartelle, preferiti, avanti/indietro, vista a elenco o a icone, ricerca, pannello informazioni e pulsante **Invia alla PS5**
- **Accesso da amministratore**: l'app si apre solo dopo nome utente e password di un amministratore di DSM (con la verifica in due passaggi, se attiva). DSM controlla le credenziali; la password non viene salvata
- Invio di giochi, aggiornamenti, DLC, app e homebrew alla PS5 dal NAS, senza tenere acceso il computer
- Libreria dei giochi installati, gestione file della console, payload e molto altro
- Funziona da computer, telefono e tablet: basta il browser
- Pacchetto per Synology DSM 7.2 che si installa da Centro pacchetti
- Pagina Informazioni e donazione PayPal

## Scarica
[**⬇ PS5Upload Fork per Synology (.spk)**](https://github.com/SavioAthos/Synology/releases/latest). Nella pagina della versione più recente scarica il file `PS5Upload-Fork-<versione>-synology.spk`.

Requisiti: DSM 7.2.1 o successivo, **Container Manager** installato, NAS con processore x86_64 o ARM a 64 bit, connessione a internet durante l'installazione.

## Installazione su Synology
1. Centro pacchetti → **Installazione manuale** → scegli il file `.spk`. DSM avvisa che è un pacchetto di terze parti: conferma.
2. L'installazione scarica l'immagine `ghcr.io/savioathos/ps5upload-fork-webui` (qualche minuto).
3. Apri **http://IP-del-NAS:19113** (o l'icona *PS5Upload Fork* nel menu di DSM) e accedi con **nome utente e password di un amministratore di DSM**.
4. Inserisci l'IP della PS5 nella schermata Connessione e premi **Check**. Sulla PS5 deve essere attivo l'ELF loader (porta 9021).
5. Apri **Finder NAS** nella barra laterale, scegli il volume, entra nelle cartelle, seleziona il gioco e premi **Invia alla PS5**.

Il NAS è visibile all'app **in sola lettura**: l'app non può modificare né cancellare i tuoi file. Un disco USB collegato dopo l'avvio compare quando riavvii il pacchetto.

Se hai cambiato la porta HTTP di DSM (5000), modificala in `PS5UPLOAD_DSM_URL` nel file `docker-compose.yml`.

**Attenzione:** non aprire mai le porte 19113/19114 sul router.

### Installazione manuale con Container Manager
Se vuoi personalizzare cartelle, rete o IP della PS5, scarica `docker-compose.yml` dalla stessa pagina, modificalo e crealo in Container Manager → **Progetto** → **Crea**.

## Compilare dai sorgenti
Ogni tag `v*` avvia GitHub Actions, che:
- compila l'immagine Docker per amd64 e arm64 (`.github/workflows/docker-engine.yml`) e la pubblica su `ghcr.io/savioathos`;
- crea il pacchetto `.spk` e la release (`.github/workflows/synology.yml`).

Il pacchetto si può creare anche a mano:
```sh
git clone --recurse-submodules https://github.com/SavioAthos/Synology && cd Synology
synology/build-spk.sh 13.1.44
```

## Disclaimer
Software fornito «così com'è», senza garanzie. Serve una PS5 con jailbreak: l'uso è a tuo esclusivo rischio, nel rispetto delle leggi del tuo paese. PlayStation e PS5 sono marchi di Sony Interactive Entertainment Inc.; Synology e DSM sono marchi di Synology Inc.; il progetto non è affiliato a Sony né a Synology.

## Donazioni
Libere e volontarie via PayPal, non danno diritto ad alcun servizio:

[![Dona con PayPal](https://img.shields.io/badge/Dona%20con-PayPal-ffc439?logo=paypal&logoColor=003087&style=for-the-badge)](https://www.paypal.me/saviopatruno)

## Licenza
Basato su [PS5Upload](https://github.com/phantomptr/ps5upload) di phantomptr, distribuito con licenza GPL-3.0. Tema, modifiche e pacchetto Synology di Savio Patruno. Anche questo fork è distribuito con licenza **GPL-3.0**: il testo completo è in [LICENSE](LICENSE), le licenze dei componenti di terze parti sono in [LICENSES](LICENSES).

© 2026 Savio Patruno per le modifiche. «Savio™» è un marchio dell'autore.
