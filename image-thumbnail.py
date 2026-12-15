from PIL import Image, ImageOps
import sys, warnings
warnings.simplefilter('error', Image.DecompressionBombWarning)
Image.MAX_IMAGE_PIXELS = 80_000_000
with Image.open(sys.argv[1]) as src:
    src.seek(0)
    src.thumbnail((480, 320), Image.Resampling.LANCZOS)
    image = ImageOps.exif_transpose(src).convert('RGB')
    image.save(sys.argv[2], 'JPEG', quality=82, optimize=True)
