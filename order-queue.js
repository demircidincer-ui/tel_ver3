// Store the complete order before clearing the cart. Each tab shares this database.
const orderQueue = (() => {
  let database, connected = false, running = false, wake = false, retry;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('asina-orders-outbox') : null;

  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('asina-order-outbox', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('orders', { keyPath: 'creationId' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { database = null; reject(request.error); };
    });
    return database;
  }

  async function access(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('orders', mode);
      const request = action(tx.objectStore('orders'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error('Yerel kayıt tamamlanamadı'));
    });
  }

  const list = () => access('readonly', store => store.getAll());
  async function render() {
    const box = document.getElementById('queued-orders');
    const rows = await list();
    box.replaceChildren();
    for (const o of rows.sort((a,b) => a.ts - b.ts)) {
      const row = document.createElement('p');
      row.textContent = [o.time, o.masa, fmt(o.total), o.issue || 'Gönderim bekliyor'].filter(Boolean).join(' · ');
      box.append(row);
    }
    box.hidden = !rows.length;
    window.pendingOrders = rows;
    window.updatePendingBackup?.();
  }
  function refresh() {
    render().catch(console.error);
    channel?.postMessage('changed');
  }

  // Concurrent tabs may reserve different counter values. Only the first stored
  // number is used, and no tab writes remotely before this transaction commits.
  function assignId(operation, candidate) {
    return access('readwrite', store => {
      const read = store.get(operation);
      read.onsuccess = () => {
        if (read.result && !read.result.id) {
          read.result.id = candidate;
          store.put(read.result);
        }
      };
      return read;
    });
  }

  async function deliver(entry) {
    const order = entry.id ? entry : await assignId(entry.creationId, await nextOrderId());
    if (!order) return;
    const path = FB_REF(FB_DB, 'orders/' + order.id.replace(/-/g, '_'));
    const result = await FB_TRANSACTION(path, current => current === null ? order : undefined,
      { applyLocally: false });
    if (!result.committed && result.snapshot.val()?.creationId !== order.creationId) {
      await access('readwrite', store => store.put({...order, issue:'Numara çakışması · sipariş gönderilmedi, kontrol edin'}));
    } else {
      await access('readwrite', store => store.delete(order.creationId));
      showToast('✓ ' + order.id + ' · Sipariş gönderildi');
    }
    refresh();
  }

  async function flush() {
    if (!connected) return;
    if (running) { wake = true; return; }
    running = true;
    clearTimeout(retry);
    let failed = false;
    try {
      do {
        wake = false;
        for (const order of (await list()).sort((a,b) => a.ts - b.ts)) {
          if (!connected) break;
          if (!order.issue) {
            try { await deliver(order); }
            catch (err) { console.warn('Sipariş gönderimi bekliyor', err); failed = true; }
          }
        }
      } while (wake && connected);
    } catch (err) { failed = true; console.warn('Sipariş kuyruğu okunamadı', err); }
    finally {
      running = false;
      if (failed && connected) retry = setTimeout(flush, 10000);
    }
  }

  if (channel) channel.onmessage = () => { render().catch(console.error); flush(); };
  window.addEventListener('DOMContentLoaded', () => render().catch(console.error));
  return {
    async add(order) {
      await access('readwrite', store => store.add(order));
      refresh();
      flush();
    },
    setConnected(value) { connected = value; if (value) flush(); }
  };
})();
