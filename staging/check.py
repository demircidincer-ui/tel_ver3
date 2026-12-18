from playwright.sync_api import sync_playwright
import os, json
from pathlib import Path
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    p=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack[:240]))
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
    print('Gider ve stok okuma OK')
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
    wait('window._appReady && window._menu?.length===95')
    p.get_by_text('Personel',exact=True).click()
    wait("document.getElementById('staff-list').innerText.includes('Son görülme')")
    report=p.locator('#staff-list').inner_text()
    assert all(t in report for t in ['350,25','Test Telefon · 200','Ada · 150,25','Deniz','İlk bağlantı']),report
    p.locator('#staff-date').fill('2020-01-01')
    wait("document.getElementById('staff-list').innerText.includes('kayıt yok')")
    print('Tekil cihaz adı, otomatik ilk bağlantı ve son görülme, tarih ve açan kişiye göre parçalı satış OK')
    p.get_by_text('📋 Siparişler',exact=True).click()
    wait('window._allOrdersFull?.length===2')
    p.evaluate("manualPayments.setConnected(false); manualPayments.record(_allOrdersFull.find(o=>o.status==='pending'),'nakit',200)")
    with p.expect_download() as recovery:
        p.locator('#pending-backup').click()
    assert json.loads(recovery.value.path().read_text())['payments'][0]['amount']==200
    assert not errors, errors
    print('Yönetim OK')
    browser.close()
