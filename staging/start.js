import { initializeApp } from './firebase-app.js';
import { getAuth, signInWithEmailAndPassword, signOut } from './firebase-auth.js';
import { getDatabase, connectDatabaseEmulator, forceWebSockets, ref, runTransaction } from './firebase-database.js';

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
  window.testLogout = async () => { await signOut(auth); location.reload(); };
}

export async function start() {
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
  // Never replace an existing menu, including after a reconnect.
  if (!navigator.onLine) { gate.close(); return db; }
  await runTransaction(ref(db,'menu'), old => old === null ? {
    id_1:{id:1,name:'Test Salep',cat:'Mevsime Özel',season:'tüm',price:200,emoji:'☕'},
    id_2:{id:2,name:'Test Çay',cat:'Mevsime Özel',season:'tüm',price:50,emoji:'🫖'}
  } : undefined, {applyLocally:false});
  gate.close();
  return db;
}
