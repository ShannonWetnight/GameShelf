import json, os, shutil, subprocess, sys, sysconfig
from functools import lru_cache
from math import pi, sin
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops, ImageFont

manifest = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
W, H = manifest['width'], manifest['height']
out_dir = Path(manifest['outputDir'])

def load_resized(path_str):
    im = Image.open(path_str).convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.Resampling.LANCZOS)
    return im

def build_accent_seeded_palette(im, colors=255):
    # Keep small status dots and profile badges vivid beside detailed artwork.
    accents = [
        (102, 197, 138),  # #66c58a healthy green dot
        (101, 217, 140),  # #65d98c Child role badge
        (255, 195, 79),   # #ffc34f Guardian gold
        (112, 184, 255),  # #70b8ff Adult blue
        (245, 158, 11),   # #f59e0b GameShelf amber
        (237, 183, 72),   # #edb748 degraded yellow
        (230, 107, 112),  # #e66b70 critical red
        (255, 35, 54),    # #ff2336 Rudolph nose / ribbon red
        (120, 239, 251),  # #78effb winter/neon cyan bulb
    ]
    # Reserve actual palette entries rather than relying on the cluster centers.
    sample = im.copy()
    sample.thumbnail((480, 270), Image.Resampling.BOX)
    count = colors - len(accents)
    pal = sample.quantize(colors=count, kmeans=1)
    pal.putpalette(pal.getpalette()[:3 * count] + [c for color in accents for c in color])
    return pal

def selective_dither(im, pal, threshold=12):
    clean = im.quantize(palette=pal, dither=Image.Dither.NONE)
    error = ImageChops.difference(im, clean.convert('RGB')).convert('L')
    art = error.point(lambda v: 255 if v >= threshold else 0)
    textured = im.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG)
    clean.paste(textured, mask=art)
    return clean

def save_lean_png(im, dest):
    for colors in (256, 255, 216, 160, 128, 96, 80, 64):
        pal = build_accent_seeded_palette(im, colors)
        result = selective_dither(im, pal, 4) if colors == 256 else im.quantize(palette=pal, dither=0)
        result.save(dest, format='PNG', optimize=True)
        if dest.stat().st_size < 500000:
            return
    raise ValueError('PNG exceeds showcase budget: ' + str(dest))

# 1. Save crisp static showcase stills
for key, filename in [
    ('profiles', 'showcase-profiles.png'),
    ('library', 'showcase-library.png'),
    ('winter', 'showcase-winter.png'),
]:
    src = manifest['stills'].get(key)
    if src:
        save_lean_png(load_resized(src), out_dir / filename)

# 2. Assemble 2x2 real-screenshot Theme Showcase quad (showcase-themes.png)
quad = manifest['themeQuad']
canvas = Image.new('RGB', (W, H), '#0b1220')
draw = ImageDraw.Draw(canvas)
hw, hh = W // 2, H // 2
for face in ('segoeuib.ttf', 'DejaVuSans-Bold.ttf', 'Arial Bold.ttf'):
    try:
        font = ImageFont.truetype(face, max(12, H // 45))
        break
    except OSError:
        font = ImageFont.load_default()
for i, (name, title) in enumerate([
    ('classic', 'GameShelf Classic'), ('light', 'Light'),
    ('dark', 'Dark'), ('winter', 'Winter Frost'),
]):
    x, y = i % 2 * hw, i // 2 * hh
    tile = load_resized(quad[name]).resize((hw - 6, hh - 6), Image.Resampling.LANCZOS)
    canvas.paste(tile, (x + 3, y + 3))
    left, bottom = x + 24, y + hh - 24
    right = left + draw.textlength(title, font=font) + 42
    draw.rounded_rectangle((left, bottom - 48, right, bottom), 24, fill='#101b2e', outline='#52617a')
    draw.text((left + 21, bottom - 26), title, font=font, anchor='lm', fill='#ffcc70')
save_lean_png(canvas, out_dir / 'showcase-themes.png')

# The shelf stays edge to edge. Cut closer for actions that otherwise occupy
# a small part of the screen. Anchors are fractions of the available crop.
def stage(entry):
    scene = entry['scene']
    scale, x, y = {
        'download': (2.35, .13, .73),
        'library-health': (1.55, .5, .5),
        'dice-shuffle': (1.42, .5, .23),
        'details': (2, .5, .5),
        'details-editor': (1.39, .5, .5),
        'playlist': (1.76, .5, .5),
        'settings': (1.07, .5, .5),
        'management': (2.1, .5, .5),
    }.get(scene, (1, .5, .5))
    art = Image.open(entry['file']).convert('RGB')
    dx, dy = (1-1/scale)*art.width, (1-1/scale)*art.height
    box = (x*dx, y*dy, art.width-(1-x)*dx, art.height-(1-y)*dy)
    return art.resize((W,H), Image.Resampling.LANCZOS, box=box)

# All timings are in 30 fps frames. The GIF samples the same edit.
def storyboard():
    groups = {}
    for frame in manifest['frames']:
        groups.setdefault(frame['scene'], []).append(frame)

    def shot(scene, caption, length=72, index=0):
        return dict(groups[scene][index], caption=caption, length=length, position=index)

    yield shot('library-grid', 'Pick a game', 54)
    if 'download' in groups:
        yield shot('download', 'One click. No sign-in.', 72)
    yield shot('details', 'Download individual files', 54, -1)
    yield shot('playlist', 'Bundle a playlist into one ZIP')
    yield shot('library-grid', 'Sort your shelves', 54, -2)
    yield shot('library-health', 'Check library health', 54)
    for i in range(len(groups['list-view'])):
        yield shot('list-view', 'Search across libraries', 36 if not i or i == len(groups['list-view']) - 1 else 6, i)
    for i in range(len(groups['dice-shuffle'])):
        yield shot('dice-shuffle', 'Roll the dice', 54 if i == len(groups['dice-shuffle']) - 1 else 3, i)
    yield shot('details', 'Explore game details', 54)
    for i in range(len(groups.get('details-editor', []))):
        yield shot('details-editor', 'Fine-tune your covers', 36 if i in (0, len(groups['details-editor']) - 1) else 9, i)
    yield shot('settings', 'Customize your shelf', 54)
    yield shot('profiles', 'Optional family profiles')
    yield shot('management', 'Family controls', 54, -1)
    yield shot('theme-light', 'Choose your theme', 36)
    yield shot('theme-dark', 'Choose your theme', 36)
    yield shot('winter-shelf', 'Winter Frost', 36)
    for i in range(len(groups['theme-winter'])):
        yield shot('theme-winter', 'Winter Frost' if i < 84 else '', 1, i)
    yield dict(scene='more', length=72)
    yield dict(scene='end', length=126)


def face(size, bold=True):
    for name in (('segoeuib.ttf', 'DejaVuSans-Bold.ttf', 'Arial Bold.ttf') if bold else
                 ('segoeui.ttf', 'DejaVuSans.ttf', 'Arial.ttf')):
        try:
            return ImageFont.truetype(name, round(size * H / 1080))
        except OSError:
            pass
    return ImageFont.load_default(size=round(size * H / 1080))


def caption_layer(title):
    # Taper the navy scrim off before the center of the shelf.
    u = H / 1080
    font = face(48)
    w = round(font.getlength(title) + 240*u)
    h = round(210*u)
    layer = Image.new('RGBA', (w, h), '#081221')
    alpha = Image.linear_gradient('L').rotate(90).resize((w, h))
    layer.putalpha(alpha.point(lambda x: min(246, (255-x)*4)))
    pen = ImageDraw.Draw(layer)
    pen.rounded_rectangle((66*u, 39*u, 72*u, 149*u), radius=3*u, fill='#ffbb42')
    pen.text((100*u, 54*u), 'G A M E S H E L F', font=face(24), anchor='lm', fill='#ffc353')
    pen.text((98*u, 113*u), title, font=font, anchor='lm', fill='#f6f9ff')
    return layer


@lru_cache(maxsize=2)
def title_card(scene):
    # Carry the actual Winter Frost landscape through both titles. Fade out
    # browser controls at the horizon of the header without cropping the gifts.
    final = next(f for f in reversed(manifest['frames']) if f['scene'] == 'theme-winter')
    # Exclude the vertical scrollbar at the edge of the captured viewport.
    scene_frame = stage(final)
    panel = scene_frame.crop((0, 0, W-round(.005*W), H)).resize((W,H))
    navy = Image.new('RGB', (W, H), '#0a172c')
    veil = Image.linear_gradient('L').resize((W, H)).point(
        lambda v: max(26, min(255, 255 - (v - 29)*3)))
    panel.paste(navy, mask=veil)
    u = min(W/1920, H/1080)
    x, y = round(.465*W), round(.45*H)
    # Keep the moving lights out of the letterforms.
    shade = Image.radial_gradient('L').point(lambda v: max(0, min(190, 370-2*v)))
    sw, sh = round(1480*u), round(900*u)
    panel.paste(navy.crop((0,0,sw,sh)), (x-sw//2, y-sh//2), shade.resize((sw,sh)))
    if scene == 'more':
        y += round(57*u)
    pen = ImageDraw.Draw(panel)
    gold = '#ffd279'

    def center(text, offset, font, color):
        bounds = pen.textbbox((0,0), text, font=font)
        pen.text((x-(bounds[0]+bounds[2])/2, y+offset*u-(bounds[1]+bounds[3])/2),
                 text, font=font, fill=color, stroke_width=round(2*u), stroke_fill='#122037')

    # A shared separator stays in place as the second line resolves.
    for side in (-1, 1):
        pen.line((x+side*38*u, y, x+side*245*u, y), fill='#dbaa62', width=max(1, round(2*u)))
    sparkle(pen, x, y, 23*u, gold)
    if scene == 'more':
        center('And so much more\u2026', -105, face(100), '#fff5dc')
    else:
        icon = Image.open(Path(__file__).resolve().parents[1] / 'images/gameshelf_icon.png').convert('RGBA')
        icon = icon.resize((round(138*u), round(138*u)), Image.Resampling.LANCZOS)
        font = face(112)
        left = round(x - (font.getlength('GameShelf v2.2') + 162*u)/2)
        panel.paste(icon, (left, round(y-188*u)), icon)
        pen.text((left+162*u, y-126*u), 'GameShelf', font=font, anchor='lm', fill='#f5f9ff')
        pen.text((left+162*u+font.getlength('GameShelf '), y-126*u), 'v2.2', font=font, anchor='lm', fill=gold)
        try:
            script = ImageFont.truetype('segoescb.ttf', round(104*u))
        except OSError:
            script = face(100)
        center('Merry Christmas!', 121, script, gold)
        center('From all of us at GameShelf', 243, face(46, False), '#f5f9ff')
    return panel


def sparkle(pen, x, y, size, color):
    pen.polygon([(x+a*size, y+b*size) for a,b in (
        (0,-1.3), (.2,-.2), (1,0), (.2,.2), (0,1.3), (-.2,.2), (-1,0), (-.2,-.2))], fill=color)


def twinkle(panel, frame):
    image = panel.copy()
    pen = ImageDraw.Draw(image, 'RGBA')
    for i, (x, y) in enumerate(((.17,.35), (.75,.27), (.27,.18), (.70,.68), (.22,.63), (.875,.42))):
        pulse = (.5+.5*sin(frame*.08+i*2.4))**3
        sparkle(pen, W*x, H*y, (5+15*pulse)*H/1080, (255,226,154,round(220*pulse)))
    return image


def compose(entry, caption=True):
    if entry['scene'] in ('more', 'end'):
        return title_card(entry['scene'])
    image = stage(entry)
    if caption and entry['caption']:
        layer = caption_layer(entry['caption'])
        image.paste(layer, (0, H-layer.height), layer)
    return image


def gif_edit():
    for entry in storyboard():
        if entry['scene'] == 'theme-winter':
            # Skip the cover dissolve in the bandwidth-limited inline cut.
            position = entry['position']
            if position < 25 or (position-25) % 3:
                continue
            yield dict(entry, duration=100)
        else:
            yield dict(entry, duration=round(entry['length'] * 100 / 3))


# The wipe writes each strip once. A full dissolve would re-encode every
# detailed cover on every step. Use local palettes and keep unchanged pixels.
def encode_gif(dest):
    from PIL import GifImagePlugin
    with dest.open('wb') as stream:
        def write(tile, x, y, ms, first=False):
            if first:
                stream.writelines(GifImagePlugin.getheader(tile, info={'loop': 0})[0])
            stream.writelines(GifImagePlugin.getdata(tile, (x, y), duration=ms,
                disposal=1, transparency=255, include_color_table=not first))

        previous = previous_scene = None
        entries = list(gif_edit())
        winter_start = next(i for i,e in enumerate(entries) if e['scene'] == 'theme-winter')
        for index, entry in enumerate(entries):
            scene, duration = entry['scene'], entry['duration']
            image = compose(entry)
            if scene == 'theme-winter' and entry['position'] >= 241:
                t = (entry['position'] - 240) / 30
                image = Image.blend(image, title_card('more'), t*t*(3-2*t))
            change = scene != previous_scene
            if change or scene in ('dice-shuffle', 'details') or (scene == 'theme-winter' and entry['position'] >= 241):
                colors = 96 if scene in ('library-grid', 'theme-dark', 'theme-light', 'winter-shelf', 'dice-shuffle') else 144
                if scene == 'theme-winter' and entry['position'] >= 241:
                    colors = 40
                palette = build_accent_seeded_palette(image, colors)
            if previous is None:
                write(image.quantize(palette=palette, dither=0), 0, 0, duration, True)
            else:
                delta = ImageChops.difference(image, previous)
                r, g, b = delta.split()
                # Tolerate tiny variations only while cards and flakes move.
                # Compare all channels on the resting UI to prevent ghosting.
                threshold = 0
                if scene == 'dice-shuffle' and not change and duration <= 100:
                    threshold = 14
                flying = scene == 'theme-winter'
                clearing = flying and (entry['position'] >= 241 or entry['position'] == 85)
                if flying and not change:
                    threshold = 0 if clearing else 41
                distance = ImageChops.lighter(r, ImageChops.lighter(g, b))
                changed = distance.point(lambda v: 255 if v > threshold else 0)
                # The antialiased antlers and reins leave faint trails if they
                # use the same change threshold as distant snow.
                if flying and not change:
                    flight = (0, round(.20*H), W, round(.43*H))
                    changed.paste(distance.crop(flight).point(lambda v: 255 if v > 7 else 0), flight)
                # Sample the full sky at a lower cadence than the moving team.
                # Flashing lights, snow and the landscape need fewer updates.
                if flying and not change and not clearing and (index-winter_start) % 4:
                    focus = Image.new('L', (W,H))
                    pen = ImageDraw.Draw(focus)
                    pen.rectangle((0, .20*H, W, .43*H), fill=255)
                    pen.rectangle((.76*W, .43*H, W, H), fill=255)
                    changed = ImageChops.multiply(changed, focus)
                bounds = changed.getbbox()
                if not bounds:
                    pause = Image.new('P', (1, 1), 255)
                    pause.putpalette(palette.getpalette())
                    write(pause, 0, 0, duration)
                    continue
                x, y = bounds[:2]
                crop = image.crop(bounds)
                tile = crop.quantize(palette=palette, dither=0)
                tile.paste(255, mask=ImageChops.invert(changed.crop(bounds)))
                reveal = change and scene not in ('theme-winter', 'more', 'dice-shuffle')
                if reveal:
                    steps = 8
                    start = 0
                    for step in range(1, steps + 1):
                        t = step / steps
                        end = round(tile.width * t * t * (3 - 2 * t))
                        if end > start:
                            write(tile.crop((start, 0, end, tile.height)), x + start, y,
                                  duration if step == steps else 30)
                            start = end
                else:
                    write(tile, x, y, duration)
                image = Image.composite(image, previous, changed)
            previous, previous_scene = image, scene
        stream.write(b';')

def score(path, frames, winter, finale):
    """Original 100 bpm cue. One beat spans 18 frames."""
    import wave
    import numpy as np

    rate = 48000
    audio = np.zeros((frames * rate // 30, 2))
    rng = np.random.default_rng(22)

    def note(start, pitch, length, gain, pan=0, voice='bell'):
        pos = round(start * rate / 30)
        segment = audio[pos:pos+round(length*rate)]
        t = np.arange(len(segment)) / rate
        phase = 2*pi*440*2**((pitch-69)/12)*t
        if voice == 'pad':
            signal = np.sin(phase) + .45*np.sin(phase*1.004) + .2*np.sin(phase*2)
            signal *= np.sin(pi*t/length)**1.6
        elif voice == 'beat':
            signal = np.sin(2*pi*(52*t + 2.1*(1-np.exp(-38*t)))) * np.exp(-12*t)
        elif voice == 'hat':
            signal = rng.normal(size=len(t))*np.exp(-45*t)
        else:
            signal = np.sin(phase) + .33*np.sin(phase*2.005)*np.exp(-t*3) + .16*np.sin(phase*3.99)
            signal *= np.exp(-5*t/length)
        signal *= gain * np.minimum(1, t*250) * np.minimum(1, (length-t)*50)
        segment[:, 0] += signal*(1-pan)
        segment[:, 1] += signal*(1+pan)

    chords = [(50,57,62,66,69), (45,57,61,64,71), (47,54,59,62,66), (43,55,59,62,69)]
    for bar, start in enumerate(range(0, finale, 72)):
        chord = chords[bar % 4]
        for i, pitch in enumerate(chord):
            note(start, pitch, 3, .091 if i else .19, (i-2)*.18, 'pad')
        for j, key in enumerate((2,3,4,3,1,4,3,2)):
            snowy = start+j*9 >= winter
            if snowy and j % 2:
                continue
            note(start+j*9, chord[key]+(12 if snowy else 0), 1.7 if snowy else .7, .085, .28*(-1)**j)
        if start < winter:
            for j in range(4):
                note(start+j*18, 0, .5, .31 if j%2 == 0 else .17, voice='beat')
                note(start+j*18+9, 0, .13, .043, .25, 'hat')
                note(start+j*18, chord[0]-12, .58, .17)
    for i, pitch in enumerate((38,50,57,62,66,69,74)):
        note(finale+i*2, pitch, 3.5, .12, (i-3)*.13, 'pad')
        note(finale+i*2, pitch+12, 2.8, .105)
    for delay, gain in ((.19,.14),(.39,.09)):
        n = round(delay*rate)
        audio[n:] += gain*audio[:-n, ::-1]
    audio[-2*rate:] *= np.linspace(1,0,2*rate)[:,None]
    audio = np.tanh(audio*1.5)
    with wave.open(str(path), 'wb') as stream:
        stream.setparams((2, 2, rate, 0, 'NONE', ''))
        stream.writeframes((audio*28000).astype('<i2').tobytes())


def render_video(target):
    import imageio_ffmpeg
    edit = list(storyboard())
    frames = sum(e['length'] for e in edit)
    winter = next(i for i,e in enumerate(edit) if e['scene'] == 'theme-winter')
    soundtrack = scratch / 'score.wav'
    score(soundtrack, frames, sum(e['length'] for e in edit[:winter]), frames-edit[-1]['length'])
    command = [imageio_ffmpeg.get_ffmpeg_exe(), '-loglevel', 'error', '-y',
               '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30',
               '-i', '-', '-i', str(soundtrack), '-c:v', 'libx264', '-crf', '16',
               '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
               '-movflags', '+faststart', str(target)]
    more = title_card('more')
    previous = last_scene = None
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for entry in edit:
            scene, length = entry['scene'], entry['length']
            base = compose(entry, caption=False)
            layer = caption_layer(entry['caption']) if entry.get('caption') else None
            push = length >= 36 and scene not in ('details-editor', 'list-view', 'winter-shelf', 'more', 'end')
            if layer and not push:
                base.paste(layer, (0, H-layer.height), layer)
            for i in range(length):
                image = base
                if scene == 'theme-winter':
                    # The snow and sleigh continue moving through the dissolve.
                    t = min(1, max(0, (entry['position']-231)/38))
                    if t:
                        image = Image.blend(base, more, t*t*(3-2*t))
                elif push:
                    # A slow push into each held shot, with a soft cut on the beat.
                    k = .012 * (1 - (1-i/length)**2)
                    image = base.resize((W,H), Image.Resampling.BICUBIC,
                                        box=(W*k,H*k,W*(1-k),H*(1-k)))
                    if layer:
                        image.paste(layer, (0, H-layer.height), layer)
                if previous and scene != last_scene and (push or scene == 'end') and i < 9:
                    t = (i+1)/9
                    image = Image.blend(previous, image, t*t*(3-2*t))
                if scene in ('more', 'end'):
                    image = twinkle(image, i + (72 if scene == 'end' else 0))
                if scene == 'end' and i >= length-18:
                    image = Image.blend(image, Image.new('RGB', (W,H)), (i+1-length+18)/18)
                encoder.stdin.write(image.tobytes())
            previous, last_scene = image, scene
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError('Failed to encode the showcase trailer')


# Only replace the published GIF once a complete encode fits the budget.
scratch = Path(sys.argv[1]).parent
source = scratch / 'full.gif'
encode_gif(source)
result = source
if source.stat().st_size > 9500000:
    binary = os.environ.get('GIFSICLE_BIN') or shutil.which('gifsicle')
    if not binary:
        for scheme in (sysconfig.get_default_scheme(), sysconfig.get_preferred_scheme('user')):
            candidate = Path(sysconfig.get_path('scripts', scheme=scheme)) / ('gifsicle.exe' if os.name == 'nt' else 'gifsicle')
            if candidate.is_file():
                binary = str(candidate)
                break
    if not binary:
        raise RuntimeError('Full HD compression needs Gifsicle. Install gifsicle-bin or set GIFSICLE_BIN.')
    result = scratch / 'inline.gif'
    for loss in (35, 55, 80):
        subprocess.run([binary, '--lossy=' + str(loss), '-o', str(result), str(source)], check=True)
        if result.stat().st_size <= 9500000:
            break
if result.stat().st_size >= 10000000:
    raise ValueError(f'GIF exceeds GitHub inline budget: {result.stat().st_size}')
shutil.copyfile(result, out_dir / 'gameshelf_showcase.gif')

if manifest.get('video'):
    render_video(manifest['video'])

summary = {}
for name in [
    'gameshelf_showcase.gif',
    'showcase-profiles.png',
    'showcase-library.png',
    'showcase-themes.png',
    'showcase-winter.png',
]:
    p = out_dir / name
    if p.is_file():
        im = Image.open(p)
        summary[name] = {
            'bytes': p.stat().st_size,
            'size': list(im.size),
            'frames': getattr(im, 'n_frames', 1),
        }
print(json.dumps(summary, indent=2))
