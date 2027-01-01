import {start} from './start.js';
import {getAuth} from './firebase-auth.js';

const db=await start(false);

const el=id=>document.getElementById(id);
const state=el('state'),apply=el('apply');
const digest='374ce4416f3f254a9b13be729c6b821230a724d45c53ae6fb38965583c13f263';
const paths=['menu','settings','tables','expenseCatalog','expenses','iceStock','orders','orderCounter',
  'staffDevices','attendance','devices','stockMaterials','stockReceipts','recipeDrafts','activeMerges'];
const local=db.app.options.projectId==='demo-asina-test'&&location.origin==='http://127.0.0.1:4173';
const size=x=>Object.keys(x||{}).length;
const summary=d=>size(d.menu)+' ürün, '+size(d.tables)+' masa, '+size(d.expenses)+' gider, '+size(d.orders)+' sipariş';
let incoming,busy=false;
document.querySelector('main').hidden=false;
function done(d){
  state.textContent='Test kopyası etkin. '+summary(d)+'.';
  el('undo').hidden=false;
  document.querySelector('a').hidden=false;
  apply.hidden=el('note').hidden=el('choose').hidden=true;
}
function queued(){
  if(Object.keys(localStorage).some(k=>k.startsWith('asina_manual_payment_v1:')))return true;
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('asina-order-outbox',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('orders',{keyPath:'creationId'});
    request.onerror=reject;
    request.onsuccess=()=>{
      const count=request.result.transaction('orders').objectStore('orders').count();
      count.onsuccess=()=>resolve(count.result>0);
      count.onerror=reject;request.result.close();
    };
  });
}
async function receive(raw){
  if(busy||!el('undo').hidden)return;
  apply.hidden=true;
  try{
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    if(!local&&Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==digest)throw Error();
    const data=JSON.parse(raw);
    if(!size(data.menu)||!size(data.tables)||!size(data.orders)||!size(data.expenseCatalog)||
      Object.keys(data).some(k=>!paths.includes(k)))throw Error();
    incoming=data;
    state.textContent=summary(data)+'. Kopya hazır.';
    apply.hidden=false;
  }catch{state.textContent='Dosya doğrulanamadı. Özel aktarım bağlantısını tekrar açın.';}
}
function swap(old,restore){
  if(!old||!!old.comparisonBackup!==restore)return;
  const next={...old},previous={};
  const source=restore?(old.comparisonBackup.data||{}):incoming;
  if(!source)return;
  for(const k of paths){
    if(old[k]!=null)previous[k]=old[k];
    if(source[k]!=null)next[k]=source[k];else delete next[k];
  }
  if(restore){
    next.comparisonHistory={...old.comparisonHistory,[old.comparisonBackup.id]:previous};
    delete next.comparisonBackup;
    if(!old.comparisonBackup.hadCatalog){
      next.catalogImport={...old.catalogImport};delete next.catalogImport.v1;
      if(!size(next.catalogImport))delete next.catalogImport;
    }
  }else{
    next.comparisonBackup={id:crypto.randomUUID(),hadCatalog:!!old.catalogImport?.v1};
    if(size(previous))next.comparisonBackup.data=previous;
    if(!next.catalogImport?.v1)next.catalogImport={...old.catalogImport,v1:{imported:true}};
  }
  return next;
}
// Tek bir koşullu HTTP yazımı, büyük UTF-8 kaydını WebSocket parçalarına ayırmaz.
async function endpoint(){
  if(local)return 'http://127.0.0.1:9000/.json?ns=demo-asina-test-default-rtdb';
  const base='https://asina-pos-test-default-rtdb.firebaseio.com';
  if(db.app.options.databaseURL!==base||db.app.options.projectId!=='asina-pos-test')throw Error();
  const token=await getAuth(db.app).currentUser.getIdToken();
  return base+'/.json?auth='+encodeURIComponent(token);
}
const safe={cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'};
async function read(){
  const response=await fetch(await endpoint(),{...safe,headers:{'X-Firebase-ETag':'true'}});
  const tag=response.headers.get('ETag');
  if(!response.ok||!tag)throw Error();
  return {tag,data:await response.json()||{}};
}
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>same(a[k],b[k]));
}
async function commit(restore){
  if(busy||(!restore&&!incoming))return;
  if(restore&&!confirm('Kopyadaki değişiklikler arşivlenip önceki test verileri geri getirilsin mi?'))return;
  busy=apply.disabled=el('restore').disabled=true;
  try{
    if(!navigator.onLine)throw Error();
    if(await queued()){state.textContent='Bekleyen sipariş veya ödeme var. Önce test uygulamasında eşitleyin.';return;}
    state.textContent='Test kayıtları kontrol ediliyor…';
    const current=await read();
    const next=swap(current.data,restore);
    if(!next)throw Error();
    const response=await fetch(await endpoint(),{...safe,method:'PUT',
      headers:{'If-Match':current.tag,'Content-Type':'application/json'},body:JSON.stringify(next)});
    if(response.status===412){
      state.textContent='Test kayıtları değişti. Test uygulamasını kapatıp tekrar deneyin.';return;
    }
    if(!response.ok)throw Error();
    const {data}=await read();
    if(!same(data,next))throw Error();
    if(restore){location.reload();return;}
    done(data);
  }catch{state.textContent='Aktarım doğrulanamadı. Bağlantıyı kontrol edip sayfayı yenileyin.';}
  finally{busy=apply.disabled=el('restore').disabled=false;}
}
apply.onclick=()=>commit(false);
el('restore').onclick=()=>commit(true);
el('file').onchange=async e=>{
  apply.hidden=true;incoming=null;
  if(!e.target.files[0])return;
  if(local&&!e.target.files[0].name.startsWith('asina-kopya'))return receive(await e.target.files[0].text());
  el('unlock').hidden=false;
  state.textContent='Sohbetteki aktarım kodunu girin.';
};
el('decode').onclick=async()=>{
  const btn=el('decode');
  btn.disabled=true;
  try{
    const sealed=JSON.parse(await el('file').files[0].text());
    const bytes=Uint8Array.from(atob(sealed.asina),c=>c.charCodeAt(0));
    const pass=new TextEncoder().encode(el('code').value.trim());
    const base=await crypto.subtle.importKey('raw',pass,'PBKDF2',false,['deriveKey']);
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes.slice(0,16),iterations:600000,hash:'SHA-256'},
      base,{name:'AES-GCM',length:256},false,['decrypt']);
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(16,28)},key,bytes.slice(28));
    el('code').value='';
    await receive(new TextDecoder().decode(data));
    if(!apply.hidden)el('choose').hidden=true;
  }catch{state.textContent='Dosya veya aktarım kodu hatalı.';}
  finally{btn.disabled=false;}
};
const existing=await read().then(r=>r.data).catch(()=>{
  state.textContent='Test kayıtları okunamadı. Bağlantınızı kontrol edin.';
  throw Error('Okuma başarısız');
});
if(existing.comparisonBackup)done(existing);
