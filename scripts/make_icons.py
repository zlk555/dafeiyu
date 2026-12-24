from PIL import Image, ImageDraw
import os, sys, shutil
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = Image.open(os.path.join(root, 'brand', 'icon-source.jpg')).convert('RGB')
w, h = src.size
s = min(w, h)
src = src.crop(((w-s)//2, (h-s)//2, (w+s)//2, (h+s)//2))
res = os.path.join(root, 'app', 'res')
dens = {'mdpi':1, 'hdpi':1.5, 'xhdpi':2, 'xxhdpi':3, 'xxxhdpi':4}
for name, scale in dens.items():
    d = os.path.join(res, 'mipmap-' + name)
    os.makedirs(d, exist_ok=True)
    # legacy rounded icon
    size = int(48 * scale)
    img = src.resize((size, size), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', (size*4, size*4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size*4-1, size*4-1), radius=int(size*4*0.22), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    img.putalpha(mask)
    img.save(os.path.join(d, 'ic_launcher.png'))
    # round icon: circle mask
    img2 = src.resize((size, size), Image.LANCZOS).convert('RGBA')
    mask2 = Image.new('L', (size*4, size*4), 0)
    ImageDraw.Draw(mask2).ellipse((0, 0, size*4-1, size*4-1), fill=255)
    mask2 = mask2.resize((size, size), Image.LANCZOS)
    img2.putalpha(mask2)
    img2.save(os.path.join(d, 'ic_launcher_round.png'))
    # adaptive foreground: white full canvas, character 72/108 of canvas
    fs = int(108 * scale)
    fg = Image.new('RGBA', (fs, fs), (255, 255, 255, 255))
    cs = int(fs * 72 / 108)
    ch = src.resize((cs, cs), Image.LANCZOS)
    off = (fs - cs) // 2
    fg.paste(ch, (off, off))
    fg.save(os.path.join(d, 'ic_launcher_foreground.png'))
# in-app assets
app_assets = os.path.join(root, 'app', 'assets')
src.resize((256, 256), Image.LANCZOS).save(os.path.join(app_assets, 'icon.png'))
src.resize((512, 512), Image.LANCZOS).save(os.path.join(root, 'brand', 'icon-512.png'))
print('icons done')
