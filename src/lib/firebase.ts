import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, onAuthStateChanged, signInAnonymously, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { getOrCreateLocalSessionUid } from './storage'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig)
  auth = getAuth(app)
  db = getFirestore(app)
}

export { auth, db }

let authPromise: Promise<string> | null = null

/**
 * Garantisce un UID utente autenticato via Firebase Anonymous Auth.
 * In Modalità Demo Locale (senza chiavi .env) restituisce un UID stabile per scheda browser.
 */
export function ensureAuthUid(): Promise<string> {
  if (!isFirebaseConfigured || !auth) {
    return Promise.resolve(getOrCreateLocalSessionUid())
  }
  if (auth.currentUser) {
    return Promise.resolve(auth.currentUser.uid)
  }
  if (!authPromise) {
    authPromise = new Promise<string>((resolve, reject) => {
      const unsubscribe = onAuthStateChanged(
        auth!,
        async (user) => {
          unsubscribe()
          if (user) {
            resolve(user.uid)
            return
          }
          try {
            const cred = await signInAnonymously(auth!)
            resolve(cred.user.uid)
          } catch (err) {
            authPromise = null
            reject(err)
          }
        },
        (err) => {
          unsubscribe()
          authPromise = null
          reject(err)
        },
      )
    })
  }
  return authPromise
}
