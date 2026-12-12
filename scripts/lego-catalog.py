"""Genera src/lego-sets.json (nº de set → nombre, año, temática, piezas) a partir de los
CSV públicos de Rebrickable (https://rebrickable.com/downloads/). Lo ejecuta el workflow «Catálogo LEGO»."""
import csv, gzip, io, json, re, urllib.request

BASE = 'https://cdn.rebrickable.com/media/downloads/'
def get(name):
    req = urllib.request.Request(BASE + name, headers={'User-Agent': 'stock-app (github.com/avillar25/stock)'})
    return list(csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(urllib.request.urlopen(req).read())), 'utf-8')))

themes = {t['id']: t for t in get('themes.csv.gz')}
def top(tid):
    t = themes.get(tid)
    while t and t['parent_id']: t = themes.get(t['parent_id'])
    return t['name'] if t else ''
out = {}
for s in get('sets.csv.gz'):
    m = re.fullmatch(r'(\d{3,7})-1', s['set_num'])
    if not m or int(s['year'] or 0) < 1990: continue
    out[m.group(1)] = [s['name'], int(s['year']), top(s['theme_id']), int(s['num_parts'] or 0)]
json.dump(out, open('src/lego-sets.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'sets')
