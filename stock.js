const stockView=(()=>{
  const el=id=>document.getElementById(id);
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const money=c=>(c/100).toLocaleString('tr-TR',{maximumFractionDigits:2})+' ₺';
  const norm=s=>s.trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
  const key=r=>r.ice?norm(r.name)+'|top':consumption.stockKey(r);
  const tabs=[[0,'Özet'],[1,'Malzemeler'],['recipes','Reçeteler'],[2,'Alışveriş'],[3,'Analiz']];
  const paths=['M3 10 12 2l9 8v11h-6v-8H9v8H3Z','M2 7l10-5 10 5v11l-10 5-10-5ZM2 7l10 5 10-5M12 12v11','M1 3h3l3 14h12l3-10H5M9 21h.2M18 21h.2','M4 21V11M12 21V3M20 21V7','M12 3v18M3 12h18','M3 12h18','M8 5H4v17h16V5h-4M8 2h8v5H8Z','M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15'];
  const icon=i=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[i]}"/></svg>`;
  let missing=[];
  let page=0,items=[],records=[],ready=false,all=[],period=7,filter='',group='Tümü';
  const favorites=new Set(JSON.parse(localStorage.getItem('asina-stock-stars')||'[]'));
  const shopping=new Map();
  function art(r){
    const n=norm(r.name);
    const type=r.ice?'ice':/külah/.test(n)?'cone':/süt/.test(n)?'milk':/kahve|espresso/.test(n)?'beans':/soda|su$/.test(n)?'soda':'';
    return type?`<span class="picture ${type}"></span>`:`<span class="picture">${icon(1)}</span>`;
  }
  function calculate(){
    const used=new Map(),peak=new Map();
    for(const d of records)for(const r of d.rows){
      if(!d.kind)peak.set(key(r),Math.max(peak.get(key(r))||0,r.qty));
      if(d.kind==='Tüketim'&&Date.now()-d.ts<7*86400000)
        used.set(key(r),(used.get(key(r))||0)-r.qty);
    }
    all=items.map((r,i)=>{
      const qty=r.qty/consumption.scale, daily=(used.get(key(r))||0)/7;
      const level=qty/Math.max(peak.get(key(r))||qty||1,daily*7);
      return {...r,i,qty,daily,level,days:daily?Math.ceil(qty/daily):null};
    });
    for(const ice of getIceItems()){
      const kg=getIceStockKg(ice.id);
      if(kg===null)continue;
      all.push({i:all.length,name:ice.name,qty:Math.max(0,Math.round(kg*getSpk())),unit:'top',ice:true,level:kg/5});
    }
    for(const r of all){
      r.low=r.level<=.25||!!(r.days&&r.days<=4);
      const legacy=norm(r.name)+'|'+r.unit;
      if(!r.ice&&favorites.delete(legacy)){
        favorites.add(key(r));
        localStorage.setItem('asina-stock-stars',JSON.stringify([...favorites]));
      }
      r.star=favorites.has(key(r));
    }
  }
  function row(r,edit=''){
    const status=!r.qty?'Tükendi':r.days?'≈ '+r.days+' gün':r.low?'Azaldı':'';
    return `<div class="material">
      <button data-item="${r.i}">${art(r)}<span><b>${esc(r.name)}</b>${r.qty} ${esc(r.unit)}
      <meter min="0" max="1" value="${r.level}" class="${r.low?'low':''}"></meter></span>
      ${status?`<em class="${!r.qty?'out':r.low?'warn':''}">${status}</em>`:''} ›</button>
      ${page===1?edit:''}${page===1?`<button aria-label="Favori" aria-pressed="${r.star}" data-star="${r.i}">${r.star?'★':'☆'}</button>`:''}</div>`;
  }
  function overview(){
    const low=all.filter(r=>r.low).sort((a,b)=>a.level-b.level);
    return `<h1>Stok özeti</h1>
      <div class="stock-total"><b>Toplam stok değeri</b><strong>${ready?money(items.reduce((s,r)=>s+r.value,0)):'…'}</strong><small>Alış maliyeti kayıtlı ürünler</small></div>
      <div class="stock-actions">${['Stok girişi','Stok çıkışı','Sayım'].map((s,i)=>`<button data-page="${4+i}">${icon(i+4)}${s}</button>`).join('')}</div>
      ${!ready?'<p>Stok ve satışlar yükleniyor…</p>':''}
      ${missing.length?`<details><summary>Stoktan düşülemeyen ${missing.length} satır</summary>
        <small>Adı, birimi veya satış anındaki miktarı kontrol edin.</small>
        ${missing.slice(-30).reverse().map(r=>`<p>${esc(r.date)} · ${esc(r.order)} · ${esc(r.name)} ${r.qty} ${esc(r.unit)}</p>`).join('')}</details>`:''}
      <h2>Öncelikli ürünler</h2>${low.map(r=>row(r)).join('')||`<button class="hint" data-page="1">${all.length?'Kritik ürün yok':'Malzemeleri görüntüle'} ›</button>`}
      <h2><span style="color:#df920c">★</span> Favoriler</h2>
      ${all.filter(r=>r.star).map(r=>row(r)).join('')||'<button class="hint" data-page="1">Malzemelerden yıldızla ekle ›</button>'}
      ${all.some(r=>r.days)?'<small>Tahminler son 7 günün kayıtlı tüketimine dayanır.</small>':''}`;
  }
  let category='';
  function list(){
    const groups=['Tümü','Malzeme','Dondurma'];
    return `<h1>Malzemeler</h1>
      <button id="new-material" class="hint">＋ Malzeme ekle</button>
      <input id="find-stock" placeholder="Malzeme ara" value="${esc(filter)}">
      <select id="material-group" aria-label="Kategori"><option value="">Tüm kategoriler</option>
        ${purchases.categories().map(g=>`<option ${category===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <div class="stock-actions">${groups.map(g=>`<button aria-pressed="${group===g}" data-group="${g}">${g}</button>`).join('')}</div>
      <button class="hint" data-page="7">Dondurma çeşitleri · kg girişi ve top ayarı ›</button>
      <div id="stock-results">${results()}</div><button class="hint" data-page="4">＋ Stok girişi</button>
      <small>Azalma sınırı son alışların en büyüğünün %25’i veya 4 günlük tüketimdir. Dondurmada 1,25 kg kullanılır.</small>`;
  }
  function results(){
    const matches=name=>norm(name).includes(norm(filter));
    const sections=[];
    if(group!=='Dondurma'){
      const balances=new Map();
      for(const r of all)if(!r.ice){
        if(!balances.has(r.materialId))balances.set(r.materialId,[]);
        balances.get(r.materialId).push(r);
      }
      for(const g of purchases.categories()){
        if(category&&category!==g)continue;
        const cards=[...purchases.cards.values()].filter(c=>c.category===g&&matches(c.name))
          .sort((a,b)=>a.name.localeCompare(b.name,'tr'));
        if(!cards.length)continue;
        sections.push('<h2>'+esc(g)+'</h2>');
        for(const c of cards){
          const rows=balances.get(c.materialId);
          const edit=`<button class="edit-material" data-edit-card="${esc(c.materialId)}">Düzenle</button>`;
          if(rows)sections.push(...rows.map(r=>row(r,edit)));
          else sections.push(`<div class="material"><span><b>${esc(c.name)}</b>Giriş yok ${c.units.length?'· '+esc(c.units[0]):''}</span>${edit}</div>`);
        }
      }
    }
    if(group!=='Malzeme'&&(!category||group==='Dondurma')){
      const ice=all.filter(r=>r.ice&&matches(r.name));
      if(ice.length)sections.push('<h2>Dondurma</h2>',...ice.map(r=>row(r)));
    }
    return sections.join('')||'<p>Kayıt bulunamadı.</p>';
  }
  function shop(){
    const rows=all.slice().sort((a,b)=>a.level-b.level);
    return `<h1>Alışveriş listesi</h1><p>Önerilen alımlar · miktarları düzenleyebilirsin</p>${rows.map(r=>{
      if(!shopping.has(key(r)))shopping.set(key(r),r.low?Math.max(1,Math.ceil(7*(r.daily||0)-r.qty)):0);
      return `<label class="material">${art(r)}<span><b>${esc(r.name)}</b>${r.qty} ${esc(r.unit)} kaldı</span><input type="number" step="any" min="0" data-shop="${r.i}" value="${shopping.get(key(r))}">${esc(r.unit)}</label>`;
    }).join('')||'<p>Önce malzeme ekleyin.</p>'}<button class="hint" id="share-stock">Listeyi paylaş</button>`;
  }
  function analysis(){
    const selected=records.filter(d=>Date.now()-d.ts<period*86400000);
    const amounts=['Alış','Tüketim','Fire','Sayım'].map(kind=>[kind,selected.filter(d=>(d.kind||'Alış')===kind).reduce((a,d)=>a+d.cents,0)]);
    const max=Math.max(1,...amounts.map(([,v])=>Math.abs(v)));
    return `<h1>Stok analizi</h1><div class="stock-actions">${[7,30,365].map(n=>`<button data-days="${n}" aria-pressed="${period===n}">${n} gün</button>`).join('')}</div>
      ${amounts.map(([k,v])=>`<p>${k} <b style="float:right">${money(k==='Sayım'?v:Math.abs(v))}</b><meter max="${max}" value="${Math.abs(v)}"></meter></p>`).join('')}
      <small>Tüketim onaylı tariflerdeki satışları ve manuel çıkışları içerir. Dondurma satışları hariçtir.</small>`;
  }
  function picker(){
    return `<h1>${page===5?'Stok çıkışı':'Sayım'}</h1>${items.map((r,i)=>`<div class="material">${art(r)}<span><b>${esc(r.name)}</b>${r.qty/consumption.scale} ${esc(r.unit)}</span>
      ${(page===5?['Tüketim','Fire']:['Sayım']).map(k=>`<button data-adjust="${i}" data-kind="${k}">${k}</button>`).join('')}</div>`).join('')||'<p>Önce malzeme girişi yapın.</p>'}`;
  }
  function refresh(){
    if(!el('stock-tabs')?.children.length)return;
    calculate();
    const body=el('stock-body');
    if(page===1&&document.activeElement===el('find-stock')){
      el('stock-results').innerHTML=results();return;
    }
    body.innerHTML=[overview,list,shop,analysis,()=>'<h1>Stok girişi</h1><button class="hint" data-page="7">Dondurma girişi ›</button>',picker,picker,()=>'',()=>'<h1>Malzeme detayı</h1>'][page]();
  }
  function show(n){
    page=n;
    if(n===1){category='';filter='';group='Tümü';}
    el('stock-person').textContent=staff.current()?.name||'';
    el('stock-scroll').scrollTop=0;
    el('stock-tabs').innerHTML=tabs.map(([i,t])=>i==='recipes'?
      `<button type="button" data-recipes aria-haspopup="dialog">${icon(7)}${t}</button>`:
      `<button data-page="${i}" aria-current="${i===(n<4?n:n===7||n===8?1:0)?'page':'false'}">${icon(i)}${t}</button>`).join('');
    el('ice-section').hidden=el('stock-popup-body').hidden=n!==7;
    el('supply').hidden=![4,8,3].includes(n);
    el('toggleBuy').hidden=true;
    el('buy').hidden=n!==4;
    el('balances').hidden=n===4;
    el('stock-overlay').onclick=click;
    el('stock-overlay').oninput=e=>{
      if(e.target.id==='material-group'){
        category=e.target.value;group='Malzeme';refresh();return;
      }
      if(e.target.id==='find-stock'){filter=e.target.value;el('stock-results').innerHTML=results();}
      if(e.target.dataset.shop!==undefined)shopping.set(key(all[e.target.dataset.shop]),Math.max(0,e.target.valueAsNumber||0));
    };
    refresh();
  }
  async function click(e){
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if(d.recipes!==undefined)return recipes.open();
    if(d.page!==undefined)show(+d.page);
    if(b.id==='new-material'||d.editCard)return purchases.editMaterial(d.editCard,()=>show(1));
    if(d.group){category='';group=d.group;refresh();}
    if(d.days){period=+d.days;refresh();}
    if(d.star!==undefined){
      const k=key(all[d.star]);
      favorites.has(k)?favorites.delete(k):favorites.add(k);
      localStorage.setItem('asina-stock-stars',JSON.stringify([...favorites]));refresh();
    }
    if(d.adjust!==undefined)purchases.move(+d.adjust,d.kind);
    if(d.item!==undefined){
      const r=all[d.item];
      show(r.ice?7:8);
      if(!r.ice)el('balances').querySelectorAll('p')[r.i]?.scrollIntoView({block:'center'});
    }
    if(b.id==='share-stock'){
      const text=all.filter(r=>shopping.get(key(r))>0).map(r=>r.name+' · '+shopping.get(key(r))+' '+r.unit).join('\n');
      if(!text)return alert('Alım miktarı girin.');
      try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);alert('Liste kopyalandı.');}}
      catch(err){if(err.name!=='AbortError')prompt('Listeyi kopyalayın',text);}
    }
  }
  function update(rows,docs,ok,skipped){missing=skipped;items=rows;records=docs;ready=ok;refresh();}
  function back(){if(page>=4)show(page>=7?1:0);else closeStockPopup();}
  return {show,refresh,update,back};
})();
