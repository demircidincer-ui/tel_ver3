import { initializeApp } from './firebase-app.js';
import { getAuth, browserLocalPersistence, setPersistence, signInWithEmailAndPassword, signOut } from './firebase-auth.js';
import { getDatabase, connectDatabaseEmulator, forceWebSockets, ref, get, runTransaction } from './firebase-database.js';

const project = @PROJECT@, databaseURL = @URL@, origin = @ORIGIN@;
const local = @LOCAL@, allowed = @UID@;
const gate = document.getElementById('gate');
function stop() {
  gate.textContent = 'TEST durduruldu. Adres, test hesabı veya bağlantı doğrulanamadı.';
  if (!gate.open) gate.showModal();
  throw new Error('Test ortamı doğrulanamadı');
}

async function authenticate(auth) {
  await auth.authStateReady();
  // Keep the Firebase session across launches without storing the password.
  await setPersistence(auth, browserLocalPersistence).catch(() => {
    // Retain the SDK's existing persistence if local storage is unavailable.
    console.warn('Kalıcı oturum için tarayıcı depolamasını kontrol edin.');
  });
  if (auth.currentUser?.uid !== allowed) {
    gate.innerHTML = `<form><strong>Aşina TEST</strong><br>
      <input type="email" placeholder="Test e-postası" required autocomplete="username"><br>
      <input type="password" placeholder="Test şifresi" required autocomplete="current-password"><br>
      <button>Giriş</button><p role="alert"></p></form>`;
    const form = gate.querySelector('form');
    await new Promise(resolve => {
      form.onsubmit = async event => {
        event.preventDefault();
        try {
          const { user } = await signInWithEmailAndPassword(auth, form[0].value, form[1].value);
          if (user.uid === allowed) return resolve();
          await signOut(auth);
        } catch {}
        form[1].value = '';
        form.querySelector('p').textContent = 'Test hesabını kontrol edin.';
      };
    });
  }
  window.testLogout = async () => {
    if (!confirm('Bu cihazdaki test oturumu kapatılsın mı? Tekrar giriş gerekecek.')) return;
    await signOut(auth);
    location.reload();
  };
}

export async function start(seed=true) {
  if (location.origin !== origin) stop();
  let config = {projectId:project, databaseURL};
  if (!local) {
    const response = await fetch("/__/firebase/init.json", {cache:"no-store",redirect:"error"}).catch(() => caches.match("/__/firebase/init.json"));
    if (!response?.ok) stop();
    const copy = response.clone();
    const data = await response.json();
    if (data.projectId !== project || data.databaseURL !== databaseURL ||
        data.authDomain !== project+'.firebaseapp.com' || !data.apiKey) stop();
    config = {...config,apiKey:data.apiKey,authDomain:data.authDomain};
    await (await caches.open("test-config")).put("/__/firebase/init.json",copy);
  }

  const app = initializeApp(config);
  if (!local) await authenticate(getAuth(app));
  forceWebSockets();
  const db = getDatabase(app);
  if (local) connectDatabaseEmulator(db,'127.0.0.1',9000);
  if (seed&&navigator.onLine) await installCatalog(db);
  if(seed){
    const key='asinaComparison';
    if(navigator.onLine){
      const active=(await get(ref(db,'comparisonBackup/id'))).exists();
      localStorage.setItem(key,active?'yes':'no');
    }
    window.comparisonMode=localStorage.getItem(key)==='yes';
  }
  gate.close();
  return db;
}

// One-time, test-only snapshot. Keep previous test settings for recovery.
// Read the marker first so subsequent launches never download the full database.
async function installCatalog(db) {
  if ((await get(ref(db,'catalogImport/v1'))).exists()) return;
  const catalog = await (await fetch('./catalog.json')).json();
  if (Object.keys(catalog.menu).length !== 95 || Object.keys(catalog.tables).length !== 13) stop();
  await runTransaction(ref(db), current => {
    const data = current || {};
    if (data.catalogImport?.v1) return;
    const previous = {menu:data.menu ?? null, tables:data.tables ?? null,
      catOrder:data.settings?.catOrder ?? null, catEmojis:data.settings?.catEmojis ?? null};
    return {...data, menu:catalog.menu, tables:catalog.tables,
      settings:{...data.settings,catOrder:catalog.settings.catOrder,catEmojis:catalog.settings.catEmojis},
      catalogImport:{...data.catalogImport,v1:{previous,installedAt:Date.now()}}};
  }, {applyLocally:false});
}
