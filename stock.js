const stockView=(()=>{
  const el=id=>document.getElementById(id);
  const fmt=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:3});
  const esc=s=>expenseCatalog.escape(s);
  let page,rows=[],sales=[],missing=[],ready=false;
  function update(items,docs,skipped){
    ready=!!items;
    missing=skipped;
    sales=docs.filter(d=>d.kind==='Tüketim'&&d.by?.startsWith('Satış ')).reverse();
    const categories=new Map(expenseCatalog.groups());
    rows=expenseCatalog.products().filter(r=>expenseCatalog.isMaterial(categories.get(r.category),r.name))
      .map(r=>({...r,qty:expenseCatalog.amount(r),limit:r.minimum??1})).sort((a,b)=>a.qty-b.qty);
    const count=ready?rows.filter(r=>r.qty<=r.limit).length:0;
    el('stock-count').textContent=el('low-count').textContent=count||'';
    refresh();
    expenseCatalog.stats();
  }
  function show(n){
    page=n;
    el('stock-scroll').scrollTop=0;
    el('ice-section').hidden=el('stock-popup-body').hidden=n!=='ice';
    el('stock-person').textContent=staff.current()?.name||'';
    refresh(true);
  }
  let settings=false;
  function refresh(reset=false){
    const body=el('stock-body');
    if(reset)settings=false;
    if(!page||page==='ice'){body.replaceChildren();return;}
    if(!ready){body.textContent='Stok hesaplanıyor…';return;}
    if(settings&&!reset)return;
    body.innerHTML='<h2>Azalanlar</h2><button class="ec-button">Minimumları düzenle</button>';
    body.querySelector('button').onclick=()=>{
      settings=true;
      const patch={},form=document.createElement('form'),snapshot=rows.slice();
      form.innerHTML=snapshot.map(r=>`<label class="balance-row">${esc(r.name)} · ${esc(expenseCatalog.unitLabel(r.unit))}<input required type="number" min="0" step="any" value="${Number(r.limit)}"></label>`).join('')+'<button class="ec-button">Kaydet</button>';
      body.replaceChildren(form);
      form.onsubmit=async e=>{
        e.preventDefault();
        snapshot.forEach((r,i)=>{
          if(+form.elements[i].value===r.limit)return;
          const path='expenseCatalog/'+r.category;
          const product=path+'/products/'+r.pid;
          if(r.virtual){
            patch[path+'/name']=new Map(expenseCatalog.groups()).get(r.category).name;
            patch[product+'/name']=r.name;patch[product+'/unit']=r.unit;
          }
          patch[product+'/minimum']=+form.elements[i].value;
        });
        try{if(Object.keys(patch).length)await FB_UPDATE(FB_REF(FB_DB),patch);}
        catch{showToast('Minimumlar kaydedilemedi');return;}
        refresh(true);
      };
    };
    for(const r of rows.filter(r=>r.qty<=r.limit)){
      const b=document.createElement('button');
      b.className='balance-row';
      b.innerHTML=`<b>${esc(r.name)}</b><strong class="critical">${fmt(r.qty)} ${esc(expenseCatalog.unitLabel(r.unit))}</strong>`;
      b.onclick=()=>expenseCatalog.openEntry(r.category,r.pid);
      body.append(b);
    }
    if(body.children.length===2)body.insertAdjacentHTML('beforeend','<p>Azalan ürün yok.</p>');
  }
  function report(from,to){
    const within=d=>d.date>=from&&d.date<=to;
    const records=(window._expenses||[]).filter(within);
    const revenue=(window._allOrdersForStats||[]).flatMap(tableBill.views).filter(o=>within(o)&&o.status==='paid').reduce((s,o)=>s+o.total,0);
    const costs=records.reduce((s,e)=>s+e.amount,0);
    const value=Array.from(purchases.balances()?.values()||[]).reduce((s,v)=>s+v.value,0)/100;
    const prices=new Map(),used=new Map();
    for(const e of window._expenses||[]){
      if(!e.product||!e.quantity||!e.amount||e.date>to)continue;
      const name=e.product+' / '+expenseCatalog.unitLabel(e.unit);
      if(!prices.has(name))prices.set(name,[]);
      prices.get(name).push({date:e.date,price:e.amount/e.quantity});
    }
    const recipes=Object.entries(consumption.book()).flatMap(([id,r])=>{
      const item=window._menu?.find(m=>String(m.id)===id&&m.name===r.name);
      if(!item||!r.checked||!purchases.balances())return [];
      const {cost,profit}=consumption.report(r,purchases.balances(),item.price);
      return [esc(item.name)+' · '+(profit==null?'Eksik maliyet':fmt(cost)+' ₺ maliyet · '+fmt(profit)+' ₺ brüt kâr')];
    });
    const changes=[];
    for(const [name,list] of prices){
      const [now,last]=list;
      if(!within(now))continue;
      const pct=last?(now.price/last.price-1)*100:null;
      changes.push({pct,html:`<details><summary>${esc(name)} · ${fmt(now.price)} ₺ ${last?' · %'+fmt(pct):''}</summary>${list.map(r=>esc(r.date)+' · '+fmt(r.price)+' ₺').join('<br>')}</details>`});
    }
    for(const d of sales.filter(within)){
      const r=d.rows[0],key=r.unit+' · '+r.name;
      used.set(key,(used.get(key)||0)-r.qty);
    }
    const section=(title,data)=>'<details><summary>'+title+'</summary>'+(data||'Kayıt yok')+'</details>';
    el('stock-report').innerHTML=`<p>Gider / ciro · ${revenue?'%'+fmt(100*costs/revenue):'—'}</p>
      <p>Güncel malzeme değeri · ${ready?fmt(value)+' ₺':'…'}</p>`+
      section('Alış fiyatları · en çok artanlar',changes.sort((a,b)=>(b.pct??-Infinity)-(a.pct??-Infinity)).map(r=>r.html).join(''))+
      section('Onaylı reçeteler · tahmini porsiyon maliyeti',recipes.join('<br>'))+
      section('Satıştan düşenler · birime göre',[...used].sort(([a,x],[b,y])=>a.split(' ')[0].localeCompare(b.split(' ')[0])||y-x).map(([k,n])=>esc(k)+' · '+fmt(n)).join('<br>'))+
      section('Stoktan düşülemeyenler',missing.filter(within).map(r=>esc(r.date+' · '+r.name+' '+fmt(r.qty)+' '+r.unit)).join('<br>'));
  }
  return {show,refresh,update,report};
})();
