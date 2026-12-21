"""Keep the deployed test identity unchanged without granting Auth access."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import sys
import urllib.request

site = 'asina-pos-test'
base = 'https://' + site + '.web.app/'
def read(path):
    with urllib.request.urlopen(base + path, timeout=30) as response:
        if response.url != base + path:
            sys.exit('Beklenmeyen yönlendirme')
        return response.read()

config = json.loads(read('__/firebase/init.json'))
if (config.get('projectId') != site or config.get('databaseURL') !=
        'https://asina-pos-test-default-rtdb.firebaseio.com' or
        config.get('authDomain') != site + '.firebaseapp.com'):
    sys.exit('Test ortamı doğrulanamadı')
root = Path('out-test')
if sys.argv[1:] == ['verify']:
    for name in ['index.html','admin.html','manifest.json','start.js','sw.js']:
        if read(name) != (root / 'public' / name).read_bytes():
            sys.exit('Yayın doğrulanamadı: ' + name)
    print('Test yayını doğrulandı.')
    sys.exit()
match = re.search(rb'allowed = "([a-zA-Z0-9_-]+)"', read('start.js'))
if not match or hashlib.sha256(match[1]).hexdigest() != '358105f91a64480989299213ee8485a18bdf44c1d428bc40bd4d6d0125b6b546':
    sys.exit('Test hesabı eşleşmedi')
subprocess.run([sys.executable,'staging/build.py',site,match[1].decode()],check=True)
path = root / 'firebase.json'
hosting = json.loads(path.read_text())['hosting']
if hosting['site'] != site or hosting['public'] != 'public' or set(hosting) != {'site','public','headers'}:
    sys.exit('Hosting hedefi doğrulanamadı')
path.write_text(json.dumps({'hosting':hosting}))
(root / 'database.rules.json').unlink()
