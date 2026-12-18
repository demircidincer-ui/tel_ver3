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
    # Virtual test Hosting and Auth responses. Use the packaged Firebase SDK,
    # but never allow a database or authentication request to leave Chromium.
    p=browser.new_page(service_workers='block')
    p.set_default_timeout(6500)
    login=[]
    uid=(root/'start.js').read_text().split('allowed = "')[1].split('"')[0]
    def route_session(r):
        u=urlsplit(r.request.url)
        if u.hostname=='identitytoolkit.googleapis.com':
            if u.path.endswith(':signInWithPassword'):
                login.append(True)
                return r.fulfill(json={'localId':uid,'idToken':'demo.token.local','refreshToken':'demo','expiresIn':'3600'})
            if u.path.endswith(':lookup'):
                return r.fulfill(json={'users':[{'localId':uid,'email':'demo@example.invalid'}]})
            return r.abort()
        if u.hostname!='asina-pos-test.web.app': return r.abort()
        if u.path=='/__/firebase/init.json':
            return r.fulfill(json={'projectId':'asina-pos-test','databaseURL':'https://asina-pos-test-default-rtdb.firebaseio.com',
                'authDomain':'asina-pos-test.firebaseapp.com','apiKey':'demo'})
        if u.path=='/firebase-database.js':
            return r.fulfill(content_type='text/javascript',body="""
                export const getDatabase=()=>{document.title='SESSION_OK'; throw Error('Simulation complete')};
                export function forceWebSockets(){}
                export {getDatabase as ref,getDatabase as get,getDatabase as runTransaction,getDatabase as connectDatabaseEmulator};
            """)
        if u.path=='/session':
            return r.fulfill(content_type='text/html',body='<dialog open id="gate"></dialog><script type="module">import {start} from "./start.js";start()</script>')
        if u.path in ['/start.js','/firebase-auth.js','/firebase-app.js']:
            return r.fulfill(path=root/u.path[1:])
        return r.abort()
    p.route('**/*',route_session)
    p.goto(base+'/session')
    p.locator('input[type=email]').fill('demo@example.invalid')
    p.locator('input[type=password]').fill('test-only')
    p.locator('button').click()
    p.wait_for_function("document.title==='SESSION_OK'")
    p.reload()
    p.wait_for_function("document.title==='SESSION_OK'")
    assert len(login)==1 and p.locator('input').count()==0
    print('Oturum tekrar parola istemeden açıldı')
    browser.close()
