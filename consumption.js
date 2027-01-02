// Ödeme işlemiyle aynı belgede saklanır. Tekrar denemede ikinci stok yazımı yoktur.
const consumption=(()=>{
  const water=new Set(['su','damacana','damacana su','damacana suyu','aritma su','aritma suyu',
    'hazirlama suyu','filtre su','filtrelenmiş su']);
  const normalize=s=>String(s).trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
  const preparationWater=name=>water.has(normalize(name).replaceAll('ı','i'));
  const stockRows=rows=>rows.filter(([name])=>!preparationWater(name));
  // Eski kartlar aynı başlangıç adı için tüm cihazlarda aynı kimliği alır.
  // Kimlik yeni belgelerde saklandığından gösterim adından bağımsız kalır.
  const idFor=name=>'m_'+Array.from(new TextEncoder().encode(normalize(name)),b=>b.toString(16).padStart(2,'0')).join('');
  const cardId=r=>r.materialId||idFor(r.name);
  const stockKey=r=>cardId(r)+'|'+r.unit;
  let saved;
  function listen(db,ref,onValue){
    if(!['demo-asina-test','asina-pos-test'].includes(db.app.options.projectId))return;
    onValue(ref(db,'recipeDrafts/v1'),snap=>{saved=snap.val()||{};},()=>{saved=undefined;});
  }
  function snapshot(order,quantities,book=saved){
    if(!book)return null;
    const rows=[];
    for(const [i,item] of order.items.entries()){
      const count=quantities?quantities[i]:item.qty;
      const recipe=book[item.itemId];
      if(!count||item.type==='serving'||!recipe?.checked||recipe.name!==item.name||!Array.isArray(recipe.rows))continue;
      for(const [name,n,unit,materialId] of stockRows(recipe.rows)){
        if(unit==='top'||!Number.isFinite(n)||n<=0)continue;
        rows.push({name,unit,materialId:materialId||idFor(name),qty:Math.round(n*1000)*count/1000});
      }
    }
    return rows;
  }
  function events(orders){
    const seen=new Set(),sales=[];
    for(const order of orders||[]){
      for(const sale of tableBill.views(order)){
        const id=sale.paymentOperationId;
        if(!id||sale.status!=='paid'||!sale.materialUsage?.length||seen.has(id))continue;
        seen.add(id);
        sales.push({ts:sale.paidTs,by:sale.id,date:sale.date,usage:sale.materialUsage});
      }
    }
    return sales;
  }
  const scale=1000000;
  const pair={kg:'g',g:'kg',L:'ml',ml:'L'};
  const factor=u=>u==='kg'||u==='L'?1000:1;
  function calculate(ledger,orders){
    const items=new Map(),docs=[],missing=[];
    const timeline=[...Object.values(ledger||{}),...events(orders)].sort((a,b)=>a.ts-b.ts);
    for(const d of timeline){
      if(!d.usage){
        docs.push(d);
        for(const r of d.rows){
          const k=stockKey(r);
          const v=items.get(k)||{materialId:cardId(r),name:r.name,unit:r.unit,qty:0,value:0,cost:0};
          if(d.kind==='Sayım'&&Number.isFinite(d.counted)){
            v.qty=Math.round(d.counted*scale);
            v.value=Math.round(v.cost*v.qty);
          }else{
            v.qty+=Math.round(r.qty*scale);
            v.value+=r.cents;
          }
          if(v.qty>0)v.cost=v.value/v.qty;
          items.set(k,v);
        }
        continue;
      }
      for(const r of d.usage){
        if(preparationWater(r.name)||r.unit==='top')continue;
        let needed=Math.round(r.qty*scale*factor(r.unit));
        for(const unit of [r.unit,pair[r.unit]]){
          if(!unit||!needed)continue;
          const v=items.get(stockKey({...r,unit}));
          if(!v||v.qty<=0)continue;
          const qty=Math.min(v.qty,Math.round(needed/factor(unit)));
          if(!qty)continue;
          const cents=qty===v.qty?v.value:Math.round(qty*v.cost);
          v.qty-=qty;v.value-=cents;
          if(v.qty)v.cost=v.value/v.qty;
          needed-=qty*factor(unit);
          docs.push({ts:d.ts,date:d.date,kind:'Tüketim',by:'Satış '+d.by,cents:-cents,
            rows:[{materialId:v.materialId,name:v.name,unit,qty:-qty/scale,cents:-cents}]});
        }
        if(needed>0)missing.push({name:r.name,qty:needed/scale/factor(r.unit),unit:r.unit,order:d.by,date:d.date});
      }
    }
    return {items,docs,missing};
  }
  const compatible=(a,b)=>a===b||pair[a]===b;
  // Tek porsiyon için aynı kartı paylaşan satırlar aynı bakiyeden ayrılır.
  function report(recipe,balances,price){
    const unmatched=new Set(),low=new Set(),unknown=new Set();
    const remaining=new Map();
    let cents=0;
    const rows=stockRows(recipe.rows);
    for(const [name,n,unit,materialId] of rows){
      if(unit==='top'){unknown.add(name);continue;}
      let need=Math.round(n*scale*factor(unit)),found=false,lastCost;
      for(const u of [unit,pair[unit]]){
        if(!u||!need)break;
        const key=stockKey({name,unit:u,materialId});
        const item=balances.get(key);
        if(!item)continue;
        found=true;
        const available=remaining.get(key)??Math.max(0,item.qty*factor(u));
        const take=Math.min(available,need);
        remaining.set(key,available-take);
        if(item.cost>0&&Number.isFinite(item.cost)){
          lastCost=item.cost/factor(u);
          cents+=take*lastCost;
        }else if(take)unknown.add(name);
        need-=take;
      }
      if(!found)unmatched.add(name);
      else if(need){
        low.add(name);
        if(lastCost)cents+=need*lastCost;
        else unknown.add(name);
      }
    }
    const cost=rows.length&&!unmatched.size&&!unknown.size?Math.round(cents)/100:null;
    const sale=Number.isFinite(price)&&price>0?price:null;
    const profit=cost!==null&&sale!==null?Math.round((sale-cost)*100)/100:null;
    return {unmatched:[...unmatched],low:[...low],unknown:[...unknown],cost,sale,profit,
      margin:profit===null?null:profit/sale*100,
      ready:!!recipe.checked&&cost!==null&&!low.size};
  }
  return {book:()=>saved||{},report,idFor,cardId,stockKey,compatible,listen,preparationWater,stockRows,snapshot,calculate,scale};
})();
