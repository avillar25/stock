#!/usr/bin/env python3
"""Genera el icono de Stock (ladrillo + bola + carta) para la web y Android."""
import math, pathlib
from PIL import Image, ImageDraw, ImageFilter

R = pathlib.Path(__file__).resolve().parent.parent
BG = (17, 19, 24)


def star(d, cx, cy, r, fill):
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.42
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def motif(S, pad=0.0):
    """Dibujo sobre fondo transparente, ocupando el centro (pad = margen relativo)."""
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    k = S / 1024
    off = pad * S
    sc = (1 - 2 * pad)
    def P(x, y): return (off + x * k * sc, off + y * k * sc)
    def L(v): return v * k * sc
    # Carta (detrás, inclinada)
    card = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dc = ImageDraw.Draw(card)
    x0, y0 = P(560, 170); x1, y1 = P(850, 590)
    dc.rounded_rectangle([x0, y0, x1, y1], radius=L(34), fill=(58, 123, 255))
    dc.rounded_rectangle([x0 + L(26), y0 + L(26), x1 - L(26), y1 - L(110)], radius=L(18), fill=(150, 190, 255))
    dc.rounded_rectangle([x0 + L(26), y1 - L(86), x1 - L(26), y1 - L(30)], radius=L(12), fill=(230, 238, 255))
    card = card.rotate(-14, center=P(705, 380), resample=Image.BICUBIC)
    im.alpha_composite(card)
    d = ImageDraw.Draw(im)
    # Ladrillo LEGO
    d.rounded_rectangle([P(150, 520), P(610, 820)], radius=L(30), fill=(222, 44, 44))
    d.rectangle([P(150, 760), P(610, 820)], fill=(178, 28, 28))
    d.rounded_rectangle([P(150, 760), P(610, 830)], radius=L(26), fill=(178, 28, 28))
    for cx in (265, 495):
        d.rounded_rectangle([P(cx - 70, 440), P(cx + 70, 540)], radius=L(22), fill=(200, 34, 34))
        d.ellipse([P(cx - 70, 405), P(cx + 70, 475)], fill=(240, 72, 72))
    # Bola de dragón
    cx, cy, r = 700, 700, 185
    d.ellipse([P(cx - r, cy - r), P(cx + r, cy + r)], fill=(255, 140, 20))
    d.ellipse([P(cx - r * 0.62, cy - r * 0.78), P(cx - r * 0.05, cy - r * 0.32)], fill=(255, 205, 120))
    sx, sy = P(cx, cy + 12)
    star(d, sx - L(52), sy - L(20), L(44), (214, 30, 30))
    star(d, sx + L(52), sy - L(20), L(44), (214, 30, 30))
    star(d, sx, sy + L(62), L(44), (214, 30, 30))
    return im


def full(S, round_=False):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if round_: d.ellipse([0, 0, S - 1, S - 1], fill=BG + (255,))
    else: d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 0.22, fill=BG + (255,))
    im.alpha_composite(motif(S, 0.06 if not round_ else 0.12))
    return im


big = full(1024)
for s in (192, 512):
    big.resize((s, s), Image.LANCZOS).save(R / 'src' / f'icon-{s}.png')
# Icono "maskable" para la web: fondo completo
m = Image.new('RGBA', (512, 512), BG + (255,)); m.alpha_composite(motif(512, 0.14)); m.save(R / 'src' / 'icon-maskable.png')

res = R / 'android/app/src/main/res'
for dpi, s in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    full(1024).resize((s, s), Image.LANCZOS).save(res / f'mipmap-{dpi}/ic_launcher.png')
    full(1024, True).resize((s, s), Image.LANCZOS).save(res / f'mipmap-{dpi}/ic_launcher_round.png')
    fg = int(s * 2.25)
    motif(1024, 0.25).resize((fg, fg), Image.LANCZOS).save(res / f'mipmap-{dpi}/ic_launcher_foreground.png')
for f in res.glob('drawable*/splash.png'):
    w, h = Image.open(f).size
    sp = Image.new('RGB', (w, h), BG)
    s = int(min(w, h) * 0.38)
    sp.paste(full(1024).resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2), full(1024).resize((s, s), Image.LANCZOS))
    sp.save(f)
(res / 'values/ic_launcher_background.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#111318</color>\n</resources>\n')
print('iconos listos')
