// Each merge has one durable decision. A second phone can finish the same job
// after a disconnect. Only the selected order paths participate.
const orderMerge = (() => {
  const workers = new Map();
  const timers = new Map();
  const jobPath = id => FB_REF(FB_DB, 'activeMerges/' + id);
  const orderPath = id => FB_REF(FB_DB, 'orders/' + id.replace(/-/g, '_'));
  const owns = (order, id) => order?.status === 'merging' && order.mergeId === id;

  // A null first callback can mean the SDK cache is cold. Returning null
  // lets the server compare its current value and retry with fresh data.
  async function change(path, fn) {
    const result = await FB_TRANSACTION(path, value => {
      if (value === null) return null;
      const next = fn(value);
      // Verify even a no-op at the server. A stale local value cannot prove
      // that another worker already released this order.
      return next === undefined ? value : next;
    },
      {applyLocally:false});
    return result.snapshot.val();
  }

  function mergedBill(orders, destination) {
    const items = orders.flatMap(order => order.items);
    const portions = Object.assign({}, ...orders.map(order => order.portions));
    const net = orders.reduce((sum,order) => sum + tableBill.cents(order.total),0);
    const gross = tableBill.lineSum(items);
    return {items,portions,total:net/100,grossTotal:gross/100,discount:(gross-net)/100,
      masa:destination || null};
  }

  async function process(id, job) {
    if (job.phase === 'prepare') {
      const locked = await Promise.all(job.orders.map(expected => change(orderPath(expected.id), order => {
        if (!tableBill.current(order,expected)) return;
        return {...order,status:'merging',mergeId:id};
      })));
      const ready = locked.every(order => owns(order,id));
      const decision = ready ? {phase:'commit',bill:mergedBill(locked,job.destination)} : {phase:'abort'};
      job = await change(jobPath(id), current => current.phase === 'prepare' ? {...current,...decision} : undefined);
    }
    if (!job) return 'finished';
    const commit = job.phase === 'commit';
    if (!commit && job.phase !== 'abort') throw Error('Bilinmeyen birleştirme durumu');
    const finish = (expected, index) => change(orderPath(expected.id), order => {
      const owned = owns(order,id);
      // Fence a delayed reservation even when it arrives after cancellation.
      if (!owned && (commit || !tableBill.current(order,expected))) return;
      if (commit && index > 0) return null;
      const result = {...order,status:'pending',billRevision:(order.billRevision || 0)+1};
      delete result.mergeId;
      return commit ? {...result,...job.bill,masa:job.destination || null} : result;
    });
    // Release the payable merged bill only after the sources are closed.
    await Promise.all(job.orders.slice(1).map((order,i) => finish(order,i+1)));
    await finish(job.orders[0],0);
    // The bill is now usable. Removing its recovery record can finish separately.
    FB_REMOVE(jobPath(id)).catch(() => recover(id));
    return job.phase;
  }

  function run(id,job) {
    if (!workers.has(id)) {
      const work = process(id,job).finally(() => workers.delete(id));
      workers.set(id,work);
    }
    return workers.get(id);
  }

  function forget(id) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function recover(id) {
    if (timers.has(id)) return;
    timers.set(id,setTimeout(async () => {
      timers.delete(id);
      try {
        const job = (await FB_GET(jobPath(id))).val();
        if (job) await run(id,job);
      } catch { recover(id); }
    },8000));
  }

  async function start(batch,destination) {
    const id = crypto.randomUUID();
    const orders = batch.map(({id,ts,total,billRevision}) => ({
      id,total,billRevision:billRevision || 0,...(ts == null ? {} : {ts})
    }));
    const job = {phase:'prepare',orders,destination:destination || null};
    await FB_SET(jobPath(id),job);
    try { return await run(id,job); }
    catch { recover(id); return 'recovering'; }
  }
  return {start,recover,forget};
})();
