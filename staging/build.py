"""Run from repository root. No live deployment or database credentials."""
from pathlib import Path
import json, re, shutil, sys, hashlib, urllib.request

project, uid = sys.argv[1:]
local = project == 'demo-asina-test'
if not (local or re.fullmatch('asina-pos-test(-[a-z0-9]{1,10})?', project)):
    sys.exit('Test projesi bekleniyor')
if not re.fullmatch('[a-zA-Z0-9_-]{8,128}', uid):
    sys.exit('Test UID gerekli')
out = Path('out-test')
out.mkdir()  # never reuse stale files
web = out/'public'
web.mkdir()
host = project + '-default-rtdb.firebaseio.com'
url = 'https://' + host
origin = 'http://127.0.0.1:4173' if local else f'https://{project}.web.app'
net = 'http://127.0.0.1:9000 ws://127.0.0.1:9000' if local else (
    f'{url} wss://{host} wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com')
policy = ("default-src 'self'; worker-src 'self'; script-src 'wasm-unsafe-eval' 'self' 'unsafe-inline' https://cdn.sheetjs.com; "
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; "
          "img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'self' " + net)
def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2))

if not local:
    write(out/'firebase.json', {'hosting':{'site':project,'public':'public','headers':[
        {'source':'**','headers':[{'key':'Content-Security-Policy','value':policy+"; frame-ancestors 'none'"},
                                  {'key':'Cache-Control','value':'no-cache'}]}]},
        'database':{'rules':'database.rules.json'}})
    rule = f"auth != null && auth.uid === '{uid}'"
    write(out/'database.rules.json', {'rules':{'.read':rule,'.write':rule,'orders':{'.indexOn':['date']}}})
for file in ['consumption.js','recipes.js','recipe-drafts.json','stock.js','stock.css','stock-art.png']:
    shutil.copy(file,web)
for name in ['purchases','staff','order-queue','order-merge','live-orders','table-bill','payments','expense-catalog']:
    shutil.copy(name+'.js',web)
cdn='https://www.gstatic.com/firebasejs/10.7.1/'
for name,sha in {
    'app':'a2b53a9e910b09997ffc8866bbebcc6e8923d3fb4548d83fa362daea35efe157',
    'auth':'41d426187bedf96195418afcb5be4520186091908e79a40d632c8f97ecc3d20e',
    'database':'d47f85444e071f6550e1fd27668e6776cc0bca517f034ba3898ff906ad62f063'
}.items():
    file='firebase-'+name+'.js'
    data=urllib.request.urlopen(cdn+file,timeout=45).read()
    if hashlib.sha256(data).hexdigest()!=sha:
        sys.exit('SDK doğrulanamadı')
    (web/file).write_text(data.decode().replace(cdn,'./'))

manifest=json.loads(Path('manifest.json').read_text())
manifest.update(name='Aşina TEST',short_name='Aşina TEST',id='/index.html',scope='/',theme_color='#ff9800',
                description='Deneme ortamı')
write(web/'manifest.json',manifest)
for icon in ['icon-192.png','icon-512.png','apple-touch-icon.png']:
    shutil.copy(Path("staging/icons") / icon, web)
shutil.copy('staging/catalog.json',web)
shutil.copy('staging/panel.js',web)
guard=Path('staging/start.js').read_text()
for key,val in dict(PROJECT=project,UID=uid,ORIGIN=origin,URL=url,LOCAL=local).items():
    guard=guard.replace('@'+key+'@',json.dumps(val))
(web/'start.js').write_text(guard)
for file in ['transfer.html','transfer.js']:
    shutil.copy(Path('staging')/file,web)
for file in ['index.html','admin.html']:
    html=Path(file).read_text().replace(cdn,'./')
    html,n=re.subn(r'const db = getDatabase\(initializeApp\(\{.*?\}\)\);',
        "import { start } from './start.js';\nconst db = await start();",html,flags=re.S)
    if n!=1: sys.exit('Firebase başlangıcı tanınmadı')
    if file=='admin.html':
        html=re.sub(r'.*onclick="doLogout\(\)".*','',html)
        if not local:
            html=html.replace('</body>', '<button class="logoutbtn" onclick="window.testLogout()">Test oturumunu kapat</button></body>')
        html=re.sub(r'function getAdminPass.*?// ── UTILS',"""function doLogin() {}
function doLogout() { location.href='./index.html'; }
// ── UTILS""",html,flags=re.S)
        html=re.sub(r'function openPassModal.*?// ── MASA','function closePassModal() {}\n// ── MASA',html,flags=re.S)
        html=re.sub(r'.*onclick="openPassModal\(\)".*','',html)
        html=html.replace('const db = await start();',"""import {unlock} from './panel.js';
const db = await start();
await unlock(db);
renderMenuCatChips(); renderMenuTable();""")
        html=html.replace('onclick="doLogin()"','onclick="doLogin()" disabled')
    else:
        html=html.replace('window._menuMapDirty = true; // lookup', '''if (window._menu) localStorage.setItem('asina_menu',JSON.stringify(window._menu));
  window._menuMapDirty = true; // lookup''')
    html=html.replace('<meta charset="UTF-8">',f'<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="{policy}">')
    html=html.replace('content="Aşına"','content="Aşina TEST"').replace('content="Aşına POS"','content="Aşina TEST"')
    html=re.sub('<title>.*?</title>','<title>Aşina TEST</title>',html,count=1)
    html=html.replace('<body>',"""<body>
<dialog id="gate" style="margin:auto;padding:24px;border:0;border-radius:12px">TEST · Bağlantı doğrulanıyor</dialog>
<script>document.getElementById('gate').showModal();document.getElementById('gate').oncancel=e=>e.preventDefault()</script>
<div style="position:fixed;top:env(safe-area-inset-top,0);left:50%;transform:translateX(-50%);background:#ff9800;color:black;z-index:2147483647;font:bold 12px sans-serif;pointer-events:none">AŞİNA TEST</div>""",1)
    (web/file).write_text(html)
for f in web.glob('*'):
    if f.suffix!='.png' and re.search(rb'asina-pos(?!-test)|AIza[\w-]{30}|BEGIN PRIVATE KEY',f.read_bytes(),re.I):
        sys.exit('Yasaklı bağlantı veya anahtar: '+f.name)
import subprocess
ocr=Path('staging/ocr')
subprocess.run(['npm','ci','--ignore-scripts','--no-audit','--no-fund'],cwd=ocr,check=True)
assets=sorted(f.name for f in web.iterdir())
# Load only on demand, outside the offline startup cache.
for item in ['tesseract.js/dist/tesseract.min.js','tesseract.js/dist/worker.min.js',
             'tesseract.js-core/tesseract-core-lstm.wasm.js',
             '@tesseract.js-data/tur/4.0.0_best_int/tur.traineddata.gz']:
    shutil.copy(ocr/'node_modules'/item,web)
version=hashlib.sha256(b''.join((web/f).read_bytes() for f in assets)).hexdigest()[:16]
(web/'sw.js').write_text('const version="test-'+version+'", assets='+json.dumps(assets)+';\n'+Path('staging/sw.js').read_text())
