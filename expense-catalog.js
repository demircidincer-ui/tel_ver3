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
  // Yalnızca giriş kataloğunu süz. Eski gider belgelerini yeniden sınıflandırma.
  const stockKey = name => categoryNameKey(name).normalize('NFD')
    .replace(/\p{M}/gu,'').replaceAll('ı','i').replace(/[^a-z0-9]+/g,' ').trim();
  const stockGroup = /^(?:ham ?madde(?:ler)?|sarf(?: malzeme(?:leri)?)?|meyve(?:ler)?|meyve sebze|sebze meyve|sebzeler|sut urunleri|sut ve sut urunleri|icecek(?:ler)?|ambalaj(?: malzemeleri)?|manav|gida|alkol|kuruyemis|bakliyat|baharat|suruplar|stok alimi)(?: alimi| giderleri)?$/;
  const material = /^(?:.* )?(sut|sutler|meyve|meyveler|sebze|kahve|kahveler|kahve cekirdegi|espresso|dondurma|kulah|surup|soda|maden suyu|karton bardak|kagit bardak|plastik bardak|pipet|pecete|limon|cilek|portakal|muz|elma|avokado|ananas|mango|kivi|karpuz|kavun|nane|seftali|frambuaz|yaban mersini|suyu|matcha|cay|seker|un|krema|yogurt|tereyagi|yumurta|cikolata|kakao|kola|buz|sut tozu|bal|fistik|findik)(?: \d+(?: \d+)? ?(?:kg|g|gr|l|lt|ml|adet))?$/;
  const stockNames = new Set();
  const stockHint = 'Bu malzemeyi Stok → Stok girişi bölümünden ekleyin.';
  function isStock(name){
    const k=stockKey(name);
    return material.test(k)||stockGroup.test(k)||stockNames.has(k);
  }
  function splitCatalog(groups) {
    const materials = new Map();
    const entries=[];
    const result = {};
    stockNames.clear();
    for(const [id,group] of active(groups)){
      const stock=['standard_ingredients','standard_consumables'].includes(group.standardKey)
        || isStock(group.name);
      const products={...group.products};
      for(const [pid,item] of active(group.products)){
        if(stock||isStock(item.name)){
          materials.set(stockKey(item.name),item.name);
          entries.push({name:item.name,unit:({kg:"kg",litre:"L",adet:"adet"})[item.unit],category:stock?group.name:null});
          delete products[pid];
        }
      }
      if(!stock)result[id]={...group,products};
    }
    for(const k of materials.keys())stockNames.add(k);
    // Karışık kategorilerde aynı adda kayıtlar varsa onlar da stokta kalır.
    for(const group of Object.values(result)){
      for(const [pid,item] of active(group.products)){
        if(stockNames.has(stockKey(item.name)))delete group.products[pid];
      }
    }
    window.stockCatalogEntries=entries;
    window.stockCatalogNames=[...new Set(['Süt','Kahve','Meyve','Külah','Şurup','Karton bardak',...materials.values()])];
    window.dispatchEvent(new Event('stock-catalog-ready'));
    return result;
  }
  let catalog = null;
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
      catalog = splitCatalog(withStandardCategories(snapshot.val() || {}));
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
      items.replaceChildren(node('p', 'Gider kategorisi yok. Yönetici → Gider Menüsü’nden ekleyebilirsin.'));
      return;
    }
    const products = active(category.products).sort(byName);
    items.replaceChildren(
      ...products.map(([id, product]) =>
        button(product.name, () => openEntry(categoryId,id), 'ec-button ec-product')),
      button('Diğer', () => openEntry(categoryId), 'ec-button ec-product ec-product-other')
    );
  }

  function openEntry(category, product) {
    const entry = catalog[category].products?.[product];
    draft = {category, product, key:window.FB_PUSH(window.FB_REF(window.FB_DB, 'expenses')).key};
    byId('ec-entry-form').reset();
    byId('ec-entry-title').textContent = entry?.name || 'Diğer · ' + catalog[category].name;
    const name = byId('ec-new-product');
    name.disabled = !!entry;
    name.required = !entry;
    byId('ec-new-product-label').hidden = !!entry;
    renderUnits(byId('ec-unit'),catalog[category],entry?.unit || 'adet');
    byId('ec-entry-status').textContent = '';
    entryTotal();
    byId('ec-entry').showModal();
    if (!entry) name.focus();
  }

  function entryTotal() {
    const quantity = byId('ec-quantity').valueAsNumber;
    const unitPrice = byId('ec-price').valueAsNumber;
    const unit = byId('ec-unit').value;
    const rounded = Math.round(quantity * Math.round(unitPrice * 100));
    byId('ec-total').textContent = Number.isFinite(rounded) ? money(rounded / 100) : money(0);
    const unitInfo = units.get(unit) || units.get('adet');
    const quantityInput = byId('ec-quantity');
    quantityInput.min = unitInfo.whole ? '1' : '0.001';
    quantityInput.step = unitInfo.whole ? '1' : '0.001';
    byId('ec-price-label').textContent = unitInfo.price + ' fiyatı (₺)';
    return rounded;
  }

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = byId('ec-entry-fields');
    if (fields.disabled || !draft) return;
    const {category, product, key} = draft;
    const group = catalog?.[category];
    const item = group?.products?.[product];
    const quantity = byId('ec-quantity').valueAsNumber;
    const unitPrice = byId('ec-price').valueAsNumber;
    const unit = byId('ec-unit').value;
    const cents = entryTotal();
    const status = byId('ec-entry-status');
    if (!group || group.archived || (product && (!item || item.archived))) {
      status.textContent = 'Bu ürün katalogdan kaldırıldı.';
      return;
    }
    if (!unitAllowed(unit,group)) {
      status.textContent = 'Bu kategori için geçerli bir birim seç.';
      return;
    }
    if (units.get(unit).whole && !Number.isInteger(quantity)) {
      status.textContent = 'Seçilen birim için tam sayı gir.';
      return;
    }
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      status.textContent = 'Geçerli bir miktar ve fiyat gir.';
      return;
    }
    const typedName = capitalizeName(byId('ec-new-product').value.trim().replace(/\s+/g,' '));
    if (isStock(item?.name || typedName)) {
      status.textContent = stockHint;
      return;
    }
    let productId = product;
    let productName = item?.name;
    let newProduct;
    if (!product) {
      const normalized = categoryNameKey(typedName);
      if (!normalized || normalized === otherKey || typedName.length > 100) {
        status.textContent = 'Gider kalemi için bir ürün adı gir.';
        return;
      }
      const existing = active(group.products).find(([, entry]) => categoryNameKey(entry.name) === normalized);
      const stableId = 'other_' + Array.from(normalized, char => char.codePointAt(0).toString(36)).join('_');
      [productId, newProduct] = existing || [stableId,{name:typedName,unit}];
      if (!existing && group.products?.[productId] && categoryNameKey(group.products[productId].name) !== normalized) {
        productId = window.FB_PUSH(window.FB_REF(window.FB_DB,'expenseCatalog/' + category + '/products')).key;
      }
      productName = newProduct.name;
      if (existing) newProduct = undefined;
    }
    const now = new Date();
    fields.disabled = true;
    byId('ec-entry-close').disabled = true;
    status.textContent = 'Kaydediliyor…';
    try {
      const expense = {
        id:key, categoryId:category, productId, category:group.name, product:productName,
        quantity, unit, unitPrice, amount:cents / 100, note:form.elements.note.value.trim(),
        date:todayStr(), time:now.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'}), ts:now.getTime()
      };
      if (newProduct) {
        await window.FB_UPDATE(window.FB_REF(window.FB_DB), {
          ['expenses/' + key]:expense,
          ['expenseCatalog/' + category + '/products/' + productId]:newProduct
        });
      } else {
        await window.FB_SET(window.FB_REF(window.FB_DB, 'expenses/' + key),expense);
      }
      byId('ec-entry').close();
      notify('Gider eklendi · ' + money(cents / 100));
    } catch {
      status.textContent = 'Gider kaydedilemedi. Tekrar deneyebilirsin.';
    } finally {
      fields.disabled = false;
      byId('ec-entry-close').disabled = false;
    }
  }

  function periodStart(period, now = new Date()) {
    const start = new Date(now);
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
    if (isStock(name)) { byId('ec-admin-status').textContent=stockHint; return; }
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
    if (isStock(name)) { byId('ec-admin-status').textContent=stockHint; return; }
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
    if (isStock(name)) { status.textContent=stockHint; return; }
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

  return {unitLabel,capitalizeName,connect,render,entryTotal,save,openStats,stats,addCategory,renderAdmin,removeCategory,addProduct,editCategory,saveEdit,syncHistoryCategories,escape};
})();
