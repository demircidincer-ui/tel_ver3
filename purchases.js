// Stok ve ödeme raporları aynı belgeden türetilir. Eski giderler değiştirilmez.
const purchases = (() => {
  let ledger = {}, expenses = [], ready = false;
  const el = id => document.getElementById(id);
  const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const money = cents => (cents/100).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
  const normalize = s => s.trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
  const key = r => normalize(r.name)+'|'+r.unit;
  const units = ['adet','L','kg','g','ml','paket','koli'];
  function number(value, places=2) {
    const v=value.trim().replace(',','.');
    if(!new RegExp('^\\d{1,8}(\\.\\d{1,'+places+'})?$').test(v)) throw Error('Miktar ve tutarları kontrol edin.');
    return Math.round(Number(v)*10**places);
  }
  function parse(text) {
    const rows=[];
    let total='';
    for(const raw of text.toLocaleUpperCase('tr').split('\n')){
      const m=raw.trim().match(/^(.+?)\s+[*₺]?([\d.]+[.,]\d\d)\s*(?:TL|₺)?$/);
      if(!m) continue;
      const price=m[2].replace(/\.(?=\d{3}[.,])/g,'');
      if(/^(GENEL\s*)?TOPLAM$/.test(m[1])) {total=price;continue;}
      if(/KDV|TOPLAM|NAKİT|NAKIT|KART|PARA ÜST|İNDİR|POS|TUTAR|ÖDEME|ARA TOP/.test(m[1])) continue;
      const name=m[1].replace(/\s+%\s*\d+$/,'').trim();
      if(/[A-ZİÇÖÜĞŞ]/.test(name)) rows.push({name,price});
    }
    return {rows,total};
  }
  function listen(db,ref,onValue,refresh){
    function sync(){
      const paid=Object.entries(ledger).filter(([,d])=>d.paid).map(([id,d])=>({
        id,purchase:true,category:'Stok alımı',date:d.paid.date,time:d.paid.time,ts:d.paid.ts,
        amount:d.cents/100,note:['Alış',d.no,d.paid.method,...d.rows.map(r=>r.name+' '+r.qty+' '+r.unit)].join(' · ')
      }));
      window._stockPayments=paid;
      window._expenses=expenses.slice().sort((a,b)=>b.ts-a.ts);
      refresh();
      summary();
    }
    onValue(ref(db,'expenses'),snap=>{expenses=Object.values(snap.val()||{});sync();},console.error);
    onValue(ref(db,'stockReceipts'),snap=>{ledger=snap.val()||{};ready=true;sync();},
      ()=>{ready=false;summary();});
  }
  // Stok binlik birimle, parasal değer kuruşla hesaplanır.
  function inventory(source){
    const items=new Map();
    for(const d of Object.values(source||{}).sort((a,b)=>a.ts-b.ts)){
      for(const r of d.rows){
        const v=items.get(key(r))||{name:r.name,unit:r.unit,qty:0,value:0,cost:0};
        const delta=Math.round(r.qty*1000);
        v.qty+=delta;
        v.value+=r.cents;
        if(v.qty>0)v.cost=v.value/v.qty;
        items.set(key(r),v);
      }
    }
    return items;
  }
  let visible=[];
  async function adjust(i,kind){
    const v=visible[i];
    const raw=prompt(`${v.name} · ${v.qty/1000} ${v.unit}\n${kind==='Sayım'?'Sayılan toplam':'Çıkış miktarı'} (${v.unit})`);
    if(raw===null)return;
    const q=number(raw,3);
    const change=kind==='Sayım'?q-v.qty:-q;
    if(!change||v.qty+change<0||(['adet','koli','paket'].includes(v.unit)&&q%1000))
      throw Error('Miktar değişmedi, kesirli adet veya yetersiz stok.');
    const cents=Math.round(v.cost*change);
    if(!confirm(`${kind} · ${v.name}\n${v.qty/1000} → ${(v.qty+change)/1000} ${v.unit} · ${money(cents)}`))return;
    const id=crypto.randomUUID();
    const movement={kind,ts:Date.now(),date:todayStr(),by:staff.current().name,cents,
      rows:[{name:v.name,unit:v.unit,qty:change/1000,cents}]};
    const result=await FB_TRANSACTION(FB_REF(FB_DB,'stockReceipts'),current=>{
      const now=inventory(current).get(key(v));
      if(!now||current[id]||now.qty!==v.qty||now.value!==v.value)return;
      return {...current,[id]:movement};
    },{applyLocally:false});
    if(!result.committed) throw Error('Stok değişti. Tekrar kontrol edin.');
  }
  function summary(){
    if(!el('balances')) return;
    const items=inventory(ledger);
    visible=Array.from(items.values());
    stockView.update(visible,Object.values(ledger),ready);
    const history=Object.entries(ledger).sort((a,b)=>b[1].ts-a[1].ts).map(([id,d])=>{
      if(d.kind)return `<p>${esc(d.date+' · '+d.by+' · '+d.kind+' · '+d.rows[0].name)} · ${d.rows[0].qty} ${esc(d.rows[0].unit)} · ${money(d.cents)}</p>`;
      return `<details><summary>${esc(d.no)} · ${money(d.cents)} · ${esc(d.paid?.method||'—')}</summary>
        ${esc(d.date+' · '+d.no+' · '+d.by)}
        ${d.rows.map(r=>`<p>${esc(r.name)} · ${r.qty} ${esc(r.unit)} × ${money(r.cents/r.qty)} = ${money(r.cents)}</p>`).join('')}
        </details>`;
    });
    el('balances').innerHTML=ready?`<b>Malzeme stoku · ${money(visible.reduce((a,v)=>a+v.value,0))}</b><small>Satış tüketimini elle girin. Dondurma takibi Malzemeler sekmesinde.</small>
      ${visible.map((r,i)=>`<p>${esc(r.name)} <strong>${r.qty/1000} ${esc(r.unit)}</strong></p>
      <small>${money(r.value)} · ${money(r.cost*1000)} / ${esc(r.unit)}</small>
      ${['Tüketim','Fire','Sayım'].map(k=>`<button data-move="${i}" data-kind="${k}">${k}</button>`).join(' ')}`).join('')||'Henüz alış yok'}
      <h4>Hareket geçmişi</h4>${history.join('')}`:'Stok bağlantısı bekleniyor';
    updateNames();
  }
  function updateNames(){
    if(!el('known'))return;
    const names=new Set([...(window.stockCatalogNames||[]),...visible.map(r=>r.name)]);
    el('known').replaceChildren(...Array.from(names,name=>new Option(name,name)));
  }
  window.addEventListener('stock-catalog-ready',updateNames);
  function add(r={}){
    const line=document.createElement('fieldset');
    line.innerHTML=`<input aria-label="Malzeme" list="known" placeholder="Malzeme adı" maxlength="70" required>
      <button type="button" aria-label="Satırı sil">×</button>
      <input aria-label="Miktar" inputmode="decimal" placeholder="Miktar" required>
      <select aria-label="Birim">${units.map(u=>`<option>${u}</option>`).join('')}</select>
      <input aria-label="Satır toplamı" inputmode="decimal" placeholder="Toplam ₺" required>
      <small></small>`;
    line.children[0].value=r.name||'';
    line.children[4].value=r.price||'';
    line.children[1].onclick=()=>{line.remove(); preview();};
    el('lines').append(line);
    preview();
  }
  function read(line){
    const [name,,quantity,unit,price]=line.children;
    const qty=number(quantity.value,3)/1000,cents=number(price.value);
    if(!normalize(name.value)||!qty||!cents||(['adet','paket','koli'].includes(unit.value)&&!Number.isInteger(qty)))
      throw Error('Ürün adı, miktar, birim ve fiyatı kontrol edin.');
    return {name:name.value.trim(),qty,unit:unit.value,cents};
  }
  function preview(){
    let sum=0;
    for(const line of el('lines').children){
      const hint=line.lastElementChild;
      try{
        const r=read(line);
        sum+=r.cents;
        hint.textContent=money(r.cents/r.qty)+' / '+r.unit;
      }catch{hint.textContent='Miktarı ve satır toplamını girin';}
    }
    el('sum').textContent='Geçerli satırlar · '+money(sum);
  }
  function stamp(method){
    return {method,date:todayStr(),ts:Date.now(),time:new Date().toTimeString().slice(0,5),by:staff.current().name};
  }
  async function save(e){
    e.preventDefault();
    const rows=Array.from(el('lines').children,read);
    if(!rows.length) throw Error('Malzeme ekleyin.');
    const cents=rows.reduce((s,r)=>s+r.cents,0);
    if((el('expected').required||el('expected').value)&&number(el('expected').value)!==cents)
      throw Error('Fiş toplamı satırlarla uyuşmuyor.');
    const no=el('receiptNo').value.trim(), date=el('buyDate').value;
    if(!no||!date||date>todayStr()) throw Error('Tarih ve fiş numarası gerekli.');
    const method=el('method').value;
    const doc={no,date,rows,cents,ts:Date.now(),by:staff.current().name};
    doc.paid=stamp(method);
    if(!confirm(`${no} · ${rows.length} kalem · ${money(cents)}\n${method+' · Stok alımı olarak kaydedilecek'}\nOnaylıyor musunuz?`)) return;
    const identity=JSON.stringify([date,normalize(no)]);
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity));
    const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
    const result=await FB_TRANSACTION(FB_REF(FB_DB,'stockReceipts/'+id),old=>old?undefined:doc,{applyLocally:false});
    if(!result.committed) throw Error('Bu fiş zaten kayıtlı.');
    reset();
    el('buy').hidden=true;
    stockView.show(1);
  }
  function reset(){
    el('buy').reset();
    el('buyDate').value=todayStr();
    el('expected').required=false;
    el('lines').replaceChildren();
    add();
  }
  async function scan(file){
    if(!file)return;
    if(!confirm('Taranan satırlar bu taslağın yerini alacak. Devam edilsin mi?'))return;
    el('notice').textContent='Fiş cihazda okunuyor…';
    let worker;
    try{
      if(!window.Tesseract) await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='./tesseract.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      const base=new URL('./',location.href).href;
      worker=await Tesseract.createWorker('tur',1,{workerBlobURL:false,workerPath:base+'worker.min.js',
        corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,errorHandler:console.warn});
      await worker.setParameters({tessedit_pageseg_mode:'6'});
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const {data}=await worker.recognize(canvas);
      const {rows,total}=parse(data.text);
      if(!rows.length) throw Error();
      el('lines').replaceChildren();
      rows.forEach(add);
      el('expected').required=true;
      el('expected').value=total;
      el('notice').textContent='Taslak · Fişle karşılaştırın, miktar ve birimleri tamamlayın.';
    }catch{throw Error('Fiş okunamadı. Elle girebilir veya daha net fotoğraf deneyebilirsiniz.');}
    finally{await worker?.terminate();}
  }
  let busy=false;
  async function run(action){
    if(busy)return;
    if(!ready)return alert('Stok bağlantısını bekleyin.');
    busy=true;
    el('notice').textContent='';
    el('supply').inert=true;
    try{await action();}
    catch(e){alert(e.message||'İşlem tamamlanamadı');}
    finally{busy=false;el('supply').inert=false;}
  }
  function open(){
    if(el('buy'))return;
    const box=el('supply');
    box.innerHTML=`<style>
    #supply{font:15px system-ui;color:#193e31;background:#fcf8ef;padding:12px;border-radius:16px}
    #supply :is(button,input,select){font:inherit;min-width:0;max-width:100%;padding:9px;border-radius:9px;background:white;color:inherit;border:1px solid #ddd6c8}
    #supply :is(input,select){width:100%;font-size:16px}
    #supply button.primary{background:#174333;color:white;width:100%}
    #supply fieldset{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:5px;padding:9px 0;border:0;min-width:0}
    #supply fieldset input:first-child{grid-column:1/3}
    #supply fieldset small{grid-column:1/-1}
    #supply :is(label,p,details,h4,small,output){display:block;margin:9px 0;overflow-wrap:anywhere}
    #supply details{border-top:1px solid #ddd;padding:8px}
    #supply strong{float:right}
    </style><button class="primary" id="toggleBuy">＋ Stok girişi · Tekli / Toplu</button>
    <form id="buy" hidden>
    <div style="display:flex;gap:6px;margin:10px 0">
      <button type="button" style="flex:1" id="takeReceipt">Fotoğraf çek</button>
      <button type="button" style="flex:1" id="pickReceipt">Galeriden seç</button>
    </div>
    <input type="file" hidden id="camera" accept="image/*" capture="environment">
    <input type="file" hidden id="photo" accept="image/*">
    <small id="notice" role="status"></small>

    <label>Fiş no veya benzersiz referans<input id="receiptNo" maxlength="30" required></label>
    <label>Alış tarihi<input type="date" id="buyDate" required></label>
    <datalist id="known"></datalist><div id="lines"></div>
    <button id="more" type="button">＋ Malzeme ekle</button>
    <output id="sum"></output>
    <label>Fiş toplamı ₺ · taramada zorunlu<input inputmode="decimal" id="expected"></label>
    <label>Ödeme<select id="method"><option>Nakit</option><option>Kart</option></select></label>
    <small>Stok alımları ayrı izlenir. Giderlere tekrar girmeyin.</small>
    <button class="primary">Kontrol et ve kaydet</button></form>
    <div id="balances"></div>`;
    el('toggleBuy').onclick=()=>{el('buy').hidden=!el('buy').hidden;};
    el('buy').onsubmit=e=>{e.preventDefault();run(()=>save(e));};
    el('lines').oninput=preview;
    el('more').onclick=()=>add();
    for(const [button,input] of [['takeReceipt','camera'],['pickReceipt','photo']]){
      el(button).onclick=()=>el(input).click();
      el(input).onchange=e=>{
        const file=e.target.files[0];
        e.target.value='';
        if(file)run(()=>scan(file));
      };
    }
    el('balances').onclick=e=>{
      const {move,kind}=e.target.dataset;
      if(move!==undefined)return run(()=>adjust(Number(move),kind));
    };
    reset();summary();
  }
  function move(i,kind){return run(()=>adjust(i,kind));}
  return {open,listen,parse,move};
})();
