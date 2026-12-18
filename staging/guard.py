"""Use a virtual Hosting origin. Never forward requests to the internet."""
from pathlib import Path
import os, json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

root = Path('out-test/public')
base = 'https://asina-pos-test.web.app'
assert not (root/'seed.html').exists() and not (root/'test.html').exists()
assert json.loads((root/'manifest.json').read_text())['name']=='Aşina TEST'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    for page in ['index.html','admin.html']:
        p=browser.new_page(service_workers='block')
        sockets=[]
        p.on('websocket', lambda ws:sockets.append(ws.url))
        def route(r):
            u=urlsplit(r.request.url)
            if u.hostname!='asina-pos-test.web.app':
                return r.abort()
            if u.path=='/__/firebase/init.json':
                return r.fulfill(json={'projectId':'asina-pos','databaseURL':'https://asina-pos-default-rtdb.europe-west1.firebasedatabase.app'})
            f=root/u.path[1:]
            if f.is_file():
                return r.fulfill(path=f)
            r.abort()
        p.route('**/*',route)
        p.goto(base+'/'+page)
        p.get_by_text('TEST durduruldu',exact=False).wait_for(timeout=4500)
        assert not sockets and p.evaluate('!window.FB_DB')
        print(page,'yanlış Firebase yapılandırması engellendi')
    browser.close()
