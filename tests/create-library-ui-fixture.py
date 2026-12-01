"""Create the disposable local library for library-flows-live.cjs; never overwrite it."""
from pathlib import Path
import struct
import zlib


def png(width, height, color):
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))
    rows = b''.join(b'\0' + bytes(tuple(min(255, v + (y % 12)) for v in color)) * width for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


root = Path(__file__).resolve().parents[1] / 'reports' / 'library-ui-fixture'
root.mkdir(parents=True, exist_ok=False)
aurora = root / 'Aurora Circuit'
(aurora / 'Install').mkdir(parents=True)
(aurora / 'Extras').mkdir()
(aurora / 'Install' / 'setup.txt').write_text('Disposable GameShelf installer fixture.\n', encoding='utf-8')
(aurora / 'Extras' / 'notes.txt').write_text('Disposable extras.\n', encoding='utf-8')
(aurora / 'cover.png').write_bytes(png(400, 600, (16, 70, 100)))
(aurora / 'alternate.png').write_bytes(png(600, 400, (100, 40, 110)))
long_game = root / 'The Extremely Long Adventure Title - Complete Collection With Bonus Chapters and Soundtrack'
long_game.mkdir()
(long_game / 'cover.png').write_bytes(png(400, 600, (20, 90, 55)))
(long_game / 'readme.txt').write_text('Disposable long-title fixture.\n', encoding='utf-8')
(root / 'No Artwork - Empty Library Entry').mkdir()
print(root)
