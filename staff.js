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
  function period(day,unit) {
    const first=new Date(day+'T12:00:00'), last=new Date(first);
    if (unit==='week') {
      first.setDate(first.getDate()-(first.getDay()+6)%7);
      last.setTime(first.getTime());
      last.setDate(first.getDate()+6);
    } else if (unit==='month') {
      first.setDate(1);
      last.setMonth(last.getMonth()+1,0);
    } else if (unit==='year') {
      first.setMonth(0,1);
      last.setMonth(11,31);
    }
    return {from:localDateStr(first),to:localDateStr(last),unit};
  }
  function totals(orders,range,visits) {
    const rows = new Map();
    function row(id,name) {
      if (!rows.has(id)) rows.set(id,{id,name,orders:new Set(),days:new Map(),cash:0,card:0});
      return rows.get(id);
    }
    for (const [day,people] of Object.entries(visits)) {
      for (const [id,v] of Object.entries(people)) row(id,v.name).days.set(day,{visit:v,net:0});
    }
    for (const order of orders) {
      for (const bill of tableBill.views(order)) {
        if (bill.status!=='paid' || !bill.date || bill.date<range.from || bill.date>range.to) continue;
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
          if (!r.days.has(bill.date)) r.days.set(bill.date,{net:0});
          r.days.get(bill.date).net+=target-allocated;
          allocated=target;
        }
      }
    }
    return [...rows.values()].sort((a,b)=>b.cash+b.card-a.cash-a.card);
  }
  function render() {
    if (!document.querySelector('#scr-staff.active') || !selected) return;
    const list=document.getElementById('staff-list');
    const expanded=new Set([...list.querySelectorAll('details[open]')].map(e=>e.dataset.id));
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
    const date=d=>d.split('-').reverse().join('.');
    const daily=selected.unit==='day';
    add(list,'p',daily ? date(selected.from) : date(selected.from)+' – '+date(selected.to));
    const sum=rows.reduce((s,r)=>s+r.cash+r.card,0);
    add(list,'h3',rows.length ? 'Net ciro · '+fmt(sum/100) : 'Bu dönem için kayıt yok.');
    const dates=[];
    for (let d=new Date(selected.from+'T12:00:00');localDateStr(d)<=selected.to;d.setDate(d.getDate()+1))
      dates.push(localDateStr(d));
    for (const r of rows) {

      const card=add(list,'article','');
      card.className='tcard';
      card.style.cssText='padding:16px;line-height:1.8;overflow-wrap:anywhere';
      add(card,'strong',r.name+' · '+fmt((r.cash+r.card)/100));
      add(card,'div',r.orders.size+' sipariş · Nakit '+fmt(r.cash/100)+' · Kart '+fmt(r.card/100));
      if (sum>0) {
        const share=(r.cash+r.card)*100/sum;
        add(card,'small',' · %'+share.toLocaleString('tr-TR',{maximumFractionDigits:1}));
        const track=add(card,'div','');
        track.className='staff-share';
        add(track,'i','').style.width=share+'%';
      }
      if (!daily && r.cash+r.card>0) {
        const year=selected.unit==='year';
        const buckets=new Map();
        for (const d of dates) {
          const key=year ? d.slice(0,7) : d;
          buckets.set(key,(buckets.get(key)||0)+(r.days.get(d)?.net || 0));
        }
        const peak=Math.max(...buckets.values(),1);
        const chart=add(card,'div','');
        chart.className='staff-bars';
        chart.setAttribute('aria-label',year?'Aylara göre ciro':'Günlere göre ciro');
        const label=key=>year ? new Date(key+'-01T12:00:00').toLocaleString('tr-TR',{month:'short'}) : date(key).slice(0,5);
        for (const [key,net] of buckets) {
          const bar=add(chart,'i','');
          bar.style.height=(net*100/peak)+'%';
          bar.title=label(key)+' · '+fmt(net/100);
        }
        const axis=add(card,'div','');
        axis.className='staff-axis';
        const keys=[...buckets.keys()];
        for (const key of [keys[0],keys[Math.floor(keys.length/2)],keys.at(-1)]) add(axis,'span',label(key));
      }
      const target=daily ? card : add(card,'details','');
      if (!daily) {
        target.dataset.id=r.id;
        target.open=expanded.has(r.id);
        add(target,'summary','Günlük döküm');
      }
      for (const [day,info] of [...r.days].sort(([a],[b])=>b.localeCompare(a))) {
        const v=info.visit;
        if (!daily) add(target,'strong',date(day)+' · '+fmt(info.net/100));
        if (v) {
          add(target,'div','İlk bağlantı '+time(v.first)+' · Son görülme '+time(v.last));
          if (day===businessDateStr() && Date.now()-v.last<90000) add(target,'small','Çevrimiçi');
        } else add(target,'div','Bağlantı kaydı yok');
      }
    }
  }
  function open() {
    const input=document.getElementById('staff-date');
    if (!input.value) input.value=businessDateStr();
    selected=period(input.value,document.getElementById('staff-period').value);
    unsubscribe?.();
    activity=null;
    ensureFullOrders();
    unsubscribe=window.watchVisits(selected, snap=>{ activity=snap.val() || {}; render(); });
    render();
  }
  return {current,identify,mark,period,totals,open,render};
})();
