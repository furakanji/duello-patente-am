# Duello Patente AM — Quiz Multiplayer 1v1 & Allenamento Solo

Web app **strictly mobile-first** per sfide 1v1 in tempo reale e simulazioni individuali d'esame sui **1.582 quiz ministeriali ufficiali** per la Patente AM (Ministero delle Infrastrutture e dei Trasporti), 100% compatibile con i piani gratuiti (**Firebase Spark** + **Vercel** o **Firebase Hosting**).

## Caratteristiche Principali

- **Dataset ufficiale 100% deterministico:** 1.582 domande estratte direttamente dal PDF ministeriale (`scripts/extract_quiz.py` → `src/data/domande_am.json`), incluse 717 domande con 113 figure ufficiali ad alta nitidezza in `public/images/quiz/`.
- **Accesso rapido con Email (senza verifica):** ogni giocatore inserisce la propria email e nickname; profili (`players/{email}`) e storico test (`attempts/{id}`) vengono salvati automaticamente su Firestore.
- **Due modalità 1v1 + Modalità Solo 30:**
  - **1v1 Light:** 10 domande · 10 minuti · Idoneo con massimo **1 errore** (9/10).
  - **1v1 Esame Reale (Full):** 30 domande · 30 minuti · Idoneo con massimo **3 errori** (27/30).
  - **Sfida da Solo (`/solo`):** pagina dedicata per simulazioni individuali da **30 domande** (30 minuti, max 3 errori) con accesso via email e revisione errori.
- **Storico Personale (`/storico`):** riepilogo test svolti, test superati (Idoneo), record 1v1, copertura percentuale delle 1.582 domande ministeriali e lista cronologica delle prove.
- **Pagina Segreta Admin (`/admin`):** non collegata nella navigazione pubblica e protetta da PIN (`VITE_ADMIN_PIN`, default `AM2026ADMIN`), mostra tutti i profili registrati, quanti test hanno svolto/superato, la **percentuale esatta di domande uniche sottoposte** su 1.582, lo storico espandibile per profilo ed esportazione CSV.

---

## 1. Avvio in Locale

```bash
npm install
npm run dev
```

### Rigenerare il dataset dal PDF ministeriale (opzionale)

```bash
pip install pdfplumber pypdf pillow
python3 scripts/extract_quiz.py --download
```

---

## 2. Configurazione Firebase (Piano Spark Gratuito)

1. Vai su [Firebase Console](https://console.firebase.google.com/) e apri il tuo progetto (piano **Spark — gratuito**).
2. **Attiva Anonymous Authentication:**
   - **Build → Authentication → Sign-in method** → abilita **Anonymous** e salva.
3. **Configura Cloud Firestore & Regole:**
   - **Build → Firestore Database → Rules**: incolla il contenuto aggiornato di [`firestore.rules`](./firestore.rules) (include `rooms`, `players` e `attempts`) e clicca **Publish**.
4. **Variabili d'ambiente (`.env` / Vercel):**
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   VITE_ADMIN_PIN=AM2026ADMIN
   ```

---

## 3. Deploy Online Gratuito (Vercel o Firebase Hosting)

- **Vercel:** importa il repository GitHub, inserisci le variabili `VITE_FIREBASE_*` (e facoltativamente `VITE_ADMIN_PIN` per personalizzare il codice segreto di `/admin`) in **Environment Variables** e clicca **Deploy**.
- **Firebase Hosting:** esegui `npm run build` e poi `firebase deploy`.
