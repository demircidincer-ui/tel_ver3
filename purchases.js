// Stok ve ödeme raporları aynı belgeden türetilir. Eski giderler değiştirilmez.
const purchases = (() => {
  let ledger = {}, expenses = [], ready = false;
  const el = id => document.getElementById(id);
  const cards=new Map();
  let definitions={}, balances=null, expensesReady=false;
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
      definitions=snap.val()||{};summary();
    },()=>{definitions={};});
    onValue(ref(db,'expenses'),snap=>{expensesReady=true;expenses=Object.values(snap.val()||{});sync();},console.error);
    onValue(ref(db,'stockReceipts'),snap=>{ledger=snap.val()||{};ready=true;sync();},
      ()=>{ready=false;summary();});
  }
  // Alışın tek kaynağı gider kaydıdır. Eski stok fişleri ayrıca okunur.
  function measure(unit,qty){
    const bottle=/^sise_(50|70|75|100|150)$/.exec(unit);
    if(bottle)return {unit:'L',qty:qty*Number(bottle[1])/100};
    return {unit:unit==='litre'?'L':unit||'adet',qty};
  }
  function quantity(name,unit){
    if(!balances)return null;
    const m=measure(unit,1);
    const value=balances.get(consumption.stockKey({name,unit:m.unit}));
    return +((value?.qty||0)/consumption.scale/m.qty).toFixed(6);
  }
  const physical=e=>e.trackStock??!(/^(işletme gideri|ekipman|personel|kira|fatura)/i.test((e.category||'').toLocaleLowerCase('tr'))||
    /^(kira|elektrik|personel|maaş|su faturası|doğalgaz|internet)( |$)/.test((e.product||'').toLocaleLowerCase('tr')));
  function summary(){
    if(!el('stock-tools'))return;
    const incoming=expenses.filter(e=>physical(e)&&e.product&&e.quantity>0).map(e=>({
      date:e.date,ts:e.ts||Date.parse(e.date)||0,rows:[{name:e.product,...measure(e.unit,e.quantity),cents:Math.round(e.amount*100)}]
    }));
    const {items,docs,missing}=consumption.calculate([...Object.values(ledger),...incoming],window._allOrdersForStats);
    balances=ready&&expensesReady&&window._allOrdersForStats?items:null;
    expenseCatalog.restore([...expenses.filter(e=>physical(e)&&e.quantity>0&&e.product).map(e=>({name:e.product,unit:e.unit,category:e.category})),...Object.values(definitions),...items.values()]);
    cards.clear();
    const groups=new Map(expenseCatalog.groups());
    for(const r of [...items.values(),...Object.values(definitions),...expenseCatalog.products().filter(r=>expenseCatalog.isMaterial(groups.get(r.category),r.name))]){
      const materialId=consumption.cardId(r);
      const card=cards.get(materialId)||{name:r.name,materialId,units:[]};
      const {unit}=measure(r.unit,1);
      if(!card.units.includes(unit))card.units.push(unit);
      cards.set(materialId,card);
    }
    window.dispatchEvent(new Event('stock-balances-ready'));
    stockView.update(balances,docs,missing);
  }
  window.addEventListener('stock-catalog-ready',summary);
  return {measure,quantity,listen,summary,cards,balances:()=>balances};
})();
