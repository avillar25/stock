"""Busca si ha salido (o está anunciado) el siguiente tomo de las colecciones de libros abiertas
("watch" en catalog/colecciones.json) y, si lo encuentra, lo añade a su lista. Lo ejecuta el workflow «Tomos nuevos».
Fuentes: la API pública de Google Books y el buscador de Planeta de Libros."""
import json, re, urllib.parse, urllib.request, datetime, os, unicodedata

UA = {'User-Agent': 'Mozilla/5.0 (stock-app; github.com/avillar25/stock)'}
def get(url):
    try: return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read().decode('utf-8', 'ignore')
    except Exception as e: print('  ·', url[:80], '→', e); return ''
def norm(s): return re.sub(r'\s+', ' ', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower())

def match(title, text):
    """¿Aparece en el texto el título con el mismo nº? Todas las palabras de la serie + «nº N»."""
    base, n = title.rsplit(' ', 1); words = re.findall(r'[a-z0-9]+', norm(base.replace('nº', '')))
    t = norm(text)
    return all(re.search(r'\b' + w + r'\b', t) for w in words) and re.search(r'\bn[o.]?\s*' + n + r'\b', t)

def exists(title):
    found = []
    j = get('https://www.googleapis.com/books/v1/volumes?maxResults=20&q=' + urllib.parse.quote(title))
    try:
        for it in json.loads(j or '{}').get('items', []):
            v = it['volumeInfo']
            if match(title, v.get('title', '') + ' ' + v.get('subtitle', '')): found.append(('Google Books', v.get('title'), v.get('publishedDate', '')))
    except Exception as e: print('  · json', e)
    h = re.sub(r'<[^>]+>', ' ', get('https://www.planetadelibros.com/buscador?q=' + urllib.parse.quote(title)))
    for m in re.finditer(r'[^<>\n]{0,80}n\s*º\s*\d+[^<>\n]{0,40}', h):
        if match(title, m.group(0)): found.append(('Planeta de Libros', m.group(0).strip()[:80], '')); break
    return found

p = 'catalog/colecciones.json'; cols = json.load(open(p)); changed = []
today = datetime.date.today().isoformat()
for c in cols:
    if not c.get('watch'): continue
    path = os.path.join('catalog', 'cromos', c['file']); lines = [l for l in open(path).read().splitlines() if l.strip()]
    n = len(lines) + 1
    print(c['name'], '→ busco el', n)
    while n <= len(lines) + 3:
        f = exists(c['watch'].format(n=n))
        if not f: break
        print('  ✓ encontrado', n, f)
        lines.append(f'{n}|Tomo {n}||'); c.setdefault('nuevos', {})[str(n)] = today
        changed.append(f"{c['name']} nº {n}"); n += 1
    if changed: open(path, 'w').write('\n'.join(lines) + '\n')
if changed:
    for c in cols:
        if c.get('nuevos'): c['nuevos'] = {k: v for k, v in c['nuevos'].items() if v >= (datetime.date.today() - datetime.timedelta(days=120)).isoformat()}
    json.dump(cols, open(p, 'w'), ensure_ascii=False, indent=2)
    open(os.environ.get('GITHUB_OUTPUT', '/dev/null'), 'a').write('nuevos=' + ', '.join(changed) + '\n')
print('Nuevos:', changed or 'ninguno')
