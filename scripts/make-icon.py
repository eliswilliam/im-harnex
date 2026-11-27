"""Génère build/icon.ico (et build/icon.png) pour Im Harnex.

Le pictogramme reprend la marque de l'application : un carré arrondi
terracotta portant un monogramme « IM » crème. Tout est dessiné par calcul,
sans police, afin que le rendu soit identique sur n'importe quelle machine.

Usage : python scripts/make-icon.py
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

BUILD = Path(__file__).resolve().parent.parent / "build"
S = 1024  # résolution de travail (suréchantillonnage)
SCALE = S / 32.0  # les coordonnées d'origine sont exprimées sur une grille de 32

BG_TOP = (210, 106, 70)
BG_BOTTOM = (166, 73, 46)
INK = (255, 250, 246)


def lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))  # type: ignore[return-value]


def rounded_gradient(size: int, radius: float) -> Image.Image:
    """Carré arrondi rempli d'un dégradé vertical doux."""
    gradient = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pixels = gradient.load()
    for y in range(size):
        t = y / max(size - 1, 1)
        # léger adoucissement du dégradé vers le bas
        t = t * t * (3 - 2 * t)
        colour = lerp(BG_TOP, BG_BOTTOM, t)
        for x in range(size):
            pixels[x, y] = (*colour, 255)

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    gradient.putalpha(mask)
    return gradient


def draw_mark(size: int) -> Image.Image:
    image = rounded_gradient(size, 9.0 / 32.0 * size)
    draw = ImageDraw.Draw(image)

    stroke = 2.15 / 32.0 * size
    unit = size / 32.0

    # « I » : barre verticale
    i_top = (9.0 * unit, 10.3 * unit)
    i_bottom = (9.0 * unit, 21.7 * unit)

    # « M » : deux montants reliés par le V central
    m_points = [
        (14.2 * unit, 21.7 * unit),
        (14.2 * unit, 10.6 * unit),
        (19.0 * unit, 17.2 * unit),
        (23.8 * unit, 10.6 * unit),
        (23.8 * unit, 21.7 * unit),
    ]

    draw.line([i_top, i_bottom], fill=INK, width=round(stroke))
    draw.line(m_points, fill=INK, width=round(stroke), joint="curve")

    # extrémités arrondies
    radius = stroke / 2.0
    for point in (i_top, i_bottom, *m_points):
        draw.ellipse(
            (point[0] - radius, point[1] - radius, point[0] + radius, point[1] + radius),
            fill=INK,
        )

    # reflet discret en haut à gauche
    gloss = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gloss_draw = ImageDraw.Draw(gloss)
    gloss_draw.ellipse(
        (-size * 0.35, -size * 0.55, size * 0.95, size * 0.42),
        fill=(255, 255, 255, 26),
    )
    gloss_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(gloss_mask).rounded_rectangle(
        (0, 0, size - 1, size - 1), radius=9.0 / 32.0 * size, fill=255
    )
    gloss.putalpha(Image.composite(gloss.getchannel("A"), Image.new("L", (size, size), 0), gloss_mask))
    image = Image.alpha_composite(image, gloss)

    return image


def main() -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    master = draw_mark(S)
    master.save(BUILD / "icon.png", format="PNG")

    sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [master.resize((size, size), Image.LANCZOS) for size in sizes]
    frames[-1].save(
        BUILD / "icon.ico",
        format="ICO",
        sizes=[(size, size) for size in sizes],
        append_images=frames[:-1],
    )
    print(f"icône générée : {BUILD / 'icon.ico'}")


if __name__ == "__main__":
    main()
