# Contesto — App burocrazia (PWA cruscotto)

## Cos'è

`03-burocrazia/app/` è una **PWA** (web app installabile sul telefono) che gestisce le
tre liste burocrazia — **scadenze, appunti, spesa** (con le **carte fedeltà**) — il **calendario** (turni +
appuntamenti) e i **conti di coppia** (spese divise con Valentina), parlando **direttamente** con l'API GitHub del repo `Trava91/scadenzario`,
la stessa fonte di verità usata da Telegram e dalla skill `/burocrazia`. Niente backend,
niente build: solo HTML/CSS/JS statici serviti da **GitHub Pages**, più chiamate all'API
GitHub dal browser.

## Calendario (dal 14/10/2026)

Prima scheda e schermata d'apertura. Copia lo stile di **Shifter** solo qui (il resto
dell'app resta salvia su crema): casella colorata per turno, testo del primo impegno,
oggi cerchiato in rosso, bordo spesso sul mese, sotto-schede MESE · ANNO · RIEPILOGO.
- **Dati:** `turni.json` (ciclo + eccezioni per persona) e `agenda.json` (appuntamenti),
  oltre alle scadenze. Logica pura in `js/calendario.js` (porting di `turni.py`/`agenda.py`),
  DOM e gesti in `js/cal-ui.js`.
- **Selettore persona:** Nicolò / Valentina / Insieme. Appuntamenti e scadenze sono di
  Nicolò: nella vista di Valentina si vedono solo i suoi turni.
- **Modifica:** tocco sul giorno = dettaglio (chip turno, secondo turno, ore per il giorno a
  metà, torna al ciclo, appuntamenti, scadenze). Matita = **pennello** (con *Periodo*: ferie &
  co. saltano i riposi del ciclo); si salva in un solo commit. Cicli e orari nelle Impostazioni.
- **Riepilogo:** conteggi per tipo, ore contro monte ore (lun-ven × 8), **voci da busta paga**
  con le regole della scheda colleghi (`01-lavoro/buste-paga/controllo/scheda-colleghi/`), impegni del mese.
- **Anteprima senza token:** da `03-burocrazia/` lancia `python -m http.server 8765` e apri
  `http://localhost:8765/app/test/preview.html` (dati locali, finto GitHub in memoria;
  `?prova=1` collauda lo store, `?immagine=1` mostra l'immagine da condividere).
- **Profilo Valentina (dal 15/10/2026):** stessa app, profilo salvato nel telefono
  (`buro.profilo`). Solo schede **Calendario**, **Spesa** (con le carte) e **Conti**. Dal 27/11/2026
  si chiama "Burocrazia" con lo stesso logo di Nicolò (prima "Calendario"); il suo manifest resta
  un file a parte (`manifest-vale.webmanifest`, scelto da uno script in `<head>`) perché la sua app
  installata è legata a quello. Nella vista **Insieme** i
  turni grandi sono di chi usa l'app e quelli dell'altro stanno nella fascia sotto. Delle
  scadenze vede solo quelle **Casa / coppia**, in sola lettura (dal 30/10/2026). I commit dal
  suo telefono hanno l'etichetta `app-vale:`.
- **Vista Insieme a righe (dal 30/10/2026, richiesta di Valentina):** il mese diventa una
  tabella, un giorno per riga: data | turno di chi usa l'app ("Tu") | turno dell'altro |
  impegni con ora, di chi, luogo, ⚠ e note (2 righe), più festività e scadenze. Riga spessa tra
  le settimane. Tocco su un impegno = modifica, sul resto della riga = dettaglio; il pennello
  dipinge le righe. Le viste singole restano griglie. Scartata prima un'ibrida (titoli in casella
  + elenco sotto la griglia): non piaceva. Anteprima con `?demo=1&persona=insieme`.
  Provata prima nell'app di Nicolò, poi accesa per tutti e due il 30/10/2026.
- **Stesso token** (scelta di Nicolò): il link d'installazione lo genera la sua app
  (Impostazioni → "📲 Invita Valentina": `?profilo=valentina&setup=<token>`), quindi il
  token non passa da nessun'altra parte. Limite accettato: il token apre tutto il repo,
  e se lei perde il telefono si revoca e si fermano entrambe le app.
- **Appuntamenti "di chi"** (`chi`: nicolo / valentina / entrambi): ognuno vede i propri e
  quelli di coppia; Insieme li mostra tutti. Il ⚠ guarda il turno di chi ci va
  (di coppia = di tutti e due). Avvisi Telegram per lei: da decidere dopo la prova.

## Conti di coppia (costruita il 02/11/2026)

Scheda **💶 Conti**, in tutti e due i profili: il nostro Splitwise. Saldo in alto (hero, con
**Salda**), sotto-schede **MOVIMENTI** (spese del mese per giorno; tocco = modifica, swipe =
modifica/elimina con 4 s per annullare) e **RIEPILOGO** (spese comuni e "la tua parte",
barre per categoria di una sola tinta; tocco su una categoria = movimenti filtrati).
- **Dati:** `conti.json` (movimenti: `importo_cent` intero, `pagato_da`, `divisione`
  meta|tutto|nessuna, `categoria`, `categoria_auto`, `apertura` sul saldo riportato) e
  `categorie-conti.json` (categorie + parole, **sola lettura per l'app**: lo arricchisce
  `/burocrazia`). Logica pura in `js/conti.js` (porting di `conti.py`), DOM in `js/conti-ui.js`.
- **Form:** "Chi ha pagato" (Io / l'altro) + "Di chi è la spesa" (A metà / Tutta mia / Tutta
  di …), tradotti in `divisione` da `conti.divisioneDa` (tutta di chi paga = `nessuna`: resta
  nei conti del mese ma non sposta il saldo; richiesta di Nicolò del 02/11, "a volte segno io
  le sue spese"). I soldi tra voi (Salda, prestiti) hanno il form ridotto "Chi dà i soldi".
- **Storico:** ottobre 2026 importato da Splitwise (`fonte: splitwise`) col saldo d'apertura
  al 30/09; i mesi prima restano nell'export di Splitwise.
- **Dati freschi:** quando l'app torna in primo piano ricarica tutto (al massimo ogni 30 s,
  mai con scritture in fila). Se `conti.json` non arriva la scheda dice "Conti non caricati"
  con **Riprova**, mai "Siete pari" (il 02/11 il telefono di Nicolò mostrava "pari" pur con
  il file giusto su GitHub: caricamento non riuscito, e prima non si ricaricava mai).
- **Regola del saldo:** chi non ha pagato deve metà (per difetto al centesimo), tutto o niente.
  Ricalcolato con questa regola lo storico di Splitwise: torna a meno di un centesimo
  (sui dispari Splitwise assegna il centesimo a caso). Niente cifre qui: il repo è pubblico.
- **Categorie:** col form su "Automatica" la categoria arriva dal titolo (storico, poi parole:
  79% delle spese dell'ultimo anno riconosciute già all'inizio). Il resto resta `null` e lo
  classifica il PC con `/burocrazia`, che insegna le parole nuove. "Soldi tra voi"
  (`trasferimento: true`) = prestiti, rimborsi e saldi: contano per il saldo, non tra le spese.
- **Anteprima:** `?tab=conti&conti=<file di prova>` (+ `contivista=riepilogo`, `contimese`,
  `contiform=1`). I movimenti di prova vanno **fuori dai repo** (questo è pubblico).

## Notifiche dei Conti (dal 07/11/2026)

Ogni spesa aggiunta, modificata o eliminata dal telefono arriva come notifica all'**altra
persona**, anche ad app chiusa. Niente server: il commit dell'app su `conti.json` fa partire
`notifica-conti.yml` (repo scadenzario), che con `notify_conti.py` confronta il file con la
versione prima e capisce chi è stato dal commit (`app:` / `app-vale:`). I commit del PC
(`/burocrazia` che classifica) non notificano. Latenza: il tempo di un giro di Actions, circa 1 minuto.
- **Attivazione:** una volta per telefono, col riquadro 🔔 in cima alla scheda Conti. L'iscrizione
  va in `iscrizioni-push.json` (massimo 3 telefoni a persona); logica in `js/notifiche.js`.
- **Chiavi VAPID:** la pubblica è in `js/notifiche.js`, la privata solo nel secret
  `VAPID_PRIVATE_KEY`. Se si cambiano, entrambi devono ripremere Attiva.
- **Salda** chiede conferma dopo il form, con importo e direzione: il movimento si scrive solo col sì.

## Spunta della spesa (dal 08/11/2026)

**L'unico modo di cancellare una voce:** toccarla (si barra, un altro tocco toglie la barra) e
poi swipe da destra a sinistra oltre 88 px. Niente timer, niente swipe a destra, niente cestino:
sono stati provati e tolti (08/11, richiesta di Nicolò). Le voci barrate stanno nel `localStorage`
del telefono (`buro.spesaSpuntate`): restano chiudendo l'app ma l'altro telefono non le vede; Telegram e PC
restano canali a parte. Il tocco si legge da `pointerdown`/`pointerup`, non da `click`: la cattura
del puntatore dello swipe può non farlo arrivare.

## Carte fedeltà e tessere sanitarie (dal 27/11/2026)

Sotto-scheda **CARTE** della scheda Spesa (LISTA · CARTE; l'app ricorda l'ultima in
`buro.spesaVista`). Scelta il 27/11 guardando tre anteprime vere affiancate (sesta scheda e
striscia di carte in cima alla lista scartate). Serve a disinstallare Klarna.
- **Carte:** `carte.json` nel repo privato, sui due telefoni e offline; Valentina le vede e le
  gestisce tutte. Logica pura in `js/carte.js`, DOM in `js/carte-ui.js`. Niente motore Python:
  il file lo scrivono solo l'app (e l'import una tantum da Klarna).
- **Uso:** tocco = schermo bianco col codice grande, il numero sotto e lo schermo che non si
  spegne (Wake Lock); si chiude col tocco o con "indietro". La luminosità non si può alzare dal
  web. Più usate in cima, con un contatore per telefono (`buro.carteUso`). Swipe = modifica/elimina.
- **Nuova carta:** a mano o con **📷 Inquadra** (`BarcodeDetector`; se manca, il pulsante non
  c'è). 13 cifre = sempre EAN-13, così una cifra sbagliata viene segnalata.
- **Librerie** copiate in `js/vendor/` (JsBarcode 3.11.6, qrcode-generator 1.4.4 come
  `qrcode.js`, licenze MIT in testa) e nello shell del service worker: alla cassa spesso non
  c'è campo.
- **Tessere sanitarie:** solo nel `localStorage` del telefono di Nicolò (`buro.tessereLocali`),
  sezione assente nel profilo di Valentina. Il codice a barre è il codice fiscale (Code 39),
  tolto apposta dal repo a giugno: mai su GitHub, mai nello snapshot. "Esci" non le cancella;
  si tolgono solo con Elimina (con conferma). Se si cancellano i dati di Chrome o si cambia
  telefono vanno rimesse (📷 Inquadra sulla tessera). Per metterle al sicuro un giorno: backup
  cifrato con password, non il repo in chiaro.
- **Anteprima:** `?tab=spesa&spesavista=carte` (+ `carte=`, `tessere=` con file di prova fuori
  dai repo, `cartaapri=<id>`, `tesseraapri=<id>`, `carteform=1`, `tesseraform=1`). Test:
  `node --test "test/*.test.mjs"` (non `node --test test/`, che su Node 22 non va). I codici
  disegnati sono stati riletti con `zxing-cpp` e coincidono col numero, anche sul telefono.
- **Aperto:** una carta letta a una cassa vera (conferma anche i 6 EAN-13 dedotti dalla cifra
  di controllo), apertura in modalità aereo, numero e scadenza delle tessere dei nonni.

## Aggiornamenti dell'app (dal 02/11/2026)

GitHub Pages fa tenere ai browser ogni file 10 minuti (`max-age=600`): con il service
worker che passava da quella cache, dopo un deploy il telefono poteva mostrare la versione
vecchia, o un miscuglio di file vecchi e nuovi, per 10 minuti (probabile causa del "Siete
pari" del 02/11). Ora `sw.js` chiede ogni file con `cache: "no-cache"` (ricontrolla col
server, 304 se non è cambiato) e `main.js` ricarica la pagina una volta quando il service
worker nuovo prende il controllo (non al primo avvio, non con un form aperto); quando l'app
torna in primo piano chiede anche `registration.update()`. Collaudato in Chrome simulando un
deploy: pagina ricaricata da sola con i file nuovi. Nota per i collaudi: in Chrome headless
il profilo sotto `%TEMP%` rompe la CacheStorage; serve un profilo fuori da Temp.

## Scheda Invia spenta (02/11/2026)

Nicolò non la usava: `TAB_INVIA = false` in `js/ui.js` la toglie dalla barra (e con lei
l'impostazione del bot). Pannello, link e codice restano: per rimetterla basta `true`.

È un **repo Git separato e pubblico** (`Trava91/burocrazia-app`): il sorgente non
contiene segreti (il PAT lo inserisce l'utente a runtime, resta in `localStorage`).

## Ruolo vs Telegram (divisione netta)

- **App = cruscotto.** Gestione *strutturata e istantanea*: vedere le liste, completare
  con uno swipe, aggiungere con un calendario. Scrive subito su GitHub, **salta il cron
  orario** (niente latenza ≤1h).
- **Telegram = cassetta postale + campanello.** Cattura *grezza* — **vocali e foto**
  (le elabora il PC con whisper/visione) — e **avvisi push** (solo Telegram può "suonare"
  il telefono senza un server). La tab "Invia" (solo deep-link al bot) è spenta dal 02/11/2026.

L'app tiene **solo il PAT GitHub**, non il token Telegram (un segreto in meno sul telefono).

## Regola d'oro: lo schema JSON è il CONTRATTO

L'app replica in JavaScript (`js/model.js`) **solo le mutazioni strutturate** dei motori
Python (`scadenzario.py`, `memoria.py`, `lista_spesa.py`, `cloud_inbox.py`): avanzamento
delle ricorrenze, slug degli id, formato giorni, schema completo delle voci. Il parser di
linguaggio naturale, la trascrizione e la visione **restano** su Telegram/PC.

> **Se cambia un campo dei JSON, va aggiornato su ENTRAMBI i lati**: i motori Python
> *e* `js/model.js` (scadenze, appunti, spesa), `js/calendario.js` (`turni.json`,
> `agenda.json`) o `js/conti.js` (`conti.json`, `categorie-conti.json`). Lo schema condiviso
> è ciò che tiene insieme i due front-end. `scadenzario/test_calendario.py` confronta Python
> e JS su turni, festività e conflitti; `scadenzario/test_conti.py` su importi, saldo,
> categorie e riepilogo.

## Conflitti di scrittura (app ↔ cron)

App e cron toccano gli stessi JSON. La Contents API richiede lo `sha` corrente:
se è cambiato → HTTP 409. `js/store.js` fa **lock ottimistico**: ri-legge, **riapplica la
modifica per `id`/data** (non per indice) e riprova (max 3). Le scritture sullo stesso
file vanno **in fila** (due tocchi veloci non si pestano lo sha); quando la fila si
svuota la vista torna all'ultimo stato confermato dal server (= rollback di ciò che è
fallito). Per un utente singolo i conflitti sono rari. La skill `/burocrazia`, dal canto
suo, fa **sempre `git pull`** prima di lavorare.

## Stato

**LIVE dal 2026-06-27** su https://trava91.github.io/burocrazia-app/ (repo pubblico
`Trava91/burocrazia-app`, GitHub Pages), installata sul telefono di Nicolò.

- **2026-06-27:** scritta, pubblicata e installata lo stesso giorno. Logica pura
  cross-validata contro i motori Python.
- **2026-07-29:** rinnovo del token con un tap (`?setup=<token>`). Token attuale annuale,
  scade il 29/08/2027 (promemoria `rinnovo-token-pwa-burocrazia` nello scadenzario).
- **2026-10-14:** scheda Calendario. **2026-10-15:** profilo Valentina. **2026-10-30:** vista Insieme a righe.
- **2026-11-02:** scheda Conti e scheda Invia spenta. **2026-11-07:** notifiche dei Conti.
  **2026-11-08:** spunta della spesa.
- **2026-11-27:** carte fedeltà e tessere sanitarie; l'app di Valentina diventa "Burocrazia"
  col logo di Nicolò (`buro-v25`; sul suo telefono nome e logo li aggiorna Chrome a un avvio:
  da controllare).
- **Aperto:** le notifiche dei Conti non sono ancora state provate sui due telefoni (11/11/2026).

## Limiti noti (per onestà)

- **Push dall'app solo per i Conti** (vedi "Notifiche dei Conti"): gli avvisi di scadenze e
  appuntamenti restano a Telegram.
- **Scritture offline non supportate in v1**: offline si legge (snapshot in `localStorage`),
  non si scrive. Coda offline → eventuale Fase 2.
- **Cattura vocali/foto**: non avviene nell'app (richiede whisper/visione sul PC) — si fa
  su Telegram via deep-link.
