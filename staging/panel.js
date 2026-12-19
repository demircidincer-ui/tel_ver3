// Only the test package uses this UI lock. Firebase Auth still controls database access.
import {ref,get,runTransaction} from './firebase-database.js';

async function verifier(password,salt) {
  const encode=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveBits']);
  const bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',
    iterations:600000,salt:encode.encode(salt)},key,256);
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export async function unlock(db) {
  const path=ref(db,'panelLock/v1');
  const pw=document.querySelector('#pw'), err=document.querySelector('#lerr');
  const submit=document.querySelector('.lbtn');
  const repeat=pw.cloneNode();
  repeat.id='repeat-pw';
  repeat.placeholder='Şifreyi tekrarla';
  repeat.style.letterSpacing='normal';
  repeat.hidden=true;
  pw.after(repeat);
  submit.disabled=true;
  let record;
  try { record=(await get(path)).val(); }
  catch { err.textContent='Bağlantıyı kontrol edip sayfayı yenileyin.'; return new Promise(()=>{}); }
  if (!record) {
    document.querySelector('#login .lsub').textContent='İlk kurulum · Test için yönetici şifresini iki kez girin';
    repeat.hidden=false;
    submit.textContent='Kaydet ve giriş yap';
  }
  const clear=()=>{pw.value='';repeat.value='';};
  window.addEventListener('pagehide',()=>{
    clear();
    document.body.hidden=true;
    document.body.style.display='none';
  });
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  await new Promise(resolve=>{
    window.doLogin=async()=>{
      if(submit.disabled) return;
      if (!pw.value.trim() || (!record && pw.value!==repeat.value)) {
        err.textContent='Şifreyi kontrol edin.';return;
      }
      submit.disabled=true;
      err.textContent='';
      try {
        const salt=record?.salt || crypto.randomUUID();
        const hash=await verifier(pw.value,salt);
        if (!record) {
          const result=await runTransaction(path,old=>old===null ? {salt,hash} : undefined,{applyLocally:false});
          if (!result.committed) {location.reload();return;}
        } else if (record.hash!==hash) {
          err.textContent='Şifre hatalı'; return;
        }
        resolve();
      } catch { err.textContent='Doğrulanamadı. Bağlantıyı kontrol edin.'; }
      finally { clear();submit.disabled=false; }
    };
    submit.disabled=false;
  });
  window.doLogin=()=>{};
  document.querySelector('#login').style.display='none';
  document.querySelector('#app').style.display='block';
  window._appReady=true;
}
