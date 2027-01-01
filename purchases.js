// Stok ve ödeme raporları aynı belgeden türetilir. Eski giderler değiştirilmez.
const purchases = (() => {
  let ledger = {}, expenses = [], ready = false;
  const el = id => document.getElementById(id);
  const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const money = cents => (cents/100).toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
  const normalize = s => s.trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
  const key = consumption.stockKey;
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
    onValue(ref(db,'stockMaterials'),snap=>{
      definitions=snap.val()||{};catalogReady=true;summary();
    },()=>{catalogReady=false;});
    onValue(ref(db,'expenses'),snap=>{expenses=Object.values(snap.val()||{});sync();},console.error);
    onValue(ref(db,'stockReceipts'),snap=>{ledger=snap.val()||{};ready=true;sync();},
      ()=>{ready=false;summary();});
  }
  const scale=consumption.scale;
  function inventory(source){
    return consumption.calculate(source,window._allOrdersForStats);
  }
  let visible=[];
  async function adjust(i,kind){
    if(!window._allOrdersForStats)throw Error('Satışlar yükleniyor.');
    const v=visible[i];
    const raw=prompt(`${v.name} · ${v.qty/scale} ${v.unit}\n${kind==='Sayım'?'Sayılan toplam':'Çıkış miktarı'} (${v.unit})`);
    if(raw===null)return;
    const q=number(raw,3)*1000;
    const change=kind==='Sayım'?q-v.qty:-q;
    if(!change||v.qty+change<0||(['adet','koli','paket'].includes(v.unit)&&q%scale))
      throw Error('Miktar değişmedi, kesirli adet veya yetersiz stok.');
    const cents=Math.round(v.cost*change);
    if(!confirm(`${kind} · ${v.name}\n${v.qty/scale} → ${(v.qty+change)/scale} ${v.unit} · ${money(cents)}`))return;
    const id=crypto.randomUUID();
    const movement={kind,ts:Date.now(),date:todayStr(),by:staff.current().name,cents,
      rows:[{materialId:v.materialId,name:v.name,unit:v.unit,qty:change/scale,cents}]};
    if(kind==='Sayım')movement.counted=q/scale;
    const result=await FB_TRANSACTION(FB_REF(FB_DB,'stockReceipts'),current=>{
      const now=inventory(current).items.get(key(v));
      if(!now||current[id]||now.qty!==v.qty||now.value!==v.value)return;
      return {...current,[id]:movement};
    },{applyLocally:false});
    if(!result.committed) throw Error('Stok değişti. Tekrar kontrol edin.');
  }
  function summary(){
    if(!el('balances')) return;
    const {items,docs,missing}=inventory(ledger);
    visible=Array.from(items.values());
    rebuildCards();
    window.dispatchEvent(new Event("stock-balances-ready"));
    stockView.update(visible,docs,ready&&!!window._allOrdersForStats,missing);
    const history=Object.entries(docs).sort((a,b)=>b[1].ts-a[1].ts).map(([id,d])=>{
      if(d.kind)return `<p>${esc(d.date+' · '+d.by+' · '+d.kind+' · '+d.rows[0].name)} · ${d.rows[0].qty} ${esc(d.rows[0].unit)} · ${money(d.cents)}</p>`;
      return `<details><summary>${esc(d.no)} · ${money(d.cents)} · ${esc(d.paid?.method||'—')}</summary>
        ${esc(d.date+' · '+d.no+' · '+d.by)}
        ${d.rows.map(r=>`<p>${esc(r.name)}${r.sourceName?' ('+esc(r.sourceName)+')':''} · ${r.qty} ${esc(r.unit)} × ${money(r.cents/r.qty)} = ${money(r.cents)}</p>`).join('')}
        </details>`;
    });
    el('balances').innerHTML=ready?`<b>Malzeme stoku · ${money(visible.reduce((a,v)=>a+v.value,0))}</b><small>Kontrol edilen reçeteler otomatik düşer. Aynı tüketimi tekrar girmeyin. Dondurma takibi Malzemeler sekmesinde.</small>
      ${visible.map((r,i)=>`<p>${esc(r.name)} <strong>${r.qty/scale} ${esc(r.unit)}</strong></p>
      <small>${money(r.value)} · ${money(r.cost*scale)} / ${esc(r.unit)}</small>
      ${['Tüketim','Fire','Sayım'].map(k=>`<button data-move="${i}" data-kind="${k}">${k}</button>`).join(' ')}`).join('')||'Henüz alış yok'}
      <h4>Hareket geçmişi</h4>${history.join('')}`:'Stok bağlantısı bekleniyor';
    updateNames();
  }
  function updateNames(){
    if(!el('known'))return;
    const names=new Set([...(window.comparisonMode?[]:window.stockCatalogNames||[]),...Array.from(cards.values(),c=>c.name)]);
    el('known').replaceChildren(...Array.from(names,name=>new Option(name,name)));
  }
  window.addEventListener('stock-catalog-ready',summary);
  const cards=new Map(),aliases=new Map();
  const defaults=[
    ['Hammadde','Süt','L'],['Hammadde','Kahve','kg'],['Hammadde','Şurup','L'],
    ['Meyve','Elma','kg'],['Meyve','Muz','kg'],['Alkol','Viski','L'],['Alkol','Şarap','L'],
    ['Sarf Malzeme','Külah','adet'],['Sarf Malzeme','Karton bardak','adet']
  ];
  let definitions={},catalogReady=false;
  const categories=()=>[...new Set([...cards.values()].map(c=>c.category))].sort((a,b)=>a.localeCompare(b,'tr'));
  function mergeCatalog(){
    function include(name,category,unit,defined=false){
      const materialId=consumption.idFor(name);
      const c=cards.get(materialId)||{materialId,name,units:[],suggested:unit};
      if(category)c.category=category;
      if(unit)c.suggested=unit;
      if(defined&&!c.units.length)c.units.push(unit);
      cards.set(materialId,c);
    }
    if(!window.comparisonMode)for(const [category,name,unit] of defaults)include(name,category,unit);
    for(const {name,category,unit} of window.stockCatalogEntries||[])include(name,category,window.comparisonMode?unit:undefined);
    for(const {name,category,unit} of Object.values(definitions))include(name,category,unit,true);
    for(const card of cards.values()){
      card.category ||= 'Diğer';
      if(!card.units.length&&card.suggested)card.units.push(card.suggested);
    }
  }
  function editMaterial(id,afterSave){
    if(!catalogReady)return alert('Malzeme listesi yüklenemedi. Bağlantıyı kontrol edin.');
    const card=cards.get(id);
    const modal=document.createElement('dialog');
    modal.className='material-editor';
    modal.innerHTML=`<form><h2>${card?'Malzemeyi düzenle':'Yeni malzeme'}</h2>
      <label>Kategori<select aria-label="Kategori"></select></label>
      <input hidden maxlength="45" placeholder="Yeni kategori adı" aria-label="Yeni kategori adı">
      <label>Malzeme adı<input required maxlength="70" placeholder="Örn. Salep"></label>
      <label>Birim<select aria-label="Birim"></select></label>
      <p>Bu işlem stok miktarını ve giderleri değiştirmez.</p>
      <div role="alert"></div><footer><button type="button">Vazgeç</button><button>Kaydet</button></footer></form>`;
    document.body.append(modal);
    const form=modal.querySelector('form');
    const [category,custom,name,unit,cancel,save]=form.elements;
    const error=form.querySelector('[role=alert]');
    const groups=categories();
    category.add(new Option('Kategori seç',''));
    groups.forEach(g=>category.add(new Option(g,g)));
    category.add(new Option('＋ Yeni kategori',''));
    category.value=card?.category||'';
    category.onchange=()=>{
      custom.hidden=category.selectedIndex!==category.length-1;
      if(!custom.hidden)custom.focus();
    };
    name.value=card?.name||'';name.readOnly=!!card;
    units.forEach(u=>unit.add(new Option(u,u)));
    unit.value=card?.units[0]||card?.suggested||'adet';
    unit.disabled=visible.some(r=>r.materialId===id);
    cancel.onclick=()=>modal.close();
    modal.onclose=()=>modal.remove();
    modal.oncancel=e=>{if(save.disabled)e.preventDefault();};
    form.onsubmit=async e=>{
      e.preventDefault();
      const label=name.value.trim(),group=(custom.hidden?category.value:custom.value.trim());
      if(!label||!group){error.textContent='Kategori ve malzeme adı gerekli.';return;}
      const key=consumption.idFor(label);
      if(!card&&cards.has(key)){error.textContent='Bu malzeme zaten listede. Düzenle ile kategorisini değiştirebilirsiniz.';return;}
      const data={name:label,category:groups.find(g=>normalize(g)===normalize(group))||group,unit:unit.value};
      const before=definitions[key];
      save.disabled=cancel.disabled=true;
      try{
        const result=await FB_TRANSACTION(FB_REF(FB_DB,'stockMaterials/'+key),old=>{
          if(!old||before&&['name','category','unit'].every(k=>old[k]===before[k]))return data;
        },{applyLocally:false});
        if(!result.committed)throw Error();
        modal.close();afterSave?.(key);
      }catch{error.textContent='Kaydedilemedi. Bağlantıyı ve güncel listeyi kontrol edin.';}
      finally{save.disabled=cancel.disabled=false;}
    };
    modal.showModal();
  }
  function rebuildCards(){
    cards.clear();aliases.clear();
    for(const {name,unit,materialId} of visible){
      if(!cards.has(materialId))cards.set(materialId,{name,materialId,units:[]});
      cards.get(materialId).units.push(unit);
    }
    mergeCatalog();
    // Eşleştirme yalnız başarıyla kaydedilen fişten gelir.
    for(const d of Object.values(ledger).sort((a,b)=>a.ts-b.ts)){
      if(!d.kind)for(const r of d.rows){
        if(r.sourceName)aliases.set(normalize(r.sourceName),{id:consumption.cardId(r),unit:r.unit});
      }
    }
    for(const line of el('lines').children)line.refreshCards?.();
  }
  function attachCard(line){
    const [source,,,unit]=line.children;
    const target=document.createElement('select'),custom=document.createElement('input');
    target.className='target';target.setAttribute('aria-label','Stok kartı');
    custom.className='custom';custom.placeholder='Ortak kart adı · ör. Süt';
    custom.maxLength=70;custom.hidden=true;
    line.lastElementChild.before(target,custom);
    const category=document.createElement('select'),manual=document.createElement('button'),create=document.createElement('button');
    category.className='purchase-category';category.setAttribute('aria-label','Malzeme kategorisi');
    manual.type=create.type='button';
    manual.className='manual-name';create.className='create-material';
    create.textContent='＋ Yeni malzeme';
    const actions=document.createElement('div');
    actions.className='line-actions';actions.append(manual,create);
    line.lastElementChild.before(category,actions);
    const sorted=()=>[...cards.values()].sort((a,b)=>a.name.localeCompare(b.name,'tr'));
    function options(previous){
      target.replaceChildren(new Option(source.hidden?'Malzeme seç':'Fişteki adı kullan',''),
        ...sorted().filter(c=>!category.value||category.value===c.category).map(c=>new Option(c.name,c.materialId)));
      if(!source.hidden)target.add(new Option('＋ Ortak kart oluştur','new'));
      target.value=previous;
      if(target.selectedIndex<0)target.selectedIndex=0;
    }
    line.refreshCards=()=>{
      const group=category.value,previous=target.value;
      category.replaceChildren(new Option('Tüm kategoriler',''),...categories().map(g=>new Option(g,g)));
      category.value=group&&cards.has(previous)?cards.get(previous).category:group;
      if(category.selectedIndex<0)category.selectedIndex=0;
      options(previous);
    };
    function choose(id){
      const card=cards.get(id);
      if(source.hidden)source.value=card?.name||'';
      if(card)unit.value=card.units[0]||card.suggested||'adet';
      custom.hidden=id!=='new';
      preview();
    }
    function mode(typed){
      source.hidden=!typed;source.required=typed;target.required=!typed;
      manual.textContent=typed?'Listeden seç':'Elle yaz / marka';
      line.refreshCards();
      choose(target.value);
    }
    manual.onclick=()=>mode(source.hidden);
    category.onchange=()=>{options('');choose('');};
    target.onchange=()=>choose(target.value);
    create.onclick=()=>editMaterial(null,id=>{
      category.value=cards.get(id)?.category||'';
      options(id);choose(id);
    });
    function suggest(){
      const alias=aliases.get(normalize(source.value));
      const id=alias?.id||consumption.idFor(source.value);
      category.value='';
      options(id);choose(target.value);
      if(alias)unit.value=alias.unit;
    }
    source.addEventListener('input',suggest);
    mode(!!source.value);
    if(source.value)suggest();
  }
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
    attachCard(line);
    preview();
  }
  function read(line){
    const [name,,quantity,unit,price]=line.children;
    const qty=number(quantity.value,3)/1000,cents=number(price.value);
    if(!normalize(name.value)||!qty||!cents||(['adet','paket','koli'].includes(unit.value)&&!Number.isInteger(qty)))
      throw Error('Ürün adı, miktar, birim ve fiyatı kontrol edin.');
    const sourceName=name.value.trim();
    const choice=line.querySelector('.target').value;
    const card=cards.get(choice);
    const label=card?.name||(choice==='new'?line.querySelector('.custom').value.trim():sourceName);
    if(!label)throw Error('Yeni stok kartının adını girin.');
    const materialId=card?.materialId||consumption.idFor(label);
    const known=cards.get(materialId);
    if(known?.units.length&&(definitions[materialId]||visible.some(r=>r.materialId===materialId))&&!known.units.some(u=>consumption.compatible(u,unit.value)))
      throw Error(label+' için uyumlu birim seçin ('+known.units.join(', ')+').');
    return {materialId,name:known?.name||label,sourceName,qty,unit:unit.value,cents};
  }
  function preview(){
    let sum=0;
    for(const line of el('lines').children){
      const hint=line.lastElementChild;
      try{
        const r=read(line);
        sum+=r.cents;
        hint.textContent='→ '+r.name+' · '+money(r.cents/r.qty)+' / '+r.unit;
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
    for(const row of rows){
      if(rows.some(x=>normalize(x.sourceName)===normalize(row.sourceName)&&x.materialId!==row.materialId))
        throw Error('Aynı fiş adı iki karta bağlanamaz.');
    }
    const cents=rows.reduce((s,r)=>s+r.cents,0);
    if((el('expected').required||el('expected').value)&&number(el('expected').value)!==cents)
      throw Error('Fiş toplamı satırlarla uyuşmuyor.');
    const no=el('receiptNo').value.trim(), date=el('buyDate').value;
    if(!no||!date||date>todayStr()) throw Error('Tarih ve fiş numarası gerekli.');
    const method=el('method').value;
    const doc={no,date,rows,cents,ts:Date.now(),by:staff.current().name};
    doc.paid=stamp(method);
    if(!confirm(`${rows.filter(x=>x.name!==x.sourceName).map(x=>x.sourceName+' → '+x.name+'\n').join('')}${no} · ${rows.length} kalem · ${money(cents)}\n${method+' · Stok alımı olarak kaydedilecek'}\nOnaylıyor musunuz?`)) return;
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
    #supply{font:15px system-ui;color:#173d40;background:#f3f2ee;padding:12px;border-radius:16px}
    #supply :is(button,input,select){font:inherit;min-width:0;max-width:100%;padding:9px;border-radius:9px;background:white;color:inherit;border:1px solid #d5deda}
    #supply :is(input,select){width:100%;font-size:16px}
    #supply button.primary{background:#173d40;color:white;width:100%}
    #supply fieldset{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:5px;padding:9px 0;border:0;min-width:0}
    #supply fieldset .purchase-category{grid-column:1/3;grid-row:1}
    #supply fieldset button[aria-label]{grid-row:1;grid-column:3}
    #supply fieldset .target{grid-row:2}
    #supply .line-actions{grid-column:1/-1;display:flex;gap:5px}
    #supply .line-actions button{flex:1;font-size:13px;padding:5px;min-height:42px}
    #supply fieldset input:first-child{grid-column:1/-1}
    #supply fieldset .target,#supply fieldset .custom,#supply fieldset small{grid-column:1/-1}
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
    <button id="more" type="button">＋ Alış satırı ekle</button>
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
  return {open,listen,parse,move,summary,cards,editMaterial,categories,balances:()=>ready&&window._allOrdersForStats?new Map(visible.map(v=>[key(v),v])):null};
})();
