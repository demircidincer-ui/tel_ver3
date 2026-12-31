const recipes=(()=>{
  const el=id=>document.getElementById(id);
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const lower=s=>s.toLocaleLowerCase('tr');
  let defaults,dbRef,saved,current,revision;
  const dialog=document.createElement('dialog');
  dialog.id='recipes';
  dialog.innerHTML=`<style>
    #recipes{margin:auto;width:min(100%,560px);max-width:100%;height:95dvh;max-height:95dvh;background:#fcf6ec;color:#143f30;padding:16px;border:0;border-radius:20px;font:15px system-ui}
    #recipes::backdrop{background:#12261ec9}
    #recipes :is(input,select,button,textarea){min-width:0;max-width:100%;padding:10px 6px;border:1px solid #ddcdb9;border-radius:10px;color:inherit;background:white;font:16px system-ui}
    #recipes button{cursor:pointer;min-height:44px}
    #recipes h2{margin:10px 0}
    #recipes p{margin:10px 0;line-height:1.4}
    #recipes .rc-line{display:grid;grid-template-columns:minmax(0,1fr) 66px 72px 36px;gap:4px;margin:8px 0}
    #recipes .rc-entry{display:block;width:100%;text-align:left;margin:7px 0;padding:12px}
    #recipes small[hidden]{display:none}\n    #recipes small{display:block;color:#705630;margin:4px 0;line-height:1.4}
    #recipes .rc-primary{background:#16432e;color:white;width:100%;margin-top:12px}
    #recipes [role=status]{color:#922c10}
    #recipes textarea,#rc-search{width:100%}
    #rc-filters select{margin-top:6px;width:49%}
  </style>
  <section id="rc-index"><button style="float:right" id="rc-close">Kapat</button><h2>Reçeteler</h2>
  <p>Bir porsiyon için tahmini miktarlar. Kontrol edilen reçeteler yeni ödemelerde stoktan düşer. Her malzemeyi kendi stok kartına bağlayabilirsiniz.</p>
  <div id="rc-filters"><input type="search" id="rc-search" placeholder="Ürün veya malzeme ara">
  <select id="rc-cat" aria-label="Kategori"></select>
  <select id="rc-state" aria-label="Durum"><option value="">Tümü</option><option>Bekleyen</option><option>Kontrol edildi</option><option>Notlu</option></select></div>
  <p id="rc-count"></p><div id="rc-list"></div></section>
  <form id="rc-form" hidden><button type="button" id="rc-back">← Liste</button>
  <h2 id="rc-title"></h2><p id="rc-note"></p>
  <div id="rc-lines"></div><button type="button" id="rc-add">＋ Malzeme</button>
  <p>Hazırlama notu</p><textarea id="rc-memo" rows="2" maxlength="500"></textarea>
  <p><label><input type="checkbox" id="rc-ok"> Kontrol ettim · Otomatik düş</label></p>
  <small>İşaretli tarif yeni satışlarda uygulanır. Su ve top satırları hariçtir. Dondurmanın kendi takibi devam eder.</small>
  <button class="rc-primary">Kaydet</button></form><p role="status" id="rc-status"></p>`;
  document.body.append(dialog);
  // Hazırlama suyu tarifte kalır. Stok hesapları yalnız stockRows kullanmalı.
  const {preparationWater,stockRows}=consumption;
  const waterLabel='Hazırlama suyu · Stok dışı';
  function draft(r){return saved[r.id]?.name===r.name?saved[r.id]:r;}
  function list(){
    const q=lower(el('rc-search').value.trim()),cat=el('rc-cat').value,state=el('rc-state').value;
    const rows=defaults.filter(r=>{
      const v=draft(r);
      return (!cat||cat===r.cat)&&(!state||(state==='Notlu'?r.note||v.memo:
        state==='Bekleyen'?!v.checked:v.checked))&&lower([r.name,...v.rows.map(x=>x[0])].join(' ')).includes(q);
    });
    el('rc-count').textContent=rows.length+' ürün · '+defaults.filter(r=>draft(r).checked).length+' / '+defaults.length+' kontrol edildi';
    el('rc-list').innerHTML=rows.map(r=>{
      const v=draft(r);
      return `<button class="rc-entry" data-id="${r.id}"><b>${escape(r.name)}</b>
        <small>${escape(r.cat)} · ${v.checked?'✓ Kontrol edildi':r.cat==='Dondurma'?'Mevcut takip':r.note?'Kontrol gerekli':'Tahmini'}</small>
        ${v.rows.map(([name,n,u])=>escape(name)+' '+Number(n).toLocaleString('tr')+' '+escape(u)+(preparationWater(name)?' (stok dışı)':'')).join(' · ')}</button>`;
    }).join('')||'Eşleşen ürün yok.';
  }
  function line([name='',qty='',unit='g',materialId]){
    const row=document.createElement('div');
    row.className='rc-line';
    row.innerHTML=`<input list="known" aria-label="Malzeme" maxlength="80" placeholder="Malzeme" required>
    <input aria-label="Miktar" inputmode="decimal" required>
    <select aria-label="Birim">${['g','kg','ml','L','adet','top'].map(u=>`<option>${u}</option>`).join('')}</select>
    <button type="button" aria-label="Satırı sil">×</button>`;
    row.children[0].value=name;row.children[1].value=String(qty).replace('.',',');row.children[2].value=unit;
    row.lastElementChild.onclick=()=>{row.remove();el('rc-ok').checked=false;};
    const hint=document.createElement('small');
    hint.style.gridColumn='1 / -1';
    hint.textContent=waterLabel;
    const link=document.createElement('select');
    link.style.gridColumn='1 / -1';
    link.className='rc-card';
    link.setAttribute('aria-label','Stok kartı');
    link.add(new Option('Stok kartı seç · Adla eşleştir',''));
    const cards=purchases.cards;
    for(const c of [...cards.values()].sort((a,b)=>a.name.localeCompare(b.name,'tr'))){
      if(!preparationWater(c.name)&&c.units.some(u=>['g','kg','ml','L','adet'].includes(u)))
        link.add(new Option('Stok · '+c.name,c.materialId));
    }
    if(materialId&&!cards.has(materialId))link.add(new Option('Kayıtlı bağlantı · '+name,materialId));
    row.append(link);
    const mark=()=>{
      const water=preparationWater(row.children[0].value);
      hint.hidden=!water;
      link.hidden=water||row.children[2].value==='top';
    };
    const initial=materialId||consumption.idFor(name);
    if([...link.options].some(o=>o.value===initial))link.value=initial;
    link.onchange=()=>{
      const c=cards.get(link.value);
      if(c){
        if(!row.children[0].value.trim())row.children[0].value=c.name;
        if(!c.units.some(u=>consumption.compatible(u,row.children[2].value)))
          row.children[2].value=c.units.find(u=>['g','kg','ml','L','adet'].includes(u));
      }
      mark();
    };
    row.children[2].onchange=mark;
    row.children[0].oninput=()=>{
      const id=consumption.idFor(row.children[0].value);
      link.value=cards.has(id)?id:'';
      mark();
    };
    mark();
    row.append(hint);
    el('rc-lines').append(row);
  }
  function edit(r){
    current=r;
    const v=draft(r);
    revision=saved[r.id]?.revision||'';
    el('rc-title').textContent=r.name;
    el('rc-note').textContent=r.note||'Bir porsiyon · Tahmini miktarları doğrulayın.';
    el('rc-lines').replaceChildren();
    v.rows.forEach(line);
    el('rc-memo').value=v.memo||'';
    el('rc-ok').checked=!!v.checked;
    el('rc-index').hidden=true;el('rc-form').hidden=false;
    dialog.scrollTop=0;
  }
  function back(){
    el('rc-form').hidden=true;el('rc-index').hidden=false;
    el('rc-status').textContent='';list();dialog.scrollTop=0;
  }
  el('rc-list').onclick=e=>{
    const id=e.target.closest('button')?.dataset.id;
    if(id)edit(defaults.find(r=>String(r.id)===id));
  };
  el('rc-close').onclick=()=>dialog.close();
  el('rc-back').onclick=back;
  el('rc-add').onclick=()=>{line([]);el('rc-ok').checked=false;};
  el('rc-lines').oninput=()=>el('rc-ok').checked=false;
  el('rc-filters').oninput=()=>{if(saved)list();};
  el('rc-form').onsubmit=async e=>{
    e.preventDefault();
    const rows=Array.from(el('rc-lines').children,row=>{
      const [name,qty,unit]=row.children;
      const values=[name.value.trim(),Number(qty.value.trim().replace(',','.')),unit.value];
      const link=row.querySelector('.rc-card');
      if(!link.hidden&&link.value)values.push(link.value);
      return values;
    });
    if(!rows.length||rows.some(([name,n])=>!name||!(n>0&&n<=100000)||!Number.isSafeInteger(Math.round(n*1000))||n!==Math.round(n*1000)/1000)){
      el('rc-status').textContent='Malzeme adı ve pozitif miktar girin. En fazla üç ondalık basamak kullanın.';return;
    }
    if(rows.some(([, ,u,k])=>k&&purchases.cards.has(k)&&!purchases.cards.get(k).units.some(x=>consumption.compatible(x,u)))){
      el('rc-status').textContent='Seçilen stok kartının birimini kontrol edin.';return;
    }
    const id=current.id;
    const data={name:current.name,rows,memo:el('rc-memo').value,checked:el('rc-ok').checked,revision:crypto.randomUUID()};
    el('rc-form').inert=true;
    el('rc-status').textContent='Kaydediliyor…';
    try{
      const result=await FB_TRANSACTION(FB_REF(FB_DB,dbRef+'/'+id),old=>{
        if(old&&(old.revision!==revision||old.name!==current.name))return;
        return data;
      },{applyLocally:false});
      if(!result.committed){el('rc-status').textContent='Reçete başka cihazda değişti. Listeyi kapatıp yeniden açın.';return;}
      saved[id]=data;back();
    }catch{el('rc-status').textContent='Kayıt başarısız. Bağlantıyı kontrol edin.';}
    finally{el('rc-form').inert=false;}
  };
  dialog.oncancel=e=>{if(el('rc-form').inert)e.preventDefault();};
  async function open(){
    dialog.showModal();
    el('rc-list').replaceChildren();el('rc-count').textContent='';saved=null;
    el('rc-form').hidden=true;el('rc-index').hidden=false;
    el('rc-status').textContent='Yükleniyor…';
    try{
      if(!['demo-asina-test','asina-pos-test'].includes(FB_DB.app.options.projectId))throw Error();
      dbRef='recipeDrafts/v1';
      defaults??=await (await fetch('./recipe-drafts.json')).json();
      saved=(await FB_GET(FB_REF(FB_DB,dbRef))).val()||{};
      el('rc-cat').replaceChildren(new Option('Tüm kategoriler',''),...[...new Set(defaults.map(r=>r.cat))].sort((a,b)=>a.localeCompare(b,'tr')).map(c=>new Option(c,c)));
      el('rc-search').value=el('rc-state').value='';
      back();
    }catch{el('rc-status').textContent='Test reçeteleri yüklenemedi.';}
  }
  return {open,stockRows};
})();
