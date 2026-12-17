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

def exists(title, urls):
    found = []
    for u in urls:   # páginas de la serie en librerías / la editorial
        h = re.sub(r'<[^>]+>', ' \n ', get(u))
        for m in re.finditer(r'[^\n]{0,90}n\s*[ºo.]\s*0*\d+[^\n]{0,30}', h):
            seg = re.sub(r'n\s*[ºo.]\s*0*(\d+)', r'nº \1', m.group(0))
            if match(title, seg): found.append((u.split('/')[2], seg.strip()[:80])); break
    if not found:   # y como último recurso Google Books
        j = get('https://www.googleapis.com/books/v1/volumes?maxResults=20&q=' + urllib.parse.quote(title))
        try:
            for it in json.loads(j or '{}').get('items', []):
                v = it['volumeInfo']
                if match(title, v.get('title', '') + ' ' + v.get('subtitle', '')): found.append(('Google Books', v.get('title'))); break
        except Exception as e: print('  · json', e)
    return found

p = 'catalog/colecciones.json'; cols = json.load(open(p)); changed = []
today = datetime.date.today().isoformat()
for c in cols:
    if not c.get('watch'): continue
    path = os.path.join('catalog', 'cromos', c['file']); lines = [l for l in open(path).read().splitlines() if l.strip()]
    n = len(lines) + 1
    print(c['name'], '→ busco el', n)
    w = c['watch'] if isinstance(c['watch'], dict) else {'title': c['watch'], 'urls': []}
    # comprobación: el último tomo que ya tenemos tiene que aparecer (si no, la fuente no sirve)
    print('  control nº', n - 1, '→', exists(w['title'].format(n=n - 1), w['urls']) or 'NO ENCONTRADO')
    while n <= len(lines) + 3:
        f = exists(w['title'].format(n=n), w['urls'])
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
