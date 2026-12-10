#!/usr/bin/env python3
"""Genera www/ (la web y lo que va dentro de la APK) a partir de src/ y catalog/."""
import json, pathlib, re, shutil
R = pathlib.Path(__file__).resolve().parent.parent
src, www = R / 'src', R / 'www'
if www.exists(): shutil.rmtree(www)
shutil.copytree(src, www)
(www / 'app.html').rename(www / 'index.html')

# Colecciones de cromos: ficha + lista de cartas (número|nombre|equipo|tipo)
cols = []
for c in json.loads((R / 'catalog' / 'colecciones.json').read_text(encoding='utf-8')):
    cards = []
    for line in (R / 'catalog' / 'cromos' / c.pop('file')).read_text(encoding='utf-8').splitlines():
        if not line.strip() or line.startswith('#'): continue
        p = [x.strip() for x in line.split('|')] + ['', '', '']
        cards.append([p[0], p[1], p[2], p[3]])
    c['cards'] = cards
    cols.append(c)
(www / 'colecciones.json').write_text(json.dumps(cols, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

# Versión e historial de cambios
ver = (R / 'VERSION').read_text().strip()
log_, cur = [], None
for line in (R / 'CHANGELOG.md').read_text(encoding='utf-8').splitlines():
    m = re.match(r'^##\s+v?([\d.]+)', line)
    if m: cur = {'v': m.group(1), 'items': []}; log_.append(cur)
    elif cur and line.startswith('- '): cur['items'].append(line[2:].strip())
(www / 'version.js').write_text('window.STOCK_VERSION=' + json.dumps(ver) + ';window.STOCK_CHANGELOG=' + json.dumps(log_[:15], ensure_ascii=False) + ';\n', encoding='utf-8')
sw = (www / 'sw.js').read_text().replace('__VERSION__', ver)
(www / 'sw.js').write_text(sw)
print(f'www/ listo · v{ver} · {len(cols)} colecciones · {sum(len(c["cards"]) for c in cols)} cartas')
