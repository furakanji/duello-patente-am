# Duello Patente AM — Quiz Multiplayer 1v1

Web app **strictly mobile-first** per sfide 1v1 in tempo reale sui **1.582 quiz ministeriali ufficiali** per la Patente AM (Ministero delle Infrastrutture e dei Trasporti), 100% compatibile con i piani gratuiti (**Firebase Spark** + **Vercel** o **Firebase Hosting**).

## Caratteristiche Principali

- **Dataset ufficiale 100% deterministico:** 1.582 domande estratte direttamente dal PDF ministeriale (`scripts/extract_quiz.py` → `src/data/domande_am.json`), incluse 717 domande con 113 figure ufficiali ad alta nitidezza in `public/images/quiz/`.
- **Zero letture Firestore sul catalogo quiz:** le domande sono nel bundle statico; Firestore sincronizza solo il documento di stanza `rooms/{roomId}` con `onSnapshot`.
- **Due modalità ufficiali:**
  - **Light:** 10 domande · 10 minuti · Idoneo con massimo **1 errore** (9/10).
  - **Esame Reale (Full):** 30 domande · 30 minuti · Idoneo con massimo **3 errori** (27/30).
- **1v1 in tempo reale:** invito con link diretto `/play/{roomId}` + copia link + condivisione nativa (`navigator.share` / WhatsApp), badge live dell'avversario (🟡 sta rispondendo / 🟢 ha consegnato senza anticipare il punteggio), attesa asincrona e sblocco simultaneo dei risultati.
- **Resiliente al refresh:** stato della prova su Firestore + bozza risposte in `localStorage` per recuperare risposte e timer residuo se la pagina viene ricaricata.
- **Revisione errori + Rivincita:** revisione completa di tutte le domande sbagliate o lasciate in bianco e pulsante *Rivincita* nella stessa stanza.

---

## 1. Avvio in Locale

```bash
npm install
npm run dev
```

> **Nota:** Se non hai ancora configurato il file `.env` con le chiavi Firebase, l'app si avvia automaticamente in **Modalità Demo Locale** (puoi aprire il link `/play/{roomId}` in una seconda scheda dello stesso browser per testare subito il 1v1).

### Rigenerare il dataset dal PDF ministeriale (opzionale)

```bash
pip install pdfplumber pypdf pillow
python3 scripts/extract_quiz.py --download
```

---

## 2. Configurazione Firebase (Piano Spark Gratuito)

1. Vai su [Firebase Console](https://console.firebase.google.com/) e crea un nuovo progetto (piano **Spark — gratuito**, nessuna carta richiesta).
2. **Attiva Anonymous Authentication:**
   - Nel menu laterale apri **Build → Authentication → Get started**.
   - Nella scheda **Sign-in method**, abilita **Anonymous** e salva.
3. **Crea Cloud Firestore:**
   - Apri **Build → Firestore Database → Create database**.
   - Scegli una region europea (es. `eur3` o `europe-west1`) e avvia in **Production mode**.
   - Nella scheda **Rules**, incolla il contenuto del file [`firestore.rules`](./firestore.rules) di questo progetto e clicca **Publish**.
4. **Registra la Web App e copia le chiavi:**
   - Clicca l'icona ingranaggio (**Project settings**) → **Your apps** → icona Web (`</>`).
   - Registra l'app (es. `duello-patente-am`) e copia i valori di `firebaseConfig`.
5. **Inserisci le chiavi nel progetto:**
   - Copia `.env.example` in `.env`:
     ```bash
     cp .env.example .env
     ```
   - Compila le 6 variabili:
     ```env
     VITE_FIREBASE_API_KEY=...
     VITE_FIREBASE_AUTH_DOMAIN=...
     VITE_FIREBASE_PROJECT_ID=...
     VITE_FIREBASE_STORAGE_BUCKET=...
     VITE_FIREBASE_MESSAGING_SENDER_ID=...
     VITE_FIREBASE_APP_ID=...
     ```

---

## 3. Deploy Online Gratuito

### Opzione A: Vercel (Consigliata — 2 minuti)

1. Carica il repository su GitHub (il file `.env` è ignorato da git; il file [`vercel.json`](./vercel.json) gestisce già il routing SPA per `/play/:roomId`).
2. Vai su [vercel.com](https://vercel.com/) → **Add New Project** → importa il repository.
3. In **Environment Variables**, aggiungi le 6 variabili `VITE_FIREBASE_*` del tuo `.env`.
4. Clicca **Deploy**. Avrai subito un URL HTTPS pronto da condividere su WhatsApp.

### Opzione B: Firebase Hosting (Free Tier)

1. Installa Firebase CLI e accedi:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
2. Collega il tuo progetto Firebase (sostituisci `<PROJECT_ID>`):
   ```bash
   firebase use --add <PROJECT_ID>
   ```
3. Compila e pubblica app + regole Firestore (usa già [`firebase.json`](./firebase.json)):
   ```bash
   npm run build
   firebase deploy
   ```
