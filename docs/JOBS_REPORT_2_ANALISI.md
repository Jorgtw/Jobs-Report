# Jobs-Report 2.0: analisi iniziale

Base: commit GitHub `e811fe5a708a72536f3b1d67dada50c7a7abec58`, ramo `development/jobs-report-2`.

La copia di lavoro è separata dal progetto locale esistente. Le differenze rispetto alla copia locale sono state confrontate con le impronte GitHub. Non sono state applicate migrazioni al database.

## Stato del codice

- `ProjectsView.tsx` gestisce una descrizione testuale, un referente di cantiere e le impostazioni di compensazione per lavoratore.
- `WorkerCompensationFields.tsx` prevede compensi orari, a unità o fissi, ma non un importo orario specifico nel progetto.
- `CommunicationsHub.tsx` ha già un'esportazione PDF; deve essere estesa per le immagini.
- Le traduzioni sono organizzate nelle sei cartelle `it`, `en`, `es`, `da`, `pl` e `tr`.

## Ordine di lavoro

1. Verificare compilazione e test della base senza collegarsi alla produzione.
2. Progettare checklist e contatti multipli, mantenendo i dati esistenti.
3. Aggiungere la tariffa per progetto e lavoratore, verificando i calcoli sui rapportini precedenti e gli export.
4. Aggiungere foto compresse alle comunicazioni, accessi isolati per azienda, cancellazione programmata dopo 60 giorni e PDF con immagini ancora disponibili.
5. Verificare le sei lingue, sicurezza e funzionamento su schermi piccoli, usando un ambiente di prova separato.

## Vincoli

Nessuna modifica a `main`, database di produzione o applicazione pubblicata senza approvazione. La connessione Git diretta a GitHub non è disponibile in questo ambiente; la copia attuale è una copia dei file, non un clone Git collegato al ramo.

## Ambiente di prova

Il progetto Supabase separato `Jobs-Report-2-Test` ha identificativo `pquwmzbbmltenwugqdam`. È stato creato vuoto, con RLS automatico per le nuove tabelle abilitato e concessione automatica dell'accesso API disabilitata. Non contiene ancora lo schema dell'applicazione e non è collegato a Vercel.

Gli script SQL nel repository sono in prevalenza migrazioni incrementali. Ad esempio `supabase-multi-tenant.sql` modifica tabelle già esistenti, e la ricerca negli script non ha individuato una definizione iniziale completa per `workers`, `clients`, `projects`, `rapportini` e `rapportini_workers`. Non eseguirli indiscriminatamente su un progetto vuoto: serve prima una base verificabile, ottenuta da uno schema senza dati o ricostruita e verificata in ambiente isolato. Occorre includere funzioni, trigger, permessi, RLS e storage, non soltanto le tabelle.

Su Vercel le variabili Supabase e altre variabili sensibili sono assegnate a tutti gli ambienti. Prima di pubblicare una preview, configurare le variabili Preview specifiche del ramo con valori del progetto di test e verificare che nessuna funzione server utilizzi chiavi di produzione. Non collegare la preview allo schema di produzione.

## Verifica notifiche e sicurezza — 15 dicembre 2026

- La definizione del trigger di produzione `notifica_messaggi`, osservata in sola lettura, contiene una chiave privilegiata. La chiave non è stata inserita in questi documenti. È stata esposta durante la verifica e va considerata compromessa: predisporre la rotazione e una modalità di autenticazione del webhook che non inserisca segreti nella definizione del trigger. Gli interventi sulla produzione richiedono approvazione e una verifica preliminare delle dipendenze, perché la rotazione può interrompere servizi esistenti.
- Nel sorgente della funzione push la selezione dei destinatari applicava il filtro per ruolo ma non per utente o progetto; il testo del messaggio poteva quindi comparire nelle notifiche di altri lavoratori della stessa azienda. Nella copia locale è stata introdotta una selezione restrittiva, mantenendo l'intersezione con i lavoratori già autorizzati per l'azienda e rifiutando tipi sconosciuti. Per i progetti si usano gli assegnatari presenti in `assigned_worker_ids`.
- Le otto verifiche locali coprono destinatario singolo, utenti esterni, progetto, mancanza di destinatari e tipi sconosciuti. Non sostituiscono un test integrato di Supabase, né dimostrano che il codice attualmente pubblicato coincida con questo sorgente.
- Questa correzione non è stata pubblicata e non risolve da sola la gestione della chiave. Non sono state eseguite modifiche su produzione, Vercel o database di test.

## Fase checklist — sviluppo locale

- Interfaccia progetto: aggiunta, modifica, spunta e rimozione delle attività; visualizzazione in sola lettura per gli utenti senza permesso di modifica del progetto. Le etichette sono disponibili in italiano, inglese, spagnolo, danese, polacco e turco. La descrizione esistente resta separata e invariata.
- `supabase_migration_v2_project_checklist.sql` prepara la colonna JSON e aggiorna la funzione di salvataggio in modo atomico. La migrazione è stata derivata dal file SQL nel repository, non dalla definizione effettiva del server: confrontare le due versioni prima di qualsiasi esecuzione per evitare di sovrascrivere cambiamenti successivi. Non è stata applicata ad alcun database.
- La nuova interfaccia richiede l'applicazione della migrazione corrispondente; con il vecchio database il salvataggio della checklist non è garantito. Non distribuire questa versione senza la migrazione.
- Verificati TypeScript senza emissione e 96 scenari esistenti di compensazione. Mancano ancora verifica del salvataggio su database isolato, test dell'interfaccia, controllo permessi e verifica visiva delle sei lingue. Lo schema completo dell'ambiente test resta da ricostruire.

## Collaudo database di prova — checklist

Nel solo progetto Supabase `Jobs-Report-2-Test` (pquwmzbbmltenwugqdam) è stata creata la base sintetica minima `scripts/fixtures/checklist-test-baseline.sql`, con RLS attivata e senza policy di accesso per le tabelle fittizie. È stata applicata una trascrizione equivalente della migrazione checklist; non è lo schema completo dell'app e non rappresenta la configurazione di produzione. Non sono stati copiati dati reali o chiavi.

La prova `scripts/test-checklist-synthetic.sql`, eseguita nell'editor SQL come proprietario, è terminata con successo e rollback: copre creazione, modifica, spunta, rimozione, descrizione precedente, rifiuto di un valore non-array e rilettura. Il rollback non lascia il progetto fittizio nel database; le tabelle sintetiche e la migrazione rimangono nel progetto di prova. Il test non esercita i permessi RLS, il browser, l'interfaccia o lo schema reale. Restano necessari i test con utenti effettivi e una base completa verificata.

## Anteprima locale e contatti aggiuntivi

È disponibile un'anteprima isolata della schermata progetti, avviata con `npx vite --config scripts/demo-projects.config.ts` e raggiungibile solo da questo computer alla pagina `/preview-checklist.html` sulla porta 5193. Usa il componente progetti reale ma sostituisce servizi e dati con implementazioni locali; i cambiamenti vengono salvati nel browser, non in Supabase. Non è la versione completa dell'app. L'anteprima resta disponibile solo finché il server locale è attivo.

Aggiunti nella copia locale contatti aggiuntivi (nome, telefono, email) senza eliminare il referente principale esistente, con etichette nelle sei lingue. La migrazione separata `supabase_migration_v2_project_contacts.sql` è predisposta ma non applicata: dipende dalla migrazione checklist e sostituisce la funzione di salvataggio, da confrontare con la versione reale prima di un eventuale uso. Testati nell'anteprima locale: aggiunta e persistenza di un contatto, spunta e persistenza checklist. TypeScript senza errori; mancano test database, RLS e collaudo con l'app completa. Nessuna modifica alla produzione o a GitHub.

## Tariffa oraria per progetto

Aggiunto campo facoltativo per ciascun lavoratore nel progetto; se vuoto usa la tariffa ordinaria del lavoratore, mentre zero è un valore esplicito. Nei riepiloghi il calcolo usa la tariffa attuale del progetto anche sui rapportini precedenti, sia per il lavoratore principale sia per quelli aggiuntivi. La tariffa straordinaria e il costo extra rimangono quelli del lavoratore. La modifica può cambiare i totali storici: intenzione esplicita dell'utente.

La migrazione `supabase_migration_v2_project_hourly_rate.sql` è predisposta ma non eseguita; dipende dalle migrazioni checklist e contatti e va confrontata con la funzione effettiva del server. I test locali di riepilogo coprono tariffa retroattiva, lavoratore aggiuntivo e tariffa zero, oltre ai 96 scenari preesistenti. TypeScript e controllo visivo del campo superati. Non sono ancora testati database reale, permessi, tutti gli export o il ciclo completo nell'app. L'anteprima salva solo nel browser.

## Fotografie nelle comunicazioni — primo componente locale

Preparata la compressione nel browser (`src/utils/communicationPhoto.ts`): accetta JPEG, PNG e WebP fino a 15 MiB, limita il lato maggiore a 1600 pixel, converte in JPEG (qualità 0,8) e non copia i metadati originali; eventuale trasparenza viene sostituita con bianco. Verificate dimensioni e rifiuto di input invalidi, e un test reale in browser ha convertito un PNG 2400×1200 in JPEG 1600×800. TypeScript senza errori.

La compressione non è ancora collegata alle comunicazioni. Mancano ancora caricamento sicuro, autorizzazioni per destinatario, eliminazione programmata dopo 60 giorni e foto nel PDF. Non è stato applicato alcun cambiamento a Supabase, GitHub o produzione. I formati non supportati (ad esempio HEIC) vanno segnalati all'utente quando si integra il selettore.

## PDF comunicazioni — impaginazione

Il componente di esportazione usa ora una funzione che divide i messaggi lunghi tra pagine invece di scriverli oltre il margine. La stessa funzione accetta immagini JPEG già autorizzate e le ridimensiona e dispone su una pagina adatta; è stata verificata con un JPEG fittizio, ma l'app non le passa ancora fotografie reali perché caricamento e controllo autorizzazioni non sono completati. Test automatici: testo lungo, presenza di inizio e fine, JPEG incorporato e salto pagina. TypeScript senza errori. Nessun deploy o intervento sul database.

## Archivio foto — preparazione locale

Predisposti il servizio `src/services/communicationPhotos.ts` per comprimere e caricare JPEG nel bucket privato, elencare e scaricare i file, e la migrazione bozza `supabase_migration_v2_communication_photos_DRAFT.sql`. I percorsi contengono ID azienda e messaggio; la bozza richiede accesso al messaggio tramite le sue policy RLS, limita il caricamento al mittente con appartenenza all'azienda e nasconde gli oggetti dopo 60 giorni. Nascondere non equivale a eliminare: manca ancora la cancellazione fisica programmata mediante Storage API.

La bozza non è stata applicata; deve essere controllata rispetto a tutte le policy effettive e verificata con mittente, destinatario, altro utente della stessa azienda e altra azienda. Eventuali altre policy permissive sul bucket potrebbero allargare l'accesso; verificare anche la limitazione di dimensione e l'appartenenza a più aziende. Il servizio non è ancora collegato all'interfaccia; restano da gestire errori e pulizia dei file in caso di invio parziale e il destinatario multiplo. Test eseguiti con storage simulato: identificativi, percorso, assenza di sovrascrittura, filtro elenco e propagazione errori; non dimostrano l'efficacia delle RLS reali. TypeScript senza errori.

## Conservazione foto per 60 giorni — preparazione locale

Preparata la funzione server `supabase/functions/purge-communication-photos` che individua JPEG validi caricati almeno 60 giorni prima e li elimina tramite Storage API. Sono esclusi file recenti, nomi non validi e file senza data valida; questi ultimi richiedono verifica manuale. Un segreto di chiamata protegge la funzione, ma la configurazione concreta e l'autorizzazione della piattaforma devono essere verificate in test prima del deploy. I test simulati coprono esattamente il limite di 60 giorni, oltre 100 file, lotti e fallimenti di lettura/cancellazione. La scansione completa può diventare costosa su archivi molto grandi e deve essere valutata prima della messa in servizio.

La funzione NON è stata distribuita, non è pianificata e non è stata provata contro Storage reale; pertanto nessuna eliminazione automatica è attiva. È necessario configurare e testare separatamente il programma pianificato e monitorare i fallimenti, verificare RLS, e completare l'integrazione con l'interfaccia e il PDF. Nessuna modifica alla produzione.

## Collegamento fotografie — implementazione locale non pronta per distribuzione

Nella copia locale le comunicazioni consentono di selezionare una foto per un messaggio o una risposta. Dopo la creazione del messaggio, la foto viene compressa e caricata per ciascun messaggio generato; un errore parziale viene segnalato per evitare di presentarlo come invio completo. Un componente tenta di mostrare le foto accessibili. Il PDF recupera i file disponibili e interrompe la generazione mostrando un errore se il recupero fallisce; richiede quindi il bucket configurato.

TypeScript e test del servizio con storage simulato passati. Nessun test integrato su Supabase o nell'interfaccia reale: non distribuire questa versione. Prima occorre verificare RLS, invio a destinatari multipli e risposta, compressione di formati non supportati, errori parziali e recupero, ordinamento tra evento realtime e caricamento (il messaggio può arrivare prima della foto), RLS sulla SELECT dopo INSERT, scadenza, PDF e scheduling effettivo della cancellazione. Le foto non sono incluse nel meccanismo di inoltro. Il bucket e la funzione di pulizia non sono stati distribuiti o pianificati. La produzione non è stata modificata.

## Verifica RLS sintetica nel progetto di prova

Eseguito su Jobs-Report-2-Test lo script transazionale `scripts/test-photo-rls-synthetic.sql` (con schema fittizio, non lo schema reale): mittente e destinatario possono leggere gli oggetti recenti, il mittente può inserire metadati, il destinatario non può inserirli, un altro lavoratore della stessa azienda e uno di altra azienda non possono leggerli, gli oggetti di 61 giorni non sono visibili. Il comando è terminato senza errori; verificato successivamente che tabella e bucket temporanei siano assenti dopo ROLLBACK. La prova verifica policy RLS su metadati sintetici, non caricamento o download effettivi via Storage API; non dimostra l'efficacia delle policy con lo schema e le policy reali. Lo script non applica la migrazione in modo permanente.

## Test locale del flusso foto e PDF

La foto viene ora compressa e validata prima di creare il messaggio; la stessa immagine compressa è riutilizzata per destinatari multipli. I test TypeScript e di trasporto simulato sono passati. Un test nel browser con archivio simulato in memoria ha verificato insieme compressione, caricamento, elenco, recupero e incorporazione nel PDF. Non è un test contro Supabase Storage reale, non verifica autenticazione o interfaccia completa e non attiva la cancellazione programmata. Nessuna modifica alla produzione.

## Archivio reale nel progetto di prova

Creato nel solo progetto Supabase Jobs-Report-2-Test il bucket privato `jr2-photo-api-test`, limite 4 MB e MIME `image/jpeg`; non ha policy di accesso per utenti applicativi. È stato confermato nel pannello Storage. Il tentativo di caricare l'immagine fittizia `scripts/fixtures/pdf-test-image.jpg` attraverso il selettore del browser non è riuscito perché la connessione di controllo del browser non era disponibile. Non è stato osservato alcun caricamento riuscito: il test Storage API reale, i permessi per utenti effettivi e la cancellazione programmata restano da eseguire. Il bucket può rimanere vuoto nel progetto di prova. Nessuna modifica alla produzione.

## Caricamento reale su Storage di prova

Il 16 dicembre 2026 la foto fittizia `pdf-test-image.jpg` è stata caricata tramite il pannello Supabase nel bucket privato `jr2-photo-api-test` del progetto di test. Il pannello ha mostrato il messaggio di caricamento riuscito e l'anteprima dell'immagine. Un tentativo di osservare l'evento download è scaduto, quindi non viene considerato verificato il download tramite app. Il file rimane nel bucket di test. Questa prova utilizza il pannello amministrativo e non dimostra i permessi degli utenti applicativi, il caricamento dall'app, il PDF o la cancellazione automatica. Nessun intervento in produzione.

## Isolamento dell'archivio reale di prova

Verificato nel progetto Jobs-Report-2-Test con una transazione SQL: l'amministratore vede i metadati della foto di prova nel bucket `jr2-photo-api-test`, mentre i ruoli `authenticated` (con un utente simulato) e `anon` non li vedono. Il bucket non ha policy applicative: questa è una verifica di assenza di accesso, non prova dell'accesso del destinatario autorizzato né una richiesta HTTP a Storage. Il file di prova rimane nel bucket. Un tentativo di creare un blob Git non collegato a un ramo via integrazione GitHub ha restituito 403: il connettore non dispone ancora della scrittura sul repository. Nessuna modifica a main o produzione.

## Ripresa del 17 dicembre 2026

I test automatici locali di conservazione con data simulata includono il confine dei 60 giorni e non richiedono attesa; sono passati insieme ai test PDF e ai 96 scenari sui compensi. Questo non prova che la cancellazione sia pianificata o che i file vengano eliminati nello Storage di test. È stata aggiunta una ripetizione limitata della ricerca foto quando un messaggio arriva prima del completamento dell'upload; la lista viene ricaricata anche quando si aggiorna la conversazione. Comportamento non ancora verificato con due utenti collegati e Storage reale. Prima della pubblicazione occorrono ancora database di test completo, policy effettive, Storage API e scheduler funzionanti, verifica integrata, e revisione della migrazione rispetto alla funzione effettiva. Chiave privilegiata esposta: rinviata su decisione dell'utente.

## Flusso concordato e schermata rapportino - 18 dicembre 2026

L'amministrazione parte dalla richiesta, seleziona o crea cliente, progetto e personale, definisce attività previste e tariffe. Sul campo il personale sceglie il progetto, consulta le attività previste, descrive il lavoro effettivo e inserisce ore e spese. L'amministrazione verifica e gestisce i successivi stati di fatturazione.

La schermata di compilazione mostra la checklist del progetto in sola lettura e non copia più automaticamente la descrizione prevista nel lavoro svolto. La selezione persistente delle attività svolte non è ancora implementata. Verificato TypeScript con `npx tsc --noEmit`; restano il test visivo e quello integrato. Nessuna modifica alla produzione o pubblicazione.

## Attività svolte nei rapportini - 18 dicembre 2026

Preparata nel ramo la selezione di attività con istantanee id/testo, separate dalla descrizione. La migrazione `scripts/migrations/DRAFT_report_completed_activities.sql` è una bozza derivata dal repository, non applicata; verificare la funzione effettiva e lo schema prima dell'uso. Testata in PostgreSQL isolato con 28 controlli, inclusi salvataggio, conservazione in aggiornamento e rollback per dati non validi. TypeScript e test della selezione passati. Mancano collaudo UI, test integrato, permessi effettivi e aggiornamento export. Non pubblicare prima della migrazione verificata.

## Note e attività svolte

Nel modulo rapportini è stato aggiunto il campo note, conservato in modifica e duplicazione, e la lista delle attività svolte ha un'etichetta nelle sei lingue. TypeScript e test PostgreSQL isolati passati. Non sono ancora verificati il flusso dall'interfaccia, il database completo e gli export delle attività; la migrazione resta una bozza non applicata.

## Database di prova: rapportini

Nel solo progetto `pquwmzbbmltenwugqdam` create le tabelle sintetiche subcontractors, reports, rapportini_workers e rapportini_expenses, il collegamento lavoratore-subappaltatore e la colonna reports.completed_activities. Una transazione con dati fittizi ha verificato inserimenti e rifiuto di riferimenti inesistenti; rollback concluso. Le tabelle hanno RLS attiva e SELECT negata ad authenticated. Mancano ancora policy, funzioni, trigger, indici e confronto completo con lo schema effettivo; non sono pronte per l'app. La funzione di produzione save_report_atomic è SECURITY INVOKER, firma uuid,uuid,jsonb,jsonb,jsonb, impronta definizione 22b3c54ee189e93759471f86512b8e16. Produzione consultata solo in lettura.
