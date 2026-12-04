// Keep the initial load quiet, then apply one Firebase child event at a time.
function watchOrders(source, {onValue, onChildAdded, onChildChanged, onChildRemoved}, state) {
  let ready = false;
  const statuses = new Map();
  const normalize = o => ({...o, status: o.status || 'paid'});
  const error = err => console.error('orders:', err);

  function change(snapshot, removed) {
    if (!ready) return;
    const order = normalize(snapshot.val());
    const list = state.list();
    const previous = statuses.get(order.id);
    const index = list.findIndex(o => o.id === order.id);
    if (index >= 0) list.splice(index, 1);
    if (removed) {
      statuses.delete(order.id);
    } else {
      let lo = 0, hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if ((list[mid].ts || 0) >= (order.ts || 0)) lo = mid + 1;
        else hi = mid;
      }
      list.splice(lo, 0, order);
      statuses.set(order.id, order.status);
    }
    state.changed(order, removed, previous);
  }
  onChildAdded(source, snap => change(snap, false), error);
  onChildChanged(source, snap => change(snap, false), error);
  onChildRemoved(source, snap => change(snap, true), error);
  onValue(source, snap => {
    const list = Object.values(snap.val() || {}).map(normalize)
      .sort((a,b) => (b.ts || 0) - (a.ts || 0));
    for (const order of list) statuses.set(order.id, order.status);
    state.initial(list);
    ready = true;
  }, error, {onlyOnce:true});
}
