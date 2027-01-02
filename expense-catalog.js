const expenseCatalog = (() => {
  const capitalizeName = value => value.replace(/(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu,
    letter => letter.toLocaleUpperCase('tr-TR'));

  function formatNameInput(event) {
    const input = event.target;
    if (event.isComposing || !input.matches?.('input[data-personalized-name]')) return;
    const value = input.value;
    const capitalized = capitalizeName(value);
    if (value === capitalized) return;
    const {selectionStart, selectionEnd, selectionDirection} = input;
    input.value = capitalized;
    if (selectionStart !== null) {
      input.setSelectionRange(capitalizeName(value.slice(0,selectionStart)).length,
        capitalizeName(value.slice(0,selectionEnd)).length, selectionDirection);
    }
  }

  document.addEventListener('input', formatNameInput);
  document.addEventListener('compositionend', formatNameInput);

  const byId = id => document.getElementById(id);
  const active = records => Object.entries(records || {}).filter(([, entry]) => !entry.archived);
  const units = new Map([
    ['adet', {label:'Adet', price:'Adet', whole:true}],
    ['g',{label:'g'}],['ml',{label:'ml'}],['paket',{label:'Paket'}],['koli',{label:'Koli'}],
    ['kg', {label:'Kg', price:'Kg', whole:false}],
    ['litre', {label:'Litre', price:'Litre', whole:false}],
    ['sise_50', {label:'50’lik Şişe', price:'Şişe', whole:true}],
    ['sise_70', {label:'70’lik Şişe', price:'Şişe', whole:true}],
    ['sise_75', {label:'75’lik Şişe', price:'Şişe', whole:true}],
    ['sise_100', {label:'100’lük Şişe', price:'Şişe', whole:true}],
    ['sise_150', {label:'150’lik Şişe', price:'Şişe', whole:true}]
  ]);
  const unitLabel = unit => units.get(unit)?.label || unit || '';
  const turkishOrder = new Intl.Collator('tr-TR', {sensitivity:'base'});
  const byName = ([, a], [, b]) => turkishOrder.compare(a.name,b.name);
  const money = value => Number(value).toLocaleString('tr-TR', {style:'currency', currency:'TRY'});
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
  const notify = message => (window.showToast || window.toast)(message);
  const standardCategories = {
    standard_ingredients:'Hammadde',
    standard_consumables:'Sarf Malzeme',
    standard_operating:'İşletme Gideri',
    standard_equipment:'Ekipman',
    standard_other:'Diğer'
  };
  const categoryNameKey = name => (name || '').trim().toLocaleLowerCase('tr-TR');
  const otherKey = categoryNameKey('Diğer');
  let catalog = null,base;
  function restore(list){
    if(!base)return;
    catalog=structuredClone(base);
    const known=new Set(Object.values(base).flatMap(g=>Object.values(g.products||{}).map(r=>consumption.idFor(r.name))));
    // Bir ürünün farklı ölçüleri birbirine çevrilmeden ayrı izlenir.
    const measureKey=r=>consumption.idFor(r.name)+'_'+purchases.measure(r.unit,1).unit;
    const seen=new Set(products().map(measureKey));
    for(const r of list){
      if(r.name&&known.has(consumption.idFor(r.name))&&!seen.has(measureKey(r))){
        const match=products().find(x=>consumption.idFor(x.name)===consumption.idFor(r.name));
        if(match&&isMaterial(catalog[match.category],r.name)){
          catalog[match.category].products[measureKey(r)]={name:r.name,unit:r.unit==='L'?'litre':r.unit,virtual:true};
          seen.add(measureKey(r));
        }
      }
      if(!r.name||known.has(consumption.idFor(r.name)))continue;
      const name=r.category||'Diğer';
      const key=groups().find(([,g])=>categoryNameKey(g.name)===categoryNameKey(name))?.[0]||consumption.idFor(name);
      const g=catalog[key]??={name};
      if(g.archived)continue;
      const unit=({L:'litre'})[r.unit]||r.unit||'adet';
      (g.products??={})[consumption.idFor(r.name)]={name:r.name,unit,virtual:true};
      known.add(consumption.idFor(r.name));seen.add(measureKey(r));
    }
    render();
  }
  let adminCategoryId;
  let categoryId;
  let draft;
  let editing;

  function node(tag, value, className) {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function button(label, action, className = 'ec-button') {
    const element = node('button', label, className);
    element.type = 'button';
    element.onclick = action;
    return element;
  }

  function withStandardCategories(saved) {
    const combined = Object.fromEntries(Object.entries(standardCategories).map(([defaultId,name]) => {
      const existing = Object.entries(saved).filter(([, group]) =>
        group.standardKey === defaultId || (!group.standardKey && categoryNameKey(group.name) === categoryNameKey(name)));
      const [id, group] = existing.find(([, entry]) => entry.standardKey === defaultId) ||
        (saved[defaultId] ? [defaultId,saved[defaultId]] : existing.find(([, entry]) => !entry.archived) || existing[0] || [defaultId,undefined]);
      return [id,{...group,name:group?.name || name,standardKey:defaultId,archived:!!group?.archived}];
    }));
    return {...saved,...combined};
  }

  function unitAllowed(id, category) {
    return units.has(id) && (!id.startsWith('sise_') || categoryNameKey(category?.name) === 'alkol');
  }

  function renderUnits(select, category, selected = 'adet') {
    const options = [...units].filter(([id]) => unitAllowed(id,category))
      .map(([id,unit]) => new Option(unit.label,id));
    if (!unitAllowed(selected,category)) options.unshift(new Option('Birim seç',''));
    select.replaceChildren(...options);
    select.value = unitAllowed(selected,category) ? selected : '';
  }

  function connect(db, ref, onValue) {
    onValue(ref(db, 'expenseCatalog'), snapshot => {
      catalog = base = withStandardCategories(snapshot.val() || {});
      window.dispatchEvent(new Event('stock-catalog-ready'));
      render();
      renderAdmin();
    }, () => {
      for (const id of ['ec-categories', 'ec-admin-categories']) {
        if (byId(id)) byId(id).textContent = 'Gider kataloğu yüklenemedi.';
      }
    });
  }

  function render() {
    const categories = byId('ec-categories');
    if (!categories || !catalog) return;
    const items = byId('ec-products');
    const entries = active(catalog).sort((a,b) =>
      Number(categoryNameKey(a[1].name) === otherKey) - Number(categoryNameKey(b[1].name) === otherKey) || byName(a,b));
    if (!entries.some(([id]) => id === categoryId)) categoryId = entries[0]?.[0];
    categories.replaceChildren(...entries.map(([id, category]) => {
      const tab = button(category.name, () => { categoryId = id; render(); }, 'cat-chip');
      tab.classList.toggle('active', id === categoryId);
      tab.setAttribute('aria-pressed', String(id === categoryId));
      return tab;
    }));
    const category = catalog[categoryId];
    byId('ec-category-title').textContent = category?.name || '';
    if (!category) {
      items.replaceChildren(node('p', 'Gider kategorisi yok. Yönetici → Stok Menüsü’nden ekleyebilirsin.'));
      return;
    }
    const products = active(category.products).sort(byName);
    items.replaceChildren(
      ...products.map(([id, product]) =>
        tile(categoryId,id,product)),
      button('Diğer', () => openEntry(categoryId), 'ec-button ec-product ec-product-other')
    );
  }

  const isMaterial=(g,name='')=>!/^(kira|elektrik|personel|maaş|su faturası|doğalgaz|internet)( |$)/.test(categoryNameKey(name))&&!['standard_operating','standard_equipment'].includes(g.standardKey)&&!['kira','personel','faturalar'].includes(categoryNameKey(g.name));
  const groups=()=>active(catalog).sort(byName);
  const products=()=>groups().flatMap(([category,g])=>active(g.products).map(([pid,r])=>({...r,pid,category})));
  const amount=r=>purchases.quantity(r.name,r.unit);
  const fmt=n=>Number(n).toLocaleString('tr-TR',{maximumFractionDigits:6});
  function tile(category,id,r){
    const b=button(r.name,()=>openEntry(category,id),'ec-button ec-product');
    if(isMaterial(catalog[category],r.name)){
      const n=amount(r);
      const badge=node('small',n==null?'…':fmt(n)+' '+unitLabel(r.unit||'adet'),'qty');
      badge.dataset.level=n==null?'':!n?'empty':n<=(r.minimum??1)?'low':'ok';
      b.append(badge);
    }
    return b;
  }
  function selectGroup(select,id,materialOnly=false){
    select.replaceChildren(...groups().filter(([,g])=>!materialOnly||isMaterial(g)).map(([k,g])=>new Option(g.name,k)));
    if(id)select.value=id;
    else if(materialOnly)select.add(new Option('Kategori seç','',true,true),0);
  }
  function fields(){
    const group=catalog[byId('ec-group').value];
    const stock=!group||isMaterial(group,byId('ec-new-product').value);
    byId('ec-current-label').hidden=!stock;
    byId('ec-current').disabled=!stock;
    byId('ec-quantity').required=false;
    if(!draft.product)renderUnits(byId('ec-unit'),group,byId('ec-unit').value||'adet');
    entryTotal();
  }
  function openEntry(category,product,after,name='',unit='adet'){
    if(!purchases.balances()){notify('Stok bilgileri yükleniyor. Tekrar deneyin.');return;}
    const r=catalog[category]?.products?.[product];
    const form=byId('ec-entry-form');
    form.reset();
    draft={product,after,initial:r?amount(r):0,key:crypto.randomUUID()};
    byId('ec-entry-title').textContent=r?.name||'Yeni ürün';
    byId('ec-new-product').value=r?.name||name;
    byId('ec-new-product').disabled=!!r;
    byId('ec-new-product-label').hidden=!!r;
    selectGroup(byId('ec-group'),category,!!after);
    byId('ec-group').parentElement.hidden=!!r;
    byId('ec-unit').parentElement.hidden=!!r;
    byId('ec-entry-close').hidden=!!r;
    byId('ec-entry').oncancel=e=>{if(r||byId('ec-entry-fields').disabled)e.preventDefault();};
    renderUnits(byId('ec-unit'),catalog[byId('ec-group').value],r?.unit||unit);
    byId('ec-current').value=draft.initial;
    byId('ec-entry-status').textContent='';
    fields();
    byId('ec-entry').showModal();
  }
  function entryTotal(){
    const qty=+byId('ec-quantity').value,total=+byId('ec-price').value;
    const u=unitLabel(byId('ec-unit').value);
    byId('ec-current-unit').textContent=byId('ec-incoming-unit').textContent='('+u+')';
    byId('ec-total').textContent=(byId('ec-current').disabled?'':'Yeni stok '+fmt(+byId('ec-current').value+qty)+' '+u)+
      (qty?' · '+money(total/qty)+' / '+u:'');
  }
  function append(patch,{category,name,unit,quantity,total,current,initial,pid,key},ts){
    const group=catalog[category];
    if(!group||!name||!unitAllowed(unit,group))throw Error('Ürün, kategori ve birimi kontrol edin.');
    if(!base[category])patch['expenseCatalog/'+category+'/name']=group.name;
    if(!pid){
      if(products().some(r=>consumption.idFor(r.name)===consumption.idFor(name)))throw Error(name+' zaten kayıtlı. Listeden seçin.');
      pid=consumption.idFor(name);
      patch['expenseCatalog/'+category+'/products/'+pid]={name,unit};
    }
    const trackStock=isMaterial(group,name);
    const date=todayStr();
    if(trackStock&&units.get(unit).whole&&unit==='adet'&&!Number.isInteger(current))throw Error('Adet tam sayı olmalı.');
    if(trackStock&&current!==initial){
      if(purchases.quantity(name,unit)!==initial)throw Error('Stok değişti. Güncel miktarı kontrol edin.');
      const m=purchases.measure(unit,current);
      patch['stockReceipts/'+key]={kind:'Sayım',ts,date,counted:m.qty,cents:0,rows:[{name,unit:m.unit,qty:0,cents:0}]};
    }
    if(quantity||total){
      if(!(quantity>0&&total>0)||units.get(unit).whole&&!Number.isInteger(quantity))throw Error('Miktarı ve toplam tutarı kontrol edin.');
      patch['expenses/'+key]={id:key,categoryId:category,category:group.name,productId:pid,product:name,
        quantity,unit,unitPrice:total/quantity,amount:total,date,time:new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'}),ts:ts+1,trackStock};
    }
  }
  async function save(event){
    event.preventDefault();
    const fieldset=byId('ec-entry-fields');
    if(fieldset.disabled)return;
    const name=byId('ec-new-product').value.trim(),unit=byId('ec-unit').value;
    const category=byId('ec-group').value;
    const current=+byId('ec-current').value,quantity=+byId('ec-quantity').value,total=+byId('ec-price').value;
    const status=byId('ec-entry-status');
    try{
      const patch={};
      if(draft.product&&current===draft.initial&&!quantity&&!total){byId('ec-entry').close();return;}
      if(draft.product&&current!==draft.initial&&purchases.quantity(name,unit)!==draft.initial){
        draft.initial=purchases.quantity(name,unit);
        byId('ec-current').value=draft.initial;
        entryTotal();throw Error('Stok değişti. Güncel miktarı kontrol edin.');
      }
      append(patch,{...draft,pid:draft.product,category,name,unit,current,quantity,total},Date.now());
      fieldset.disabled=byId('ec-entry-close').disabled=true;
      status.textContent='Kaydediliyor…';
      await FB_UPDATE(FB_REF(FB_DB),patch);
      byId('ec-entry').close();
      draft.after?.(name,consumption.idFor(name));
    }catch(e){status.textContent=e.message;}
    finally{fieldset.disabled=byId('ec-entry-close').disabled=false;}
  }
  function periodStart(period, now = new Date()) {
    const start = new Date(now);
    if (period === 'day') return localDateStr(start);
    if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    else if (period === 'month') start.setDate(1);
    else start.setMonth(0, 1);
    return localDateStr(start);
  }

  function categoryKey(record) {
    if (record.categoryId) return record.categoryId;
    const matches = Object.entries(catalog || {}).filter(([, group]) =>
      group.name === record.category || standardCategories[group.standardKey] === record.category);
    return matches.length === 1 ? matches[0][0] : record.category || '';
  }

  function syncHistoryCategories() {
    const select = byId('exp-filter-cat');
    const old = select.value;
    const names = new Set((window._expenses || []).map(record => record.category).filter(Boolean));
    select.replaceChildren(new Option('Tüm kategoriler',''), ...[...names]
      .sort((a,b) => a.localeCompare(b,'tr')).map(name => new Option(name,name)));
    if (names.has(old)) select.value = old;
    return select.value;
  }

  function summarize(records, from, to, mode, category = '') {
    const groups = new Map();
    for (const record of records) {
      if (!record.date || record.date < from || record.date > to) continue;
      const groupKey = categoryKey(record);
      if (category && groupKey !== category) continue;
      const cents = Math.round(Number(record.amount) * 100);
      if (!Number.isSafeInteger(cents) || cents <= 0) continue;
      const name = mode === 'category' ? record.category || 'Kategorisiz' :
        record.product ? record.product + ' · ' + record.category : 'Ürün belirtilmemiş · ' + (record.category || 'Kategorisiz');
      const key = mode === 'category' ? groupKey :
        JSON.stringify([groupKey, record.productId || record.product || null]);
      const previous = groups.get(key);
      const ts = Number(record.ts) || 0;
      groups.set(key, {
        name: !previous || ts >= previous.ts ? name : previous.name,
        ts: Math.max(ts, previous?.ts || 0), cents: cents + (previous?.cents || 0)
      });
    }
    return [...groups.values()].sort((a,b) => b.cents - a.cents);
  }

  const colors = ['#173d40','#a56546','#55778a','#957536','#657b4c','#7d547d','#46656d','#a24f63'];

  function stats() {
    const dialog = byId('ec-stats');
    if (!dialog?.open) return;
    const from = periodStart(byId('ec-period').value);
    const to = todayStr();
    const mode = byId('ec-mode').value;
    const records = (window._expenses || []).filter(record => record.date >= from && record.date <= to);
    const filter = byId('ec-chart-category');
    const selected = filter.value;
    const names = new Map();
    for (const record of records) {
      const key = categoryKey(record);
      if (key && !names.has(key)) names.set(key, record.category);
    }
    filter.replaceChildren(new Option('Tüm kategoriler', ''), ...[...names].map(([id,name]) => new Option(name,id)));
    if (names.has(selected)) filter.value = selected;
    filter.hidden = mode !== 'product';
    const rows = summarize(records,from,to,mode,filter.hidden ? '' : filter.value);
    const total = rows.reduce((sum,row) => sum + row.cents,0);
    const chart = byId('ec-pie');
    const legend = byId('ec-legend');
    byId('ec-stats-total').textContent = total ? 'Toplam ' + money(total / 100) : 'Bu dönemde gider kaydı yok.';
    stockView.report(from,to);
    chart.hidden = !total;
    legend.replaceChildren();
    if (!total) return;
    let previous = 0;
    const segments = rows.map((row,index) => {
      const color = colors[index % colors.length];
      const start = previous;
      previous += row.cents;
      const percent = row.cents / total * 100;
      const line = node('li','');
      const swatch = node('span','','ec-swatch');
      swatch.style.backgroundColor = color;
      line.append(swatch,node('span',row.name),node('strong',money(row.cents / 100) + ' · %' + percent.toLocaleString('tr-TR',{maximumFractionDigits:1})));
      legend.append(line);
      return color + ' ' + start / total * 100 + '% ' + previous / total * 100 + '%';
    });
    chart.style.background = 'conic-gradient(' + segments.join(',') + ')';
  }

  function openStats() {
    byId('ec-stats').showModal();
    stats();
  }

  async function writeAdmin(path, value, field, write = window.FB_SET) {
    const status = byId('ec-admin-status');
    status.textContent = 'Kaydediliyor…';
    try {
      await write(window.FB_REF(window.FB_DB,'expenseCatalog/' + path),value);
      if (field && field.value.trim() === value.name) field.value = '';
      status.textContent = 'Kaydedildi.';
      return true;
    } catch {
      status.textContent = 'Katalog kaydedilemedi. Tekrar deneyebilirsin.';
      return false;
    }
  }

  async function addCategory(event) {
    event.preventDefault();
    const field = event.currentTarget.elements.category;
    const name = capitalizeName(field.value.trim());
    if (!catalog || !name || field.disabled) return;
    if (active(catalog).some(([, item]) => item.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) {
      byId('ec-admin-status').textContent = 'Bu kategori katalogda var.';
      return;
    }
    const key = window.FB_PUSH(window.FB_REF(window.FB_DB,'expenseCatalog')).key;
    field.disabled = true;
    try { await writeAdmin(key,{name},field); }
    finally { field.disabled = false; }
  }

  function renderAdmin() {
    const list = byId('ec-admin-list');
    if (!list || !catalog) return;
    const categories = active(catalog).sort(byName);
    if (!categories.some(([id]) => id === adminCategoryId)) adminCategoryId = categories[0]?.[0];
    byId('ec-admin-categories').replaceChildren(...categories.map(([id,group]) => {
      const tab = button(group.name, () => { adminCategoryId = id; renderAdmin(); }, 'btn');
      tab.setAttribute('aria-pressed', String(id === adminCategoryId));
      return tab;
    }));
    const group = catalog[adminCategoryId];
    byId('ec-admin-selected').textContent = group?.name || '';
    list.replaceChildren();
    byId('ec-admin-product-form').hidden = !group;
    byId('ec-edit-category').hidden = !group;
    byId('ec-remove-category').hidden = !group;
    if (!group) {
      list.textContent = 'Ürün eklemek için önce bir gider kategorisi oluştur.';
      return;
    }
    const addUnit = byId('ec-admin-add-unit');
    renderUnits(addUnit,group,unitAllowed(addUnit.value,group) ? addUnit.value : 'adet');
    const groupId = adminCategoryId;
    for (const [id,item] of active(group.products).sort(byName)) {
      const row = node('li','');
      const remove = button('Kaldır', () => {
        if (confirm(item.name + ' katalogdan kaldırılsın mı?')) writeAdmin(groupId + '/products/' + id + '/archived',true);
      }, 'btn btn-d btn-sm');
      const controls = node('div','','ec-admin-item-actions');
      controls.append(button('Düzenle', () => openEditor(groupId,id), 'btn btn-sm'),remove);
      row.append(node('span',item.name + ' · ' + unitLabel(item.unit)),controls);
      list.append(row);
    }
    if (!list.children.length) list.append(node('li','Bu kategoride ürün yok.'));
  }

  function removeCategory() {
    const id = adminCategoryId;
    const group = catalog?.[id];
    if (!group || group.archived || !confirm(group.name + ' ve ürünleri katalogdan kaldırılsın mı?')) return;
    const change = {archived:true};
    if (group.standardKey) {
      change.standardKey = group.standardKey;
      change.name = group.name;
    }
    writeAdmin(id,change,null,window.FB_UPDATE);
  }

  async function addProduct(event) {
    event.preventDefault();
    const id = adminCategoryId;
    const field = event.currentTarget.elements.product;
    const name = capitalizeName(field.value.trim());
    const category = catalog?.[id];
    if (!category || category.archived || !name || field.disabled) return;
    if (categoryNameKey(name) === otherKey) {
      byId('ec-admin-status').textContent = 'Diğer kutusu her kategoride hazır.';
      return;
    }
    if (active(category.products).some(([, item]) => categoryNameKey(item.name) === categoryNameKey(name))) {
      byId('ec-admin-status').textContent = 'Bu ürün kategoride var.';
      return;
    }
    const unit = event.currentTarget.elements.unit.value;
    if (!unitAllowed(unit,category)) {
      byId('ec-admin-status').textContent = 'Bu kategori için geçerli bir birim seç.';
      return;
    }
    const path = id + '/products/';
    const key = window.FB_PUSH(window.FB_REF(window.FB_DB,'expenseCatalog/' + path)).key;
    field.disabled = true;
    try {
      const product = {name,unit};
      const saved = await writeAdmin(id,{['products/' + key]:product},null,window.FB_UPDATE);
      if (saved && field.value.trim() === name) field.value = '';
    }
    finally { field.disabled = false; }
  }

  function openEditor(category, product) {
    const group = catalog?.[category];
    const item = product ? group?.products?.[product] : group;
    if (!item || item.archived || group.archived) return;
    editing = {category, product};
    byId('ec-admin-editor-title').textContent = product ? 'Ürünü düzenle' : 'Kategori adını düzenle';
    byId('ec-editor-name').value = item.name;
    byId('ec-editor-name').maxLength = product ? 100 : 80;
    const unitSelect = byId('ec-editor-unit');
    unitSelect.disabled = !product;
    renderUnits(unitSelect,group,item.unit || 'adet');
    byId('ec-editor-unit-label').hidden = !product;
    byId('ec-editor-status').textContent = '';
    byId('ec-admin-editor').showModal();
  }

  function editCategory() {
    openEditor(adminCategoryId);
  }

  async function saveEdit(event) {
    event.preventDefault();
    const fields = byId('ec-editor-fields');
    if (fields.disabled || !editing) return;
    const {category, product} = editing;
    const group = catalog?.[category];
    const item = product ? group?.products?.[product] : group;
    const name = capitalizeName(byId('ec-editor-name').value.trim());
    const normalized = categoryNameKey(name);
    const status = byId('ec-editor-status');
    if (!item || item.archived || group.archived) {
      status.textContent = 'Bu kayıt katalogdan kaldırıldı.';
      return;
    }
    if (!normalized || (product && normalized === otherKey)) {
      status.textContent = 'Farklı bir ad gir.';
      return;
    }
    const entries = active(product ? group.products : catalog);
    if (entries.some(([id,entry]) => id !== (product || category) && categoryNameKey(entry.name) === normalized)) {
      status.textContent = 'Bu ad zaten kullanılıyor.';
      return;
    }
    const path = product ? category + '/products/' + product : category;
    const change = {name};
    if (product) {
      const unit = byId('ec-editor-unit').value;
      if (!unitAllowed(unit,group)) {
        status.textContent = 'Bu kategori için geçerli bir birim seç.';
        return;
      }
      change.unit = unit;
    } else if (group.standardKey) change.standardKey = group.standardKey;
    fields.disabled = true;
    status.textContent = 'Kaydediliyor…';
    try {
      await window.FB_UPDATE(window.FB_REF(window.FB_DB,'expenseCatalog/' + path),change);
      byId('ec-admin-editor').close();
    } catch {
      status.textContent = 'Değişiklik kaydedilemedi. Tekrar deneyebilirsin.';
    } finally {
      fields.disabled = false;
    }
  }

  return {restore,openEntry,fields,products,groups,isMaterial,selectGroup,append,amount,unitLabel,capitalizeName,connect,render,entryTotal,save,openStats,stats,addCategory,renderAdmin,removeCategory,addProduct,editCategory,saveEdit,syncHistoryCategories,escape};
})();
