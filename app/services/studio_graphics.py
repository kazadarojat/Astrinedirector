"""Render original motion graphics and cover art for prompt-based projects."""

from functools import lru_cache
from pathlib import Path
import os

from PIL import Image, ImageColor, ImageDraw, ImageFont

from app import paths


PALETTES = {
    "nature": ("#172c29", "#a5e4aa"), "city": ("#262142", "#e0bdfd"),
    "technology": ("#122d42", "#9ee6fa"), "product": ("#3b211d", "#ffc4a4"),
    "people": ("#382f23", "#ffe0a6"), "abstract": ("#27263d", "#b9c4fe"),
}


@lru_cache(maxsize=2)
def _font_candidates(bold):
    system = Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts"
    return (
        paths.resource_directory("fonts") / ("BeVietnamPro-Bold.ttf" if bold else "BeVietnamPro-Medium.ttf"),
        system / ("arialbd.ttf" if bold else "arial.ttf"),
        Path("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
    )


def font(size, bold=False):
    for candidate in _font_candidates(bold):
        try:
            return ImageFont.truetype(str(candidate), size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def fit_lines(draw, text, width, face):
    rows = []
    for word in text.split():
        if rows and draw.textlength(f"{rows[-1]} {word}", font=face) <= width:
            rows[-1] += " " + word
        else:
            rows.append(word)
    return rows


def artwork(filepath, size, title, detail="", motif="abstract", kicker=""):
    width, height = size
    base, accent = PALETTES.get(motif, PALETTES["abstract"])
    canvas = Image.new("RGB", size, base)
    draw = ImageDraw.Draw(canvas)
    small_side = min(size)
    unit = small_side / 10
    x, y = width * .79, height * .30
    ink = "#f9f7f1"
    art_line = tuple(round(a * .48 + b * .52) for a, b in zip(ImageColor.getrgb(base), ImageColor.getrgb(accent)))
    if motif in {"city", "technology", "product"}:
        for index, rise in enumerate([.8, 1.55, 2.3, 1.8, 1.2]):
            left = x - 3 * unit + index * unit * .8
            draw.rounded_rectangle((left, y + unit * (1.2 - rise), left + unit * .52, y + unit * 1.25),
                                   radius=max(2, int(unit * .08)), outline=art_line, width=max(2, int(unit * .035)))
    else:
        for index in range(4):
            radius = unit * (1.1 + index * .35)
            draw.arc((x-radius, y-radius, x+radius, y+radius), 165 + index * 17, 415 - index * 10,
                     fill=art_line, width=max(2, int(unit * .04)))
        draw.ellipse((x-unit*.18, y-unit*.18, x+unit*.18, y+unit*.18), fill=accent)
    for index in range(12):
        dot_x = width * .56 + unit * .32 * index
        draw.ellipse((dot_x, height * .70, dot_x + 3, height * .70 + 3), fill=art_line)
    margin = int(width * .11)
    content_width = width - margin * 2
    draw.rectangle((margin, height * .15, margin + small_side * .12, height * .16), fill=accent)
    if kicker:
        draw.text((margin, height * .19), kicker, font=font(int(small_side * .034), True), fill=accent)
    title_size = int(small_side * .104)
    while title_size > int(small_side * .045):
        face = font(title_size, True)
        lines = fit_lines(draw, title, content_width, face)
        if len(lines) <= 3 and all(draw.textlength(line, font=face) <= content_width for line in lines):
            break
        title_size -= 3
    face = font(title_size, True)
    lines = fit_lines(draw, title, content_width, face)
    top = int(height * .48) - int(len(lines) * title_size * .56)
    # Darken the area behind titles to retain contrast on the illustration.
    draw.multiline_text((margin, top), "\n".join(lines[:4]), fill=ink, font=face,
                        spacing=int(title_size * .12), stroke_width=2, stroke_fill=base)
    if detail:
        caption = font(int(small_side * .04))
        rows = fit_lines(draw, detail, content_width, caption)
        draw.multiline_text((margin, height * .73), "\n".join(rows[:3]), font=caption, fill=accent,
                            spacing=int(small_side * .012), stroke_width=1, stroke_fill=base)
    canvas.save(filepath, quality=90)
