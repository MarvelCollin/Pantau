import io
from pathlib import Path

HERE = Path(__file__).parent
FINAL = HERE.parent / 'final'
REST = (HERE / 'antau.txt').read_text()

TEAL, EMBER, LAVA, AQUA, PAPER, WHITE, BLACK = '#1f4d55', '#f2874b', '#c8582a', '#bfe3e8', '#e4edee', '#ffffff', '#000000'
BODY = 'M50 38A18 18 0 0 1 68 20H132A74 74 0 0 1 132 168H106V218A18 18 0 0 1 88 236H68A18 18 0 0 1 50 218Z'
PEAK = 'M115 60Q128 68 141 60Q147 100 174 126H82Q109 100 115 60Z'
PEAK_SMALL = 'M111 55Q128 66 145 55Q150 98 180 130H76Q106 98 111 55Z'
CENTRE = 'translate(4 0)'
RATIO, TUCK, UNIT = 1.25, 14, .19


def mark(body, peak=None, small=False):
    hole = PEAK_SMALL if small else PEAK
    filled = f'<path fill="{peak}" d="{hole}"/>' if peak else ''
    return f'{filled}<path fill="{body}" fill-rule="evenodd" d="{BODY}{hole}"/>'


def svg(width, height, inner):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:g} {height:g}" width="{width:g}" height="{height:g}"><title>Pantau</title>{inner}</svg>'


def symbol(*args, **kwargs):
    return svg(256, 256, f'<g transform="{CENTRE}">{mark(*args, **kwargs)}</g>')


def lockup(body, peak, word):
    k = 660 * RATIO / 216
    margin = 40
    baseline = margin + 660 * RATIO * UNIT
    letters = 156 * k + TUCK - 633.2
    width = 2 * margin + (letters + 3389) * UNIT
    drawn = f'<g transform="translate({margin} {baseline:g}) scale({UNIT})"><g transform="translate({-50 * k:g} {-236 * k:g}) scale({k:g})">{mark(body, peak)}</g><path fill="{word}" transform="translate({letters:g} 0)" d="{REST}"/></g>'
    return svg(round(width), round(baseline + margin), drawn)


def tile(radius, scale=.86):
    shift = 128 - 128 * scale
    return svg(256, 256, f'<rect width="256" height="256" rx="{radius}" fill="{TEAL}"/><g transform="translate({shift + 1:g} {shift:g}) scale({scale})">{mark("#f6f9f8", LAVA, small=True)}</g>')


files = {
    'pantau-symbol': symbol(TEAL, EMBER),
    'pantau-symbol-small': symbol(TEAL, EMBER, small=True),
    'pantau-symbol-reversed': symbol(AQUA, LAVA),
    'pantau-symbol-small-reversed': symbol(AQUA, LAVA, small=True),
    'pantau-symbol-black': symbol(BLACK),
    'pantau-symbol-white': symbol(WHITE),
    'pantau-symbol-teal': symbol(TEAL),
    'pantau-lockup': lockup(TEAL, EMBER, TEAL),
    'pantau-lockup-reversed': lockup(AQUA, LAVA, PAPER),
    'pantau-lockup-black': lockup(BLACK, None, BLACK),
    'pantau-lockup-white': lockup(WHITE, None, WHITE),
    'pantau-app-icon': tile(56),
    'pantau-app-icon-square': tile(0, .66),
}
for name, content in files.items():
    io.open(FINAL / f'{name}.svg', 'w', encoding='utf-8', newline='\n').write(content + '\n')
