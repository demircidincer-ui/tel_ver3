const recipes=(()=>{
  const el=id=>document.getElementById(id);
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const lower=s=>s.toLocaleLowerCase('tr');
  let templates,defaults,dbRef,saved,current,revision;
  const dialog=document.createElement('dialog');
  dialog.id='recipes';
  dialog.innerHTML=`<style>
    #recipes{margin:auto;width:min(100%,560px);max-width:100%;height:95dvh;max-height:95dvh;background:#f3f2ee;color:#173d40;padding:16px;border:0;border-radius:20px;font:15px system-ui}
    #recipes::backdrop{background:#12261ec9}
    #recipes :is(input,select,button,textarea){min-width:0;max-width:100%;padding:10px 6px;border:1px solid #d5deda;border-radius:10px;color:inherit;background:white;font:16px system-ui}
    #recipes button{cursor:pointer;min-height:44px}
    #recipes h2{margin:10px 0}
    #recipes p{margin:10px 0;line-height:1.4}
    #recipes .rc-line{display:grid;grid-template-columns:minmax(0,1fr) 66px 72px 36px;gap:4px;margin:8px 0}
    #recipes .rc-entry{display:block;width:100%;text-align:left;margin:7px 0;padding:12px}
    #recipes small[hidden]{display:none}\n    #recipes small{display:block;color:#536769;margin:4px 0;line-height:1.4}
    #recipes .rc-primary{background:#173d40;color:white;width:100%;margin-top:12px}
    #recipes [role=status]{color:#922c10}
    #recipes textarea,#rc-search{width:100%}
    #rc-filters select{margin-top:6px;width:49%}
  #rc-summary{display:grid;grid-template-columns:1fr 1fr;gap:6px}
    #recipes #rc-summary button{font-size:14px;text-align:left;padding:8px}
    #rc-summary b{font-size:19px}
    #rc-summary [aria-pressed=true]{box-shadow:inset 0 0 0 2px currentColor}
    .rc-money{display:block;padding-top:7px;margin-top:8px;border-top:1px solid #d5deda;font-size:14px;line-height:1.6}
  </style>
  <section id="rc-index"><button style="float:right" id="rc-close">Kapat</button><h2>Reçete kontrolü</h2><div id="rc-summary"></div>
  <p>Ürün sayıları birden fazla gruba girebilir. Hazır ürünler onaylı ve bir porsiyon için yeterlidir.</p>
  <div id="rc-filters"><input type="search" id="rc-search" placeholder="Ürün veya malzeme ara">
  <select id="rc-cat" aria-label="Kategori"></select>
  <select id="rc-state" aria-label="Durum"><option value="">Tümü</option><option>Bekleyen</option><option>Kontrol edildi</option><option>Notlu</option><option>Hazır</option><option>Eşleşmeyen</option><option>Yetersiz stok</option><option>Zarar</option></select></div>
  <small>Porsiyon başına tahmini brüt kâr, menü fiyatından ortalama malzeme maliyeti düşülerek hesaplanır. İndirim ve işletme giderleri hariçtir. Hazırlama suyu hesaba katılmaz. Eksik tutarlar — ile gösterilir.</small><p id="rc-count"></p><div id="rc-list"></div></section>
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
  const fmt=n=>n===null?'—':n.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₺';
  const groups=[
    ['Hazır',v=>v.stats.ready,'#176342'],
    ['Bekleyen',v=>!v.checked,'#805c05'],
    ['Eşleşmeyen',v=>v.stats.unmatched.length,'#ab3030'],
    ['Yetersiz stok',v=>v.stats.low.length,'#b0490b']
  ];
  el('rc-summary').onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    const state=el('rc-state');
    state.value=state.value===button.value?'':button.value;
    list();
  };
  function details(s){
    const warnings=[['Kart veya birim eksik',s.unmatched],['Stok yetersiz',s.low],['Maliyet eksik',s.unknown]]
      .filter(([,a])=>a.length).map(([label,a])=>label+' · '+escape(a.join(', ')));
    const margin=s.margin===null?'—':'%'+s.margin.toLocaleString('tr',{maximumFractionDigits:1});
    return warnings.map(w=>'<small style="color:#a63518">'+w+'</small>').join('')+
      '<span class="rc-money">Satış '+fmt(s.sale)+' · Maliyet '+fmt(s.cost)+
      '<br><b style="color:'+(s.profit<0?'#ab3030':'#176342')+'">Brüt kâr '+fmt(s.profit)+' · Marj '+margin+'</b></span>';
  }
  function list(){
    const q=lower(el('rc-search').value.trim()),cat=el('rc-cat').value,state=el('rc-state').value;
    const balances=purchases.balances();
    const products=defaults.filter(r=>(!cat||cat===r.cat)&&lower([r.name,...draft(r).rows.map(x=>x[0])].join(' ')).includes(q))
      .map(r=>{
        const v=draft(r),item=window._menu?.find(m=>m.id===r.id&&m.name===r.name);
        return {...v,id:r.id,name:r.name,cat:r.cat,note:r.note,stats:balances&&consumption.report(v,balances,item?.price)};
      });
    el('rc-summary').innerHTML=balances?groups.map(([label,test,color])=>
      '<button type="button" value="'+label+'" aria-pressed="'+(state===label)+'" style="color:'+color+'"><b>'+
      products.filter(test).length+'</b> '+label+'</button>').join(''):'Stok yükleniyor. Tekrar açın.';
    const group=groups.find(([label])=>state===label);
    const rows=products.filter(v=>group?balances&&group[1](v):state==='Notlu'?v.note||v.memo:
      state==='Kontrol edildi'?v.checked:state==='Zarar'?v.stats?.profit<0:true);
    el('rc-count').textContent=rows.length+' ürün · '+defaults.filter(r=>draft(r).checked).length+' / '+defaults.length+' kontrol edildi';
    el('rc-list').innerHTML=rows.map(v=>
      '<button class="rc-entry" data-id="'+v.id+'"><b>'+escape(v.name)+'</b>'+
      '<small>'+escape(v.cat)+' · '+(v.checked?'✓ Kontrol edildi':'Tahmini')+'</small>'+
      v.rows.map(([name,n,u])=>escape(name)+' '+Number(n).toLocaleString('tr')+' '+escape(u)+(preparationWater(name)?' (stok dışı)':'')).join(' · ')+
      (v.stats?details(v.stats):'')+'</button>').join('')||'Eşleşen ürün yok.';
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
    link.add(new Option('Diğer · Yeni ürün','new'));
    row.append(link);
    const mark=()=>{
      const water=preparationWater(row.children[0].value);
      hint.hidden=!water;
      link.hidden=water||row.children[2].value==='top';
    };
    const initial=materialId||consumption.idFor(name);
    if([...link.options].some(o=>o.value===initial))link.value=initial;
    link.onchange=()=>{
      if(link.value==='new'){
        link.value='';
        const u=row.children[2].value;
        expenseCatalog.openEntry(null,null,(name,id)=>{
          if(![...link.options].some(o=>o.value===id))link.add(new Option('Stok · '+name,id));
          row.children[0].value=name;link.value=id;link.onchange();
        },row.children[0].value,({ml:'litre',L:'litre',g:'kg',kg:'kg'})[u]||'adet');
        return;
      }
      const c=cards.get(link.value);
      if(c){
        if(!row.children[0].value.trim())row.children[0].value=c.name;
        if(!c.units.some(u=>consumption.compatible(u,row.children[2].value)))
          {row.children[2].value=c.units.find(u=>['g','kg','ml','L','adet'].includes(u));row.children[1].value='';}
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
    if(!v.rows.length)line([]);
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
    saved=null;el("rc-summary").replaceChildren();
    dialog.showModal();
    el('rc-list').replaceChildren();el('rc-count').textContent='';saved=null;
    el('rc-form').hidden=true;el('rc-index').hidden=false;
    el('rc-status').textContent='Yükleniyor…';
    try{
      if(!['demo-asina-test','asina-pos-test'].includes(FB_DB.app.options.projectId))throw Error();
      dbRef='recipeDrafts/v1';
      templates??=await (await fetch('./recipe-drafts.json')).json();
      defaults=window._menu?.length?window._menu.map(({id,name,cat})=>{
        const match=templates.find(r=>r.id===id&&r.name===name);
        return {...match,id,name,cat:cat||'Diğer',rows:match?.rows||[],note:match?.note||''};
      }):templates;
      saved=(await FB_GET(FB_REF(FB_DB,dbRef))).val()||{};
      el('rc-cat').replaceChildren(new Option('Tüm kategoriler',''),...[...new Set(defaults.map(r=>r.cat))].sort((a,b)=>a.localeCompare(b,'tr')).map(c=>new Option(c,c)));
      el('rc-search').value=el('rc-state').value='';
      back();
    }catch{el('rc-status').textContent='Test reçeteleri yüklenemedi.';}
  }
  window.addEventListener("stock-balances-ready",()=>{if(dialog.open&&saved&&!el("rc-index").hidden)list();});
  return {open,stockRows};
})();
