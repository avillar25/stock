// Stock · leer compras desde un PDF (factura, pedido o captura impresa de la web de la tienda).
// Extrae el texto con pdf.js y busca: nº de set LEGO, nombre, precio, fecha, tienda y nº de pedido.
// No es infalible: la app enseña lo encontrado para revisarlo antes de añadirlo.
(function () {
  'use strict';
  let libP = null;
  function lib() {
    if (!libP) libP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'vendor/pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; res(window.pdfjsLib); };
      s.onerror = () => { libP = null; rej(new Error('No se pudo cargar el lector de PDF')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  // Texto por líneas (agrupa los trozos por su altura en la página)
  async function pdfLines(file) {
    const pdfjs = await lib();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const lines = [];
    for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const rows = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const y = it.transform[5], x = it.transform[4], w = it.width || 0;
        let r = rows.find(r => Math.abs(r.y - y) < 3);
        if (!r) { r = { y, parts: [] }; rows.push(r); }
        r.parts.push({ x, w, s: it.str });
      }
      rows.sort((a, b) => b.y - a.y);
      // trozos muy separados en la misma altura (p. ej. menú lateral y contenido) se marcan con « ¦ »
      for (const r of rows) {
        const ps = r.parts.sort((a, b) => a.x - b.x); let out = '', end = null;
        for (const q of ps) { out += (end === null ? '' : q.x - end > 40 ? ' ¦ ' : q.x - end < 1 ? '' : ' ') + q.s; end = q.x + q.w; }
        lines.push(out.replace(/\s+/g, ' ').replace(/(\d) ,(\d{2})\b/g, '$1,$2').trim());
      }
    }
    return lines.filter(Boolean);
  }

  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
    ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12 };
  const pad = n => String(n).padStart(2, '0');
  function datesIn(text) {
    const out = [];
    let m; const re1 = /(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/gi;
    while ((m = re1.exec(text))) { const mo = MESES[m[2].toLowerCase()]; if (mo) out.push({ i: m.index, d: `${m[3]}-${pad(mo)}-${pad(m[1])}` }); }
    const re2 = /\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})\b(?!,\s*\d{1,2}:\d{2})/g;   // sin el encabezado «10/12/26, 21:01» de la impresión
    while ((m = re2.exec(text))) {
      let y = +m[3]; if (y < 100) y += 2000; const mo = +m[2], d = +m[1];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) out.push({ i: m.index, d: `${y}-${pad(mo)}-${pad(d)}` });
    }
    return out.sort((a, b) => a.i - b.i);
  }
  const STORES = [[/amazon\./i, 'Amazon'], [/elcorteingles|el corte ingl[eé]s/i, 'El Corte Inglés'], [/miravia/i, 'Miravia'], [/wallapop/i, 'Wallapop'],
    [/lego\.com|lego® shop|lego shop|lego system a\/s/i, 'LEGO.com'], [/toys ?r ?us|toysrus/i, 'Toys"R"Us'], [/carrefour/i, 'Carrefour'], [/fnac/i, 'Fnac'],
    [/mediamarkt|media markt/i, 'MediaMarkt'], [/aliexpress/i, 'AliExpress'], [/game\.es|\bgame stores?\b/i, 'GAME'], [/juguettos/i, 'Juguettos'], [/pccomponentes/i, 'PcComponentes'], [/zenmarket/i, 'Zenmarket'], [/fromjapan|from japan/i, 'FromJapan'], [/buyee/i, 'Buyee'], [/mercari/i, 'Mercari'], [/suruga-?ya/i, 'Suruga-ya'], [/ebay\./i, 'eBay'], [/vinted/i, 'Vinted']];
  const PRICE = /(\d{1,3}(?:\.\d{3})*,\d{2})\s*€?/;
  const ORDER = /(?:pedido|order|factura)\s*(?:n[ºo°.]*|number|#)?\s*:?\s*([A-Z]{0,3}\d[\d-]{5,})/i;

  const THEMES = ['Superhéroes Marvel', 'Super Heroes', 'Superhéroes', 'Marvel', 'Technic', 'Pokémon', 'Disney y Pixar', 'Disney Pixar', 'Disney', 'Pixar', 'Horizon Adventures',
    'Star Wars', 'Icons', 'City', 'DC', 'Batman', 'Harry Potter', 'Ninjago', 'Minecraft', 'Super Mario', 'Speed Champions', 'Ideas', 'Creator', 'Friends', 'Jurassic World',
    'Fortnite', 'Botanicals', 'Architecture', 'Art', 'Shrek', 'Sonic', 'One Piece', 'Wicked', 'Zelda', 'Animal Crossing', 'Monkie Kid', 'Dreamzzz', 'BrickHeadz', 'Classic'];
  function splitTheme(name) {
    let theme = '', n = name.trim(), hit = true;
    while (hit) { hit = false; for (const t of THEMES) if (n.toLowerCase().startsWith(t.toLowerCase() + ' ') || n.toLowerCase() === t.toLowerCase()) { if (!theme) theme = t.replace(/^Superhéroes( Marvel)?$/, 'Marvel').replace('Super Heroes', 'Marvel').replace('Disney Pixar', 'Disney y Pixar'); n = n.slice(t.length).trim(); hit = true; break; } }
    return { theme, name: n };
  }
  function cleanName(s, num) {
    return s.replace(new RegExp('\\b' + num + '\\b', 'g'), ' ')
      .replace(/LEGO|®|™|\(\s*\)|Set de construcci[oó]n|Juguete de construcci[oó]n|Comprarlo de nuevo|Ver tu art[ií]culo|Ver los detalles del pedido/gi, ' ')
      .replace(/^\s*[\-–|ǀ:]+|[\-–|ǀ:,]+\s*$/g, ' ').replace(/\s+/g, ' ').trim();
  }

  async function parse(file) {
    const lines = await pdfLines(file);
    const text = lines.join('\n');
    const dates = datesIn(text);
    // fecha "principal": la que sigue a «fecha de compra/pedido», si no la primera
    // fechas con etiqueta «fecha de compra/pedido»; la primera es la principal
    const labeled = []; const fre = /fecha\s+(?:de(?:l)?\s+)?(?:compra|pedido|factura)\s*:?/gi; let fm;
    while ((fm = fre.exec(text))) { const d = dates.find(d => d.i >= fm.index && d.i - fm.index < 80); if (d && !labeled.includes(d)) labeled.push(d); }
    const main = labeled[0] || dates[0] || null;
    const store = (STORES.find(([re]) => re.test(text)) || [])[1] || '';
    const om = ORDER.exec(text.replace(/ ¦ /g, ' ')); const order = om ? om[1] : '';
    // Posición de cada línea dentro del texto completo
    const pos = []; let acc = 0; for (const l of lines) { pos.push(acc); acc += l.length + 1; }
    const found = new Map();
    lines.forEach((l, i) => {
      const near = [lines[i - 1] || '', l, lines[i + 1] || ''].join(' ');
      const invoiceRow = /^\s*\d{6,8}\s+\d{4,6}\s/.test(l);
      if (!/lego/i.test(near) && !invoiceRow) return;   // líneas de factura LEGO: «artículo producto descripción»
      if (/https?:|www\.|\.com\//i.test(l)) return;
      const re = /(?<![\d.,\-\/])(\d{4,6})(?![\d.,\-\/])/g; let m;
      while ((m = re.exec(l))) {
        const n = m[1], v = +n;
        if (n.startsWith('0') || v < 1000 || (v >= 1900 && v <= 2100) || /cp|c\.p\.|barcelona|madrid|españa/i.test(l)) continue;
        if (n.length === 4 && !/lego/i.test(l)) continue;
        if (found.has(n)) continue;
        // nombre: la propia línea; si queda muy corto, la anterior
        const seg = l.split(' ¦ ').find(x => x.includes(n)) || l, prev = (lines[i - 1] || '').split(' ¦ ').pop();
        let name = !/lego/i.test(seg) && /^\s*lego/i.test(prev) ? cleanName(prev, n) : cleanName(seg, n);
        if (/^\d{6,8}\s*$/.test(name.split(' ')[0] || '')) name = name.split(' ').slice(1).join(' ');
        name = name.replace(PRICE, '').replace(/\b\d+\s*(?:unidad(?:es)?|ud\.?)\b/i, '').trim();
        let sp = splitTheme(name.split(/,\s| - | – /)[0]);
        if (!invoiceRow && sp.name.length < 3 && prev && !/fecha|pedido|total/i.test(prev)) { const t = sp.theme; sp = splitTheme(cleanName(prev, n).split(/,\s| - | – /)[0]); sp.theme = sp.theme || t; }
        name = sp.name.replace(/\s+V\d+$/, '').replace(/\s+(Kit|Juguete|Maqueta|Maquetas|Figura|Regalo|Set)\b.*$/i, '').replace(/\s*[–-]\s*$/, '').trim();
        const theme = sp.theme;
        // precio: el primero que aparece desde el número (en su línea o las 3 siguientes)
        let price = '';
        const after = invoiceRow ? l.slice(m.index + n.length) : [l.slice(m.index + n.length), lines[i + 1] || '', lines[i + 2] || '', lines[i + 3] || '', lines[i + 4] || '', lines[i + 5] || ''].join(' ');
        const pm = PRICE.exec(after); if (pm) price = pm[1].replace(/\./g, '');
        // fecha: la más cercana por encima (listas con varios pedidos), si no la principal
        const at = pos[i] + m.index; let d = main ? main.d : '';
        if (labeled.length > 1) for (const x of labeled) if (x.i <= at) d = x.d;
        found.set(n, { num: n, name, theme, price, date: d });
      }
    });
    return { items: [...found.values()], store, order, date: main ? main.d : "", lines: lines.length, raw: lines, labeled: labeled.map(x => x.d) };
  }
  // Filas genéricas «producto + precio» (Miravia, Zenmarket, FromJapan, Mercari, Amazon…): sirve para figuras y UDM
  const MONEY = /(?:(¥|円|JPY|US\$|\$|£|€)\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(€|¥|円|yenes|yen|JPY|EUR|USD|\$|£))/i;
  const STOP = /^pedido\b|^order\b|entregado|ver detalles|detalles del pedido|tu pedido|ayuda con|^total|subtotal|comprar de nue|valorar|devolver|https?:|www\.|p[aá]gina \d|env[ií]o|gastos|impuesto|iva\b|comisi[oó]n|tarifa|cup[oó]n|descuento|m[eé]todo de pago|direcci[oó]n|^\d+\/\d+$|^pedidos?$|^\d{1,2}\/\d{1,2}\/\d{2,4}/i;
  function rows(lines, date) {
    const L = lines.map(l => l.split(' ¦ ').pop().trim());
    const out = [];
    L.forEach((l, i) => {
      const m = MONEY.exec(l); if (!m) return;
      const rest = l.replace(m[0], '').replace(/\bx\s*\d+\b/i, '').replace(/[()·:\-–]/g, ' ').trim();
      if (STOP.test(l) || rest.length > 40) return;   // la línea debe ser «solo el precio» (o casi)
      const title = []; let tail = rest && /[a-z]{3}/i.test(rest) && !/^(precio|price|importe)$/i.test(rest) ? rest : '';
      for (let j = i - 1; j >= 0 && title.length < 4; j--) {
        const t = L[j]; if (!t || STOP.test(t) || MONEY.test(t)) break;
        if (/^[\wÁÉÍÓÚáéíóúñ ]+:[^:]+(,\s*[\wÁÉÍÓÚáéíóú ]+:.+)?$/.test(t) && t.length < 50) continue;   // «Color:Negro, Tamaño:Medium»
        title.unshift(t);
      }
      if (title.length > 1 && title[0].split(' ').length <= 2 && !/\d/.test(title[0])) title.shift();   // nombre de la tienda
      let name = (title.join(' ') || tail).replace(/\s+/g, ' ').replace(/\s*[–-]\s*$/, '').trim();
      if (!name || name.length < 4) return;
      const cur = m[1] || m[4], amt = m[2] || m[3], qty = (/\bx\s*(\d+)\b/i.exec(l) || [])[1] || '1';
      // «Total(1 Artículo): 25,46€» justo después = lo que se pagó de verdad (con descuentos)
      let paid = null; for (let k = i + 1; k <= i + 2 && k < L.length; k++) { const t = /total\s*\(\s*1\s/i.test(L[k]) && MONEY.exec(L[k]); if (t) { paid = t; break; } }
      const pm = paid || m;
      out.push({ name, price: `${pm[2] || pm[3]} ${pm[1] || pm[4]}`.trim(), listed: paid ? `${amt} ${cur}` : '', qty, date: date || '' });
    });
    return out;
  }
  async function parseRows(file) {
    const r = await parse(file);
    return { ...r, rows: rows(r.raw, r.date) };
  }
  window.StockPDF = { parse, parseRows, rows };
})();
