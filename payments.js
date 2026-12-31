// Records money already received manually. This queue never issues a POS command.
(() => {
  const prefix = 'asina_manual_payment_v1:';
  const active = new Set();
  let connected = false;
  let retryTimer;
  const entries = () => Object.keys(localStorage).filter(k => k.startsWith(prefix))
    .map(k => JSON.parse(localStorage.getItem(k)));
  const key = entry => prefix + entry.operationId;

  let storageRequested = false;
  window.updatePendingBackup = showStatus;
  function showStatus() {
    let box = document.getElementById('manual-payment-status');
    if (!box) {
      box = document.createElement('aside');
      box.id = 'manual-payment-status';
      box.setAttribute('role', 'status');
      box.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:10000;background:#fff3cf;color:#482e09;text-align:center;padding:8px;max-height:25vh;overflow:auto;font:600 14px system-ui';
      document.body.append(box);
    }
    box.replaceChildren();
    for (const entry of entries()) {
      const row = document.createElement('div');
      row.textContent = entry.orderId + ' · ' + entry.amount + ' ₺ · ' + entry.method + ' · ' +
        (entry.review || 'Ödeme alındı, kayıt onayı bekleniyor.');
      if (entry.review) {
        row.className = 'payment-review';
        const button = document.createElement('button');
        button.textContent = 'Kontrol ettim';
        button.onclick = () => {
          if (!confirm('Ödemeyi sipariş ve fişle karşılaştırdınız mı? Yerel uyarı kaldırılacak.')) return;
          localStorage.removeItem(key(entry));
          showStatus();
        };
        row.append(' ', button);
      }
      box.append(row);
    }
    const orders = window.pendingOrders || [];
    const payments = entries();
    if (orders.length || payments.length) {
      if (!storageRequested) {
        storageRequested = true;
        navigator.storage?.persist?.().catch(()=>{});
      }
      const button = document.createElement('button');
      button.textContent = 'Bekleyen kayıtları indir';
      button.id = 'pending-backup';
      button.onclick = () => {
        const savedAt = new Date().toISOString();
        const data = JSON.stringify({savedAt,origin:location.origin,orders,payments});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([data],{type:'application/json'}));
        link.download = 'asina-bekleyen-'+Date.now()+'.json';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      };
      box.append('Eşitleme bitmeden site verilerini silmeyin. ',button);
    }
    box.hidden = !box.childElementCount;
  }

  async function sync(entry) {
    if (active.has(entry.operationId) || entry.review) return;
    active.add(entry.operationId);
    try {
      const path = FB_REF(FB_DB, 'orders/' + entry.orderId.replace(/-/g, '_'));
      // Warm the transaction cache. Missing, paid or changed orders are never recreated.
      const current=(await FB_GET(path)).val();
      if(entry.usage===null && current?.status==='pending'){
        const book=(await FB_GET(FB_REF(FB_DB,'recipeDrafts/v1'))).val()||{};
        entry.usage=consumption.snapshot(current,entry.quantities,book);
        localStorage.setItem(key(entry),JSON.stringify(entry));
      }
      const result = await FB_TRANSACTION(path, order => order === null ? null : tableBill.settle(order,entry), {applyLocally:false});
      const order = result.snapshot.val();
      if (order?.paymentOperationId === entry.operationId || order?.portions?.[entry.operationId]) {
        localStorage.removeItem(key(entry));
        (window.showToast || window.toast)?.(entry.orderId + ' · Ödeme kaydedildi', 'success');
      } else {
        entry.review = order?.status === 'paid'
          ? 'Siparişte zaten ödeme var (' + (order.paymentMethod || 'yöntem belirsiz') + '). Fişi kontrol edin.'
          : 'Sipariş bulunamadı veya değişti. Alınan tutarı kontrol edin.';
        localStorage.setItem(key(entry), JSON.stringify(entry));
      }
      if (order && window._allOrdersFull) {
        const i = window._allOrdersFull.findIndex(o => o.id === order.id);
        if (i >= 0) window._allOrdersFull[i] = order;
        window.renderOrders?.();
      }
    } catch (error) {
      console.warn('Ödeme onayı alınamadı', error);
      if (connected) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(flush, 10000);
      }
    } finally {
      active.delete(entry.operationId);
      showStatus();
    }
  }

  function flush() {
    showStatus();
    if (connected) entries().forEach(sync);
  }

  window.manualPayments = {
    setConnected(value) { connected = value; flush(); },
    has(id) { return entries().some(e => e.orderId === id); },
    record(order, method, amount, quantities) {
      if (!order || order.status !== 'pending' || !['kart','nakit'].includes(method)) return;
      try {
        if (!this.has(order.id)) {
          const now = new Date();
          const entry = { operationId: crypto.randomUUID(), orderId: order.id,
            orderTs: order.ts, expectedTotal: order.total, gross: order.grossTotal ?? order.total,
            amount, method, revision:order.billRevision || 0, quantities, paidTs: now.getTime(),
            paidTime: now.toLocaleTimeString('tr-TR', {hour:'2-digit',minute:'2-digit'}) };
          if (!tableBill.settle(order,entry)) {
            (window.showToast || window.toast)?.('Geçersiz ödeme. Tutarı ve hesabı kontrol edin.');
            return;
          }
          entry.usage=consumption.snapshot(order,quantities);
          localStorage.setItem(key(entry), JSON.stringify(entry));
        }
        flush();
      } catch (error) {
        alert('Ödeme kaydı telefona yazılamadı. Fişi saklayıp siparişi kontrol edin.');
      }
    }
  };
  window.addEventListener('storage', event => { if (event.key?.startsWith(prefix)) flush(); });
  window.addEventListener('DOMContentLoaded', showStatus);
})();
