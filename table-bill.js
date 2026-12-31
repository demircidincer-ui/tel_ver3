// A paid portion stays inside its source order so the receipt and the new
// balance commit together. The existing reports consume ordinary paid rows.
const tableBill = (() => {
  const cents = n => Math.round(Number(n) * 100);
  const lineSum = lines => lines.reduce((sum,x) => sum + cents(x.actualPrice ?? x.price) * x.qty, 0);
  function itemVatRate(item) {
    if (item.vatRate === 10 || item.vatRate === 20) return item.vatRate;
    const category = String(item.cat || '').trim().toLocaleLowerCase('tr-TR');
    return /^(alkol|alkollü|kokteyl|kokteyller)(?:$|[\s/–-])/.test(category) ? 20 : 10;
  }
  function split(order, quantities) {
    if (!Array.isArray(quantities) || quantities.length !== order.items.length) return null;
    const taken = [], left = [];
    for (const [i,line] of order.items.entries()) {
      const qty = quantities[i];
      if (!Number.isInteger(qty) || qty < 0 || qty > line.qty) return null;
      if (qty) taken.push({...line,qty});
      if (qty < line.qty) left.push({...line,qty:line.qty-qty});
    }
    if (!taken.length) return null;
    const total = cents(order.total), gross = lineSum(order.items);
    const share = left.length && gross ? Math.round(total * lineSum(taken) / gross) : total;
    return {taken,left,amount:share/100,balance:(total-share)/100};
  }
  function views(order) {
    const receipts = Object.entries(order.portions || {}).map(([key,part]) => ({
      ...part, id:order.id + '/' + key, sourceId:order.id, status:'paid',
      date:part.date ?? order.date, hour:part.hour ?? order.hour, ts:part.ts ?? order.ts, time:part.time ?? order.time, masa:part.masa ?? order.masa ?? ''
    }));
    return [order,...receipts];
  }
  function current(order, expected) {
    return order && order.status === 'pending' && order.id === expected.id &&
      order.ts === expected.ts && order.total === expected.total &&
      (order.billRevision || 0) === (expected.billRevision || 0);
  }
  function validMoney(n) {
    return Number.isFinite(n) && n >= 0 && Number.isSafeInteger(cents(n)) && Math.abs(n-cents(n)/100)<1e-8;
  }
  function settle(order, entry) {
    if (!order || !['kart','nakit'].includes(entry.method) || !validMoney(entry.amount) ||
        !validMoney(entry.gross) || !validMoney(order.total) ||
        entry.gross !== (order.grossTotal ?? order.total) || entry.amount > entry.gross) return;
    if (!current(order,{id:entry.orderId,ts:entry.orderTs,total:entry.expectedTotal,billRevision:entry.revision})) return;
    const paid = {paymentMethod:entry.method,paidTime:entry.paidTime,paidTs:entry.paidTs,paymentOperationId:entry.operationId};
    if(entry.usage?.length)paid.materialUsage=entry.usage;
    if (!entry.quantities) return {...order,...paid,status:'paid',total:entry.amount,grossTotal:entry.gross,
      discount:(cents(entry.gross)-cents(entry.amount))/100};
    const part = split(order,entry.quantities);
    if (!part || cents(part.amount)!==cents(entry.amount)) return;
    if (!part.left.length) return {...order,...paid,status:'paid'};
    const receipt = {...paid,date:order.date || '',hour:order.hour ?? 0,ts:order.ts || 0,time:order.time || '',masa:order.masa || '',items:part.taken,total:part.amount,grossTotal:lineSum(part.taken)/100,
      discount:(lineSum(part.taken)-cents(part.amount))/100};
    return {...order,items:part.left,total:part.balance,grossTotal:lineSum(part.left)/100,
      discount:(lineSum(part.left)-cents(part.balance))/100,billRevision:(order.billRevision||0)+1,
      portions:{...order.portions,[entry.operationId]:receipt}};
  }
  return {cents,lineSum,itemVatRate,split,views,current,validMoney,settle};
})();
