from playwright.sync_api import sync_playwright
import os, json
from pathlib import Path
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    p=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:print(e) or errors.append(e.stack[:240]))
    p.route('https://**/*',lambda r:r.abort())
    url='http://127.0.0.1:4173/'
    root='http://127.0.0.1:9000/.json?ns=demo-asina-test-default-rtdb'
    old={'menu':{'id_1':{'name':'Test Salep'}},'settings':{'iceSpk':16},'tables':{'old':'Örnek'}}
    assert p.request.put(root,data=old).ok
    p.goto(url)
    p.locator('#device-name-input').fill('Test Telefon')
    p.locator('.device-btn').click()
    assert p.evaluate('FB_DB.app.options.projectId')=='demo-asina-test'
    p.locator('.cat-chip[data-cat="Tazeler"]').click()
    p.get_by_text('Portakal suyu',exact=True).first.click()
    p.locator('#cart-review-btn').click()
    assert p.locator('#sc-gross').inner_text()=='200 ₺'
    catalog=json.loads(Path('staging/catalog.json').read_text())
    db=p.request.get(root).json()
    assert db['menu']==catalog['menu'] and db['tables']==catalog['tables']
    assert db['settings']==dict(catalog['settings'],iceSpk=16)
    assert db['catalogImport']['v1']['previous']['menu']==old['menu']
    assert p.evaluate('getActiveMenu().length')==75
    p.evaluate("setSeason('kış')")
    assert p.evaluate('getActiveMenu().length')==37
    p.evaluate("setSeason('yaz')")
    print('95 ürün, 13 masa, mevsimler ve eski menü yedeği OK')
    assert p.locator('#staff-name').inner_text()=='Test Telefon'
    assert p.evaluate("Math.abs(document.querySelector('#staff-name').getBoundingClientRect().width-innerWidth)<2")
    before = p.evaluate("window._orders?.length || 0")
    p.locator('#sc-masa-list button').first.click()
    p.locator('#sc-send-btn').click()
    def wait(expr):
        for _ in range(80):
            if p.evaluate(expr): return
            p.wait_for_timeout(100)
        raise AssertionError(expr)
    wait(f"window._orders?.length > {before} && window._orders.some(o=>o.total===200 && o.status==='pending')")
    print('Sipariş OK')
    p.evaluate("window.sample = window._orders[0]")
    p.evaluate("changeOpenOrder(sample, o=>({...o,masa:'Test 2',billRevision:1}))")
    wait("_orders.find(x=>x.id===sample.id)?.masa==='Test 2'")
    p.evaluate("""async()=> {
      const other={...sample,id:crypto.randomUUID(),total:200,ts:Date.now()};
      other.items=sample.items.map(i=>({...i,opener:{id:'other',name:'Ada'},openingId:other.id}));
      await FB_SET(FB_REF(FB_DB,'orders/'+other.id.replace(/-/g,'_')),other);
      await orderMerge.start([_orders.find(x=>x.id===sample.id),other],'Test 3');
    }""")
    wait("_orders.some(o=>o.id===sample.id && o.total===400)")
    print('Masa değişikliği ve birleştirme OK')
    p.evaluate("""()=> {
      const o=_orders.find(x=>x.id===sample.id);
      for (const amount of [-1,401,NaN,Infinity,0.001,null,'200'])
        manualPayments.record(o,'kart',amount);
    }""")
    assert not p.evaluate("manualPayments.has(sample.id)")
    p.evaluate("periodOffset=sample.date===todayStr()?0:-1; switchTab('chart',document.querySelector('#nav-btn-chart'))")
    wait('window._allOrdersForStats?.length===1')
    p.evaluate("manualPayments.record(_orders.find(o=>o.id===sample.id),'kart',200,[1,0])")
    wait("_orders.some(o=>o.id===sample.id && o.total===200 && o.portions)")
    wait("!manualPayments.has(sample.id)")
    p.evaluate("""()=>{const o=_orders.find(x=>x.id===sample.id);
      manualPayments.record(o,'nakit',150.25); manualPayments.record(o,'nakit',150.25)}""")
    wait("_orders.some(o=>o.id===sample.id && o.status==='paid')")
    assert p.evaluate("tableBill.views(_orders.find(x=>x.id===sample.id)).map(x=>x.total)")==[150.25,200]
    wait("window._lastChartData?.stats.totalRev===350.25")
    assert p.evaluate("_lastChartData.stats.orderCount===1 && _lastChartData.bars.reduce((s,b)=>s+b.value,0)===350.25")
    assert p.evaluate("buildSalesFromOrders([{id:'x',status:'paid',total:1,items:Array(3).fill({price:1,qty:1})}]).map(x=>x.total)")==[0.33,0.34,0.33]
    with p.expect_download() as report:
        p.evaluate("exportCSV(_lastChartData)")
    assert report.value.path().read_text().count('"350.25"') >= 3
    second=browser.new_page()
    second.route('https://**/*',lambda r:r.abort())
    second.goto(url)
    second.locator('#device-name-input').fill('test telefon')
    second.locator('.device-btn').click()
    second.get_by_text('Bu ad kullanımda.',exact=False).wait_for(timeout=5000)
    second.locator('#device-name-input').fill('Deniz')
    second.locator('.device-btn').click()
    second.locator('#staff-name').wait_for(timeout=5000)

    p.evaluate("document.querySelector('#spk-overlay-input').value='19'; confirmSpk()")
    wait("window.sharedSpk===19")
    for _ in range(80):
        if second.evaluate("window.sharedSpk===19"): break
        second.wait_for_timeout(100)
    else: raise AssertionError('Ayar eşitlenmedi')
    second.evaluate('window.firstProfile=staff.current().id')
    second.evaluate("FB_REMOVE(FB_REF(FB_DB,'staffDevices/'+FB_DEVICE_ID))")
    second.locator('#device-name-input').fill('Yeni Kullanıcı')
    second.locator('.device-btn').click()
    second.locator('#staff-name').wait_for(timeout=5000)
    assert second.evaluate("staff.current().id!==firstProfile && staff.current().name==='Yeni Kullanıcı'")
    second.close()
    print('Parçalı ödeme ve çift çağrı OK')
    p.evaluate("""async()=>{
      await FB_SET(FB_REF(FB_DB,'expenses/example'),{category:'Test',date:todayStr(),amount:55,quantity:1,unitPrice:55,unit:'adet',product:'Test',id:'example',ts:Date.now()});
      await FB_SET(FB_REF(FB_DB,'iceStock/1/batches/example'),{kg:2,ts:Date.now()});
    }""")
    wait("_expenses.some(x=>x.amount===55) && getIceStockKg(1)===2")
    p.evaluate("""async()=>{
      await FB_SET(FB_REF(FB_DB,'expenseCatalog'),{
        fruit:{name:'Meyve',products:{p:{name:'Böğürtlen'}}},
        mixed:{name:'Aylık',products:{milk:{name:'Süt',unit:'litre'},rent:{name:'Kira'},bill:{name:'Su faturası'}}}
      });
      await FB_SET(FB_REF(FB_DB,'expenses/old'),{category:'Hammadde',product:'Süt',quantity:5,unit:'litre',amount:20,date:todayStr(),id:'old',ts:Date.now()});
    }""")

    p.click('#nav-stock')
    wait("purchases.balances() && purchases.quantity('Süt','litre')===5")
    p.click('#ec-categories button:has-text("Aylık")')
    def milk(): p.click('#ec-products button:has-text("Süt")')
    milk()
    assert p.input_value('#ec-current')=='5'
    assert p.locator('#ec-entry input:visible').count()==3
    p.keyboard.press('Escape')
    assert p.is_visible('#ec-entry')
    p.fill('#ec-current','1')
    p.click('#ec-entry .ec-primary')
    wait("purchases.quantity('Süt','litre')===1 && _expenses.length===2")
    milk()
    p.fill('#ec-quantity','20')
    p.fill('#ec-price','900')
    p.click('#ec-entry .ec-primary')
    wait("purchases.quantity('Süt','litre')===21 && _expenses.length===3")
    milk()
    p.click('#ec-entry .ec-primary')
    wait("!document.querySelector('#ec-entry').open && _expenses.length===3")
    p.click('#stock-tools button:has-text("Azalanlar")')
    assert 'Böğürtlen' in p.inner_text('#stock-body')
    p.click('#stock-heading button')
    before_recipe=p.request.get(root).json()['stockReceipts']
    p.click('#stock-tools button:has-text("Reçeteler")')
    wait("document.querySelectorAll('.rc-entry').length===95")
    p.click('#rc-summary button[value="Eşleşmeyen"]')
    assert p.locator('.rc-entry').count()>0 and 'Kart veya birim eksik' in p.inner_text('#rc-list')
    p.click('#rc-summary button[value="Eşleşmeyen"]')
    assert p.evaluate("""()=>{
      const rows=[['Süt',200,'ml'],['Su',30,'ml']];
      const balances=purchases.balances();
      const run=(r,p=20)=>consumption.report({rows:r,checked:true},balances,p);
      const a=run(rows),b=run([...rows,['Süt',21,'L']]);
      return balances.size>=1 && a.ready && a.cost===8.61 && a.profit===11.39 &&
        b.low.length===1 && !b.ready && run(rows,8).profit===-0.61 &&
        run([['Süt',10,'g']]).profit===null && run([['Top',1,'top']]).cost===null &&
        run(rows,0).margin===null && run([['Eksik',1,'adet']]).cost===null;
    }"""
    )
    print('Reçete filtreleri, maliyet, marj, eksik kart ve yetersiz stok OK')
    assert p.evaluate("""async()=>{const rows=await (await fetch('./recipe-drafts.json')).json();
      return new Set(rows.map(r=>r.id)).size===95 && rows.every(r=>_menu.some(m=>m.id===r.id&&m.name===r.name)&&r.rows.every(a=>a[1]>0))
    }""")
    assert p.evaluate("""()=>recipes.stockRows(['Su','  SU ','Damacana suyu','ARITMA SUYU','Şişe Su','Beypazarı Maden Suyu','Limon suyu','Süt'].map(x=>[x,1,'ml'])).map(r=>r[0])""")==['Şişe Su','Beypazarı Maden Suyu','Limon suyu','Süt']
    p.fill('#rc-search','Türk kahvesi')
    p.locator('.rc-entry').first.click()
    assert p.locator('#rc-lines small:visible').count()==1
    p.click('#rc-back')
    p.fill('#rc-search','Şişe Su')
    assert 'stok dışı' not in p.inner_text('#rc-list')
    p.fill('#rc-search','Muzlu Süt')
    p.click('.rc-entry')

    p.locator('#rc-lines .rc-card').first.select_option('new')
    p.fill('#ec-new-product','Kakule')
    p.select_option('#ec-group',label='Hammadde')
    p.select_option('#ec-unit','kg')
    p.click('#ec-entry .ec-primary')
    wait("!document.querySelector('#ec-entry').open && _expenses.length===3")
    assert p.locator('#rc-lines .rc-card').first.input_value()==p.evaluate("consumption.idFor('Kakule')")
    p.locator('#rc-lines input').first.fill('Günlük süt')
    p.locator('#rc-lines .rc-card').first.select_option(label='Stok · Süt')
    p.locator('#rc-lines select[aria-label="Birim"]').first.select_option("ml")
    p.locator('#rc-lines input[aria-label="Miktar"]').first.fill('210')
    p.check('#rc-ok')
    p.click('#rc-form .rc-primary')
    p.click('#rc-close')
    p.click('#stock-tools button:has-text("Reçeteler")')
    p.locator('.rc-entry').first.wait_for()
    p.select_option('#rc-state','Kontrol edildi')
    wait("document.querySelectorAll('.rc-entry').length===1")
    assert '210 ml' in p.inner_text('#rc-list')
    p.click('#rc-close')
    assert before_recipe==p.request.get(root).json()['stockReceipts']
    print('95 reçete, düzeltme, tekrar açma ve stok yalıtımı OK')
    p.evaluate("""async()=>{
      const product=_menu.find(m=>m.name==='Muzlu Süt');
      window.autoTest={id:'AUTO',ts:Date.now(),date:todayStr(),status:'pending',total:200,
        items:[{itemId:product.id,name:product.name,qty:2,price:100}]};
      await FB_SET(FB_REF(FB_DB,'orders/AUTO'),autoTest);
    }""")
    wait("_orders.some(o=>o.id==='AUTO')")
    assert p.evaluate("purchases.quantity('Süt','litre')===21")
    p.evaluate("manualPayments.record(autoTest,'kart',100,[1])")
    wait("!manualPayments.has('AUTO') && purchases.quantity('Süt','litre')===20.79")
    p.evaluate("""()=>{const o=_orders.find(x=>x.id==='AUTO');
      manualPayments.record(o,'nakit',100);manualPayments.record(o,'nakit',100)}""")
    wait("!manualPayments.has('AUTO') && purchases.quantity('Süt','litre')===20.58")
    assert p.evaluate("""()=>{
      const book={1:{name:'Salep',checked:true,rows:[['Salep',6,'g'],['Su',10,'ml'],['Dondurma',1,'top']]}};
      const line={itemId:1,name:'Salep',qty:2};
      const usage=consumption.snapshot({items:[line]},null,book);
      book[1].checked=false;
      if(consumption.snapshot({items:[line]},null,book).length||usage.length!==1)return false;
      const sale={id:'s',paymentOperationId:'once',paidTs:2,status:'paid',materialUsage:usage};
      const result=consumption.calculate([{ts:1,rows:[{name:'Salep',unit:'kg',qty:1,cents:10000}]}],[sale,sale]);
      const v=result.items.get(consumption.stockKey({name:'Salep',unit:'kg'}));
      return v.qty/consumption.scale===0.988 && v.value===9880;
    }""")
    p.evaluate("FB_REMOVE(FB_REF(FB_DB,'orders/AUTO'))")
    wait("purchases.quantity('Süt','litre')===21")

    p.click('#nav-btn-chart')
    p.click('button:has-text("Giderler")')
    assert 'Süt' in p.text_content('#stock-report')
    p.click('#ec-stats header button')
    p.click('#nav-stock')
    assert p.evaluate("receipt.parse('SÜT 2 LT X 45,00 90,00').rows[0].quantity==='2'")
    p.evaluate("""async()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      c.width=700;c.height=240;ctx.fillStyle='white';ctx.fillRect(0,0,700,240);
      ctx.fillStyle='black';ctx.font='40px monospace';
      ctx.fillText('SÜT       45,00',40,65);
      ctx.fillText('SODA      20,00',40,125);
      ctx.fillText('TOPLAM    65,00',40,185);
      const blob=await new Promise(r=>c.toBlob(r));
      const dt=new DataTransfer();dt.items.add(new File([blob],'fis.png',{type:'image/png'}));
      const photo=document.querySelector('#photo');
      photo.files=dt.files;photo.dispatchEvent(new Event('change'));
    }""")

    p.locator('#lines fieldset').first.wait_for(timeout=30000)
    assert float(p.input_value('#expected'))==65
    assert p.locator('#lines fieldset').count()==2
    assert p.evaluate('_expenses.length===3')
    line=p.locator('#lines fieldset').first
    line.locator('.name').fill('Süt')
    line.locator('.quantity').fill('1')
    p.locator('#lines fieldset button').last.click()
    p.click('#receipt .ec-primary')
    assert p.is_visible('#receipt') and p.evaluate('_expenses.length===3')
    p.fill('#expected','45')
    p.click('#receipt .ec-primary')
    wait("!document.querySelector('#receipt').open && purchases.quantity('Süt','litre')===22 && _expenses.length===4")
    print('Stok, sayım, gider, reçete, OCR ve fiyat geçmişi OK')
    p.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    p.reload()
    wait("!!window.FB_DB && !!navigator.serviceWorker.controller")
    wait('window._tables?.length===13')
    p.context.set_offline(True)
    p.locator('.cat-chip[data-cat="Tazeler"]').click()
    p.get_by_text('Portakal suyu',exact=True).first.click()
    p.locator('#cart-review-btn').click()
    p.locator('#sc-masa-list button').first.click()
    p.locator('#sc-send-btn').click()
    wait("document.querySelector('#queued-orders').childElementCount===1")
    p.reload()
    wait("document.querySelector('#queued-orders').childElementCount===1")
    with p.expect_download() as download:
        p.locator('#pending-backup').click()
    assert json.loads(download.value.path().read_text())['orders'][0]['total']==200
    p.context.set_offline(False)
    wait("!!window.FB_DB && !document.querySelector('#queued-orders').childElementCount")
    print('Çevrimdışı kuyruk ve yeniden bağlantı OK')
    wait("staff.current()?.name==='Test Telefon'")
    dialogs=[]
    p.on('dialog',lambda d:(dialogs.append(d.message),d.dismiss()))
    p.locator('#staff-name').tap()
    assert not dialogs and p.evaluate("document.querySelector('#staff-name').tagName==='DIV' && window._deviceRegistered")
    day,uid=p.evaluate("[businessDateStr(),staff.current().id]")
    def visit(): return p.request.get(root).json()['attendance'][day][uid]
    old_visit=visit()
    p.evaluate("localStorage.staffEnded='1'")
    p.reload()
    p.locator('#staff-name').wait_for()
    assert p.locator('#staff-name').inner_text()=='Test Telefon'
    for _ in range(50):
        latest=visit()
        if latest['last']>old_visit['last']: break
        p.wait_for_timeout(100)
    assert latest['first']==old_visit['first'] and latest['last']>old_visit['last']
    assert 'exit' not in latest and p.evaluate("!localStorage.staffEnded")
    p.goto(url+'admin.html')
    secret=os.urandom(15).hex()
    p.locator('#repeat-pw').wait_for()
    assert p.locator('#app').is_hidden()
    p.fill('#pw',secret)
    p.fill('#repeat-pw',secret)
    p.click('.lbtn')
    wait('window._appReady && window._menu?.length===95')
    assert secret not in p.request.get(root).text()
    p.click('a[href="index.html"]:visible')
    p.wait_for_url(url+'index.html')
    p.go_back()
    p.wait_for_selector('.lbtn:enabled')
    assert p.locator('#app').is_hidden()
    p.fill('#pw',secret+'x')
    p.click('.lbtn')
    p.get_by_text('Şifre hatalı').wait_for()
    assert p.locator('#app').is_hidden() and p.evaluate('!window.FB_DB')
    p.fill('#pw',secret)
    p.click('.lbtn')
    wait('window._appReady && window._menu?.length===95')
    wait("window._stockPayments?.length===0 && window._expenses?.length===4")
    p.get_by_role('button',name='Gider Kayıtları',exact=True).click()
    assert p.locator('#exp-summary .sval').all_text_contents()[1:3]==['1.020 ₺','0 ₺']
    assert p.evaluate("""document.querySelector('#exp-summary .scard:last-child .sval').textContent===
      fmt(getOrders().filter(o=>o.date===businessDateStr()&&o.status==='paid').reduce((s,o)=>s+o.total,0)-1020)""")
    assert 'Hammadde' in p.inner_text('#exp-tbody') and 'Stok alımı' not in p.inner_text('#exp-tbody')
    print('Gider ve stok tutarları ayrı, net hesap tek düşüm OK')
    print('Panel kurulumu, geri dönüşte kilit, hatalı ve doğru şifre OK')
    p.get_by_role('button',name='Personel',exact=True).click()
    wait("document.querySelectorAll('.rank').length>=3")
    assert p.locator('.metric strong').inner_text()=='350,25 ₺'
    assert p.locator('.ring span').count()==2
    assert p.locator('#staff-list polyline').count()==2
    assert p.locator('#scr-staff').evaluate('e=>e.scrollWidth<=e.clientWidth')
    for width in (320,390):
        p.set_viewport_size({'width':width,'height':844})
        assert p.locator('#scr-staff').evaluate('e=>e.scrollWidth<=e.clientWidth')
        assert p.locator('.ring span').evaluate_all('badges=>badges.every(b=>b.clientHeight<18)')
    p.locator('.rank').filter(has_text='Test Telefon').click()
    report=p.locator('#staff-list').inner_text()
    assert all(t in report for t in ['200 ₺','İlk bağlantı','Son görülme','Portakal suyu','1 sipariş']),report
    p.click('#staff-back')
    p.locator('.rank').filter(has_text='Ada').click()
    assert '49,75 ₺' in p.locator('#staff-list').inner_text()
    assert '150,25 ₺' in p.locator('.hero').inner_text()
    p.click('#staff-back')
    assert p.evaluate("staff.period('2025-01-01','week').from==='2024-12-30' && staff.period('2024-02-05','month').to==='2024-02-29'")
    assert p.evaluate("""()=>{
      const sales=['2024-12-31','2025-01-01','2025-01-06','2025-02-01','2026-01-01'].map((date,i)=>({
        id:i+1,status:'paid',date,total:2**i,items:[{price:2**i,qty:1,opener:{id:'a',name:'Ada'}}]
      }));
      return ['day','week','month','year'].map(unit=>
        staff.totals(sales,staff.period('2025-01-01',unit),{})[0].cash);
    }""")==[200,300,600,1400]
    for unit,n in [('week',7),('month',None),('year',12)]:
        p.locator(f'[data-unit="{unit}"]').click()
        wait("document.querySelectorAll('#staff-list polyline').length===2")
        count=len(p.locator('#staff-list polyline').first.get_attribute('points').split())
        assert (count==n if n else 28<=count<=31)
        assert '350,25' in p.locator('#staff-list').inner_text()
    p.locator('.rank').first.click()
    p.locator('#staff-list summary').click()
    assert p.locator('#staff-list details[open]').count()==1
    p.click('#staff-back')
    print('Ciro payları, dönem grafikleri ve takvim sınırları OK')
    p.locator('#staff-date').fill('2020-01-01')
    wait("document.getElementById('staff-list').innerText.includes('kayıt yok')")
    print('Tekil cihaz adı, otomatik ilk bağlantı ve son görülme, tarih ve açan kişiye göre parçalı satış OK')
    p.click('#staff-back')
    p.get_by_text('📋 Siparişler',exact=True).click()
    wait('window._allOrdersFull?.length===2')
    p.evaluate("manualPayments.setConnected(false); manualPayments.record(_allOrdersFull.find(o=>o.status==='pending'),'nakit',200)")
    with p.expect_download() as recovery:
        p.locator('#pending-backup').click()
    assert json.loads(recovery.value.path().read_text())['payments'][0]['amount']==200
    assert not errors, errors
    print('Yönetim OK')
    # Transfer must not mix the old and new records or reset the panel lock.
    p.close()
    p=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    p.set_default_timeout(8000)
    p.route('https://**/*',lambda r:r.abort())
    p.on('pageerror',lambda e:print(e) or errors.append(e.stack[:240]))
    p.on('dialog',lambda d:d.accept())
    fixture={'menu':{'a':{'id':111,'name':'Örnek','cat':'Test','season':'tüm','price':50}},
        'tables':{'a':{'name':'Masa'}},'orders':{'s':{'id':'s','status':'paid','total':50,'date':'2026-01-02'}},
        'expenseCatalog':{'standard_ingredients':{'products':{'x':{'name':'Örnek malzeme','unit':'kg'}}}}}
    previous=p.request.get(root).json()
    p.goto(url+'transfer.html')
    p.locator('main').wait_for()
    def upload(data):
        p.set_input_files('#file',{'name':'example.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
    upload(dict(fixture,panelLock={}))
    p.get_by_text('Dosya doğrulanamadı',exact=False).wait_for()
    assert p.locator('#apply').is_hidden()
    upload(fixture)
    p.click('#apply')
    p.get_by_text('Test kopyası etkin',exact=False).wait_for()
    copied=p.request.get(root).json()
    assert all(copied[k]==v for k,v in fixture.items()) and 'expenses' not in copied
    assert copied['panelLock']==previous['panelLock'] and copied['comparisonBackup']['data']['menu']==previous['menu']
    p.reload()
    p.get_by_text('Test kopyası etkin',exact=False).wait_for()
    assert p.locator('#apply').is_hidden()
    p.click('#undo summary')
    p.click('#restore')
    p.wait_for_function("document.querySelector('main').hidden===false && document.querySelector('#undo').hidden")
    restored=p.request.get(root).json()
    assert all(restored[k]==v for k,v in previous.items()) and 'comparisonBackup' not in restored
    assert not errors,errors
    print('Kopya, yedek, test kilidi ve geri dönüş OK')
    browser.close()
