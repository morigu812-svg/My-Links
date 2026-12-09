from pathlib import Path
from PIL import Image, ImageOps
import sys, tempfile, os

def resize(root):
    paths = sorted(p for p in root.iterdir() if p.is_file() and p.suffix.lower() in {'.webp', '.jpg', '.jpeg', '.png'})
    if not paths:
        raise RuntimeError('No thumbnail images found')
    before = sum(p.stat().st_size for p in paths)
    changed = 0
    for p in paths:
        with Image.open(p) as src:
            fmt = src.format
            im = ImageOps.exif_transpose(src)
            if max(im.size) <= 720:
                continue
            im.thumbnail((720, 720), Image.Resampling.LANCZOS)
            if fmt == 'JPEG':
                im = im.convert('RGB')
            opts = {'quality': 72, 'method': 6} if fmt == 'WEBP' else {'quality': 78, 'optimize': True, 'progressive': True} if fmt == 'JPEG' else {'optimize': True}
            fd, tmp = tempfile.mkstemp(dir=root, suffix='.tmp')
            os.close(fd)
            try:
                im.save(tmp, format=fmt, **opts)
                with Image.open(tmp) as result:
                    result.load()
                    assert max(result.size) <= 720 and result.format == fmt
                os.replace(tmp, p)
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
            changed += 1
    for p in paths:
        with Image.open(p) as im:
            im.load()
            assert max(ImageOps.exif_transpose(im).size) <= 720, p
    after = sum(p.stat().st_size for p in paths)
    print(f'{changed}/{len(paths)} resized; {before:,} -> {after:,} bytes')

if __name__ == '__main__':
    resize(Path(sys.argv[1] if len(sys.argv) > 1 else 'assets/site-thumbnails'))
