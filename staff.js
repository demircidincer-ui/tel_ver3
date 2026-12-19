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
      if (!rows.has(id)) rows.set(id,{id,name,orders:new Set(),days:new Map(),products:new Map(),hours:Array(24).fill(0),discount:0,cash:0,card:0});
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
          r.discount+=Math.max(0,tableBill.lineSum([line])-(target-allocated));
          r.hours[Number(bill.hour) || 0]+=target-allocated;
          if (line.name) r.products.set(line.name,(r.products.get(line.name)||0)+line.qty);
          allocated=target;
        }
      }
    }
    return [...rows.values()].sort((a,b)=>b.cash+b.card-a.cash-a.card);
  }
  const el=id=>document.getElementById('staff-'+id);
  const date=d=>new Date(d+'T12:00:00');
  const label=(d,options)=>date(d).toLocaleDateString('tr-TR',options);
  const money=c=>fmt(c/100);
  const net=r=>r.cash+r.card;
  const palette=['#167643','#146ec1','#ca5810','#8444aa','#058484','#b63563','#905226'];
  let unit='day', focusId=null, scroll=0;
  const colors=new Map();
  function color(id) {
    if (id==='unknown') return '#747a78';
    if (!colors.has(id)) colors.set(id,palette[colors.size%palette.length]);
    return colors.get(id);
  }
  function add(parent,tag,text='',style='') {
    const node=document.createElement(tag);
    node.textContent=text;
    node.className=style;
    parent.append(node);
    return node;
  }
  function pair(parent,left,right,style='') {
    const row=add(parent,'div','','spread '+style);
    add(row,'span',left);
    add(row,'strong',right);
    return row;
  }
  function shifted(dir) {
    const d=date(selected.from);
    if (unit==='year') d.setFullYear(d.getFullYear()+dir);
    else if (unit==='month') d.setMonth(d.getMonth()+dir);
    else d.setDate(d.getDate()+dir*(unit==='week'?7:1));
    return localDateStr(d);
  }
  function move(dir) {
    el('date').value=shifted(dir);
    open();
  }
  function back() {
    if (focusId===null) {
      unsubscribe?.();
      selected=null;
      document.querySelector('.tabs .tab').click();
      return;
    }
    focusId=null;
    render();
    document.getElementById('scr-staff').scrollTop=scroll;
  }
  function lineChart(list,rows) {
    const series=rows.filter(r=>net(r)>0);
    if (!series.length) return;
    const box=add(list,'section');
    add(box,'h3',unit==='day'?'Saatlik satışlar':unit==='year'?'Aylık satışlar':'Günlük satışlar');
    const keys=[], labels=[];
    if (unit==='day') {
      const hours=Array.from({length:24},(_,i)=>(i+2)%24);
      const active=hours.filter(h=>series.some(r=>r.hours[h]>0));
      const start=Math.max(0,Math.min(7,hours.indexOf(active[0])-1));
      for (const h of hours.slice(start,Math.max(21,hours.indexOf(active.at(-1))+1))) {
        keys.push(h); labels.push(String(h).padStart(2,'0'));
      }
    } else {
      for(let d=date(selected.from);localDateStr(d)<=selected.to;) {
        const key=localDateStr(d);
        keys.push(key);
        labels.push(unit==='year'?label(key,{month:'short'}):unit==='week'?label(key,{weekday:'short'}):key.slice(-2));
        if (unit==='year') d.setMonth(d.getMonth()+1); else d.setDate(d.getDate()+1);
      }
    }
    const lines=series.map(r=>keys.map(k=>{
      if(unit==='day') return r.hours[k];
      if(unit!=='year') return r.days.get(k)?.net || 0;
      let total=0;
      for(const [day,v] of r.days) if(day.startsWith(k.slice(0,7))) total+=v.net;
      return total;
    }));
    const max=Math.max(...lines.flat());
    const step=10**Math.floor(Math.log10(max/4));
    const ceiling=Math.ceil(max/(4*step))*4*step;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 342 153');
    svg.setAttribute('aria-label','Net satışlar, Türk lirası');
    box.append(svg);
    function draw(tag,attrs,text='') {
      const item=document.createElementNS(svg.namespaceURI,tag);
      for (const [k,v] of Object.entries(attrs)) item.setAttribute(k,v);
      item.textContent=text;
      svg.append(item);
    }
    const x=i=>54+i*272/(keys.length-1);
    const y=n=>130-n/ceiling*119;
    const font={'font-size':11,fill:'#50605a'};
    for(let i=0;i<=4;i++) {
      const value=i*ceiling/4, h=y(value);
      draw('line',{x1:54,x2:326,y1:h,y2:h,stroke:'#ddd9d4','stroke-dasharray':'3 3'});
      draw('text',{...font,x:48,y:h+4,'text-anchor':'end'},(value/100).toLocaleString('tr-TR',{notation:value>=10000000?'compact':'standard'}));
    }
    labels.forEach((l,i)=>{
      if (i%Math.ceil(keys.length/7)===0) draw('text',{...font,x:x(i),y:148,'text-anchor':'middle'},l);
    });
    lines.forEach((values,j)=>draw('polyline',{points:values.map((n,i)=>x(i)+','+y(n)).join(' '),
      fill:'none',stroke:color(series[j].id),'stroke-width':2.4,'stroke-linejoin':'round'}));
  }
  function overview(list,rows) {
    const sum=rows.reduce((n,r)=>n+net(r),0);
    const count=new Set(rows.flatMap(r=>[...r.orders])).size;
    const hero=add(list,'section','','spread');
    const ring=add(hero,'div','','ring');
    const metric=add(hero,'div','','metric');
    add(metric,'b','Net ciro');
    add(metric,'strong',money(sum));
    add(metric,'span',count+' sipariş · '+rows.filter(r=>r.id!=='unknown').length+' kişi','muted');
    const ranks=add(list,'section');
    add(ranks,'h3',rows.length?'Ciro sıralaması':'Bu dönem için kayıt yok.');
    let angle=0;
    const stops=[];
    for(const r of rows) {
      const share=sum?net(r)/sum:0, ink=color(r.id);
      if(share) stops.push(ink+' '+angle*100+'% '+(angle+share)*100+'%');
      if(share>=.12 && share<1) {
        const a=(angle+share/2)*2*Math.PI;
        const badge=add(ring,'span','%'+Math.round(share*100));
        badge.style.left=(50+37*Math.sin(a))+'%';
        badge.style.top=(50-37*Math.cos(a))+'%';
      }
      angle+=share;
      const btn=add(ranks,'button','','rank');
      btn.style.setProperty('--ink',ink);
      add(btn,'i','','dot');
      add(btn,'b',r.name);
      add(btn,'strong',money(net(r)));
      add(btn,'span','%'+(100*share).toLocaleString('tr-TR',{maximumFractionDigits:1}),'muted');
      add(btn,'span','›');
      add(add(btn,'span','','track'),'i').style.width=share*100+'%';
      btn.onclick=()=>{
        const panel=document.getElementById('scr-staff');
        scroll=panel.scrollTop;
        focusId=r.id;
        render();
        panel.scrollTop=0;
      };
    }
    if(stops.length) ring.style.background='conic-gradient('+stops.join(',')+')';
    lineChart(list,rows);
    add(list,'p','İşletme günü 02.00’de başlar. Net satış siparişi açan kişiye yazılır.','muted');
  }
  function detail(list,r,expanded) {
    const identity=add(list,'div','','identity');
    identity.style.setProperty('--ink',color(r.id));
    add(identity,'div',r.name.slice(0,1).toLocaleUpperCase('tr-TR'),'avatar');
    const text=add(identity,'div');
    add(text,'div',r.name,'big');
    add(text,'span',el('label').textContent);
    const hero=add(list,'section','','hero');
    const head=add(hero,'div','','spread');
    const summary=add(head,'div','Net ciro');
    const total=net(r);
    add(summary,'div',money(total),'big');
    const prior=totals(window._allOrdersFull,period(shifted(-1),unit),{}).find(row=>row.id===r.id);
    if(prior && net(prior)>0) {
      const pct=Math.round(100*(total/net(prior)-1));
      const trend=add(head,'div');
      const pill=add(trend,'span',(pct<0?'↓ ':pct>0?'↑ ':'')+'%'+Math.abs(pct),'pill');
      if(pct<0) pill.style.cssText='background:#ffdfd6;color:#93331b';
      add(trend,'div',({day:'Düne',week:'Geçen haftaya',month:'Geçen aya',year:'Geçen yıla'})[unit]+' göre');
    }
    pair(hero,r.orders.size+' sipariş',money(Math.round(total/(r.orders.size||1)))+' ortalama sepet');
    const pay=add(list,'section');
    add(pay,'h3','Ödeme dağılımı');
    const bar=add(pay,'div','','pay');
    for(const [name,amount,ink] of [['Nakit',r.cash,'#b35016'],['Kart',r.card,'#10493e']]) {
      const pct=total?100*amount/total:0;
      add(bar,'span',pct>=13?'%'+Math.round(pct):'').style.cssText='background:'+ink+';width:'+pct+'%';
      const row=pair(pay,name,money(amount),'entry');
      const dot=document.createElement('i');
      dot.className='dot';
      dot.style.cssText='background:'+ink+';margin-right:8px';
      row.firstChild.prepend(dot);
    }
    pair(add(list,'section'),'İndirim',money(r.discount));
    const time=t=>new Date(t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
    const days=[...r.days].sort(([a],[b])=>b.localeCompare(a));
    const visits=days.filter(([,v])=>v.visit);
    if (unit==='day') {
      const v=visits[0]?.[1].visit;
      const box=add(list,'section','','spread');
      for(const [name,value] of [['İlk bağlantı',v?.first],['Son görülme',v?.last]]) {
        const stat=add(box,'div',name);
        add(stat,'div',value?time(value):'—','big');
      }
      if (v && selected.from===businessDateStr() && Date.now()-v.last<90000) add(text,'div','● Çevrimiçi','muted');
    } else {
      const details=add(add(list,'section'),'details');
      details.open=expanded;
      add(details,'summary','Günlük döküm · '+visits.length+' gün bağlantı');
      for(const [day,v] of days) {
        pair(details,label(day,{day:'numeric',month:'long'}),money(v.net),'entry');
        if(v.visit) add(details,'div','İlk bağlantı '+time(v.visit.first)+' · Son görülme '+time(v.visit.last),'muted');
      }
    }
    const products=add(list,'section');
    add(products,'h3','En çok sattığı ürünler');
    if(!r.products.size) add(products,'p','Ürün kaydı yok.','muted');
    for(const [name,qty] of [...r.products].sort((a,b)=>b[1]-a[1]).slice(0,5))
      pair(products,name,qty+' adet','entry divide');
  }
  function render() {
    if (!document.querySelector('#scr-staff.active') || !selected) return;
    const list=el('list'), expanded=!!list.querySelector('details[open]');
    list.replaceChildren();
    if(!window._allOrdersFull || activity===null) {list.textContent='Yükleniyor…';return;}
    const rows=totals(window._allOrdersFull,selected,activity);
    const r=rows.find(row=>row.id===focusId);
    el('controls').hidden=!!r;
    el('back').textContent=r?'‹ Personel':'‹ Yönetim';
    el('title').textContent=r?'':'Personel';
    if(r) detail(list,r,expanded);
    else overview(list,rows);
  }
  function open() {
    focusId=null;
    const input=el('date');
    if(!input.value) input.value=businessDateStr();
    input.max=businessDateStr();
    selected=period(input.value,unit);
    for(const btn of el('period').children) {
      btn.setAttribute('aria-pressed',btn.dataset.unit===unit);
      btn.onclick=()=>{unit=btn.dataset.unit;open();};
    }
    el('next').disabled=selected.to>=businessDateStr();
    const format={day:'numeric',month:'long',year:'numeric'};
    el('label').textContent=unit==='week'?label(selected.from,{day:'numeric',month:'short'})+' – '+label(selected.to,{...format,month:'short'}):
      label(selected.from,unit==='day'?format:unit==='month'?{month:'long',year:'numeric'}:{year:'numeric'});
    unsubscribe?.();
    activity=null;
    ensureFullOrders();
    unsubscribe=window.watchVisits(selected, snap=>{activity=snap.val() || {};render();});
    render();
  }
  return {current,identify,mark,period,totals,open,render,back,move};
})();
