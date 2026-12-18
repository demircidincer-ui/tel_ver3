// The same business day as the sales chart. Keep the original operator
// on each line through splits, offline retries and merged bills.
const staff = (() => {
  let person, unsubscribe, activity = {}, selected;
  const current = () => person;
  function identify(device) {
    person = device?.name ? {id:device.profileId || window.FB_DEVICE_ID,name:device.name} : null;
    document.getElementById('staff-name').textContent = person?.name || '';
  }
  async function mark(who=person) {
    if (!who || document.hidden) return;
    const now = Date.now();
    const path = FB_REF(FB_DB,'attendance/'+businessDateStr(new Date(now))+'/'+who.id);
    await FB_TRANSACTION(path, old => {
      if (old?.last > now) return;
      return {...old,name:who.name,first:old?.first || now,last:now};
    },{applyLocally:false});
  }
  function totals(orders,day,visits) {
    const rows = new Map();
    function row(id,name) {
      if (!rows.has(id)) rows.set(id,{name,orders:new Set(),cash:0,card:0});
      return rows.get(id);
    }
    for (const [id,v] of Object.entries(visits)) row(id,v.name).visit=v;
    for (const order of orders) {
      for (const bill of tableBill.views(order)) {
        if (bill.status!=='paid' || bill.date!==day) continue;
        const lines=bill.items?.length ? bill.items : [{price:0,qty:1}];
        const gross=tableBill.lineSum(lines), net=tableBill.cents(bill.total);
        let weight=0, allocated=0;
        for (const line of lines) {
          weight += gross ? tableBill.lineSum([line]) : 1;
          const target=Math.round(net*weight/(gross || lines.length));
          const owner=line.opener;
          const r=row(owner?.id || 'unknown',owner?.name || 'Atanmamış');
          r.orders.add(line.openingId || order.id);
          r[bill.paymentMethod==='kart'?'card':'cash']+=target-allocated;
          allocated=target;
        }
      }
    }
    return [...rows.values()].sort((a,b)=>b.cash+b.card-a.cash-a.card);
  }
  function render() {
    if (!document.querySelector('#scr-staff.active') || !selected) return;
    const list=document.getElementById('staff-list');
    list.replaceChildren();
    if (!window._allOrdersFull || activity===null) {
      list.textContent='Rapor yükleniyor…';
      return;
    }
    const rows=totals(window._allOrdersFull,selected,activity);
    const time=t=>new Date(t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
    function add(parent,tag,text) {
      const node=document.createElement(tag);
      node.textContent=text;
      parent.append(node);
      return node;
    }
    const sum=rows.reduce((s,r)=>s+r.cash+r.card,0);
    add(list,'h3',rows.length ? 'Net ciro · '+fmt(sum/100) : 'Bu gün için kayıt yok.');
    for (const r of rows) {
      const v=r.visit;
      const card=add(list,'article','');
      card.className='tcard';
      card.style.cssText='padding:16px;line-height:1.8;overflow-wrap:anywhere';
      add(card,'strong',r.name+' · '+fmt((r.cash+r.card)/100));
      if (v) {
        add(card,'div','İlk bağlantı '+time(v.first)+' · Son görülme '+time(v.last));
        if (selected===businessDateStr() && Date.now()-v.last<90000) add(card,'small','Çevrimiçi');
      } else add(card,'div','Bağlantı kaydı yok');
      add(card,'div',r.orders.size+' sipariş · Nakit '+fmt(r.cash/100)+' · Kart '+fmt(r.card/100));
    }
  }
  function open() {
    const input=document.getElementById('staff-date');
    selected=input.value || businessDateStr();
    input.value=selected;
    unsubscribe?.();
    activity=null;
    ensureFullOrders();
    unsubscribe=window.watchVisits(selected, snap=>{ activity=snap.val() || {}; render(); });
    render();
  }
  return {current,identify,mark,totals,open,render};
})();
