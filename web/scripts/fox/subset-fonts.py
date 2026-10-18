#!/usr/bin/env python3
"""Regenerate the FoxAPI Chinese display font subsets.

The FoxAPI home page and console overview set their headings in 'Fox Serif SC'
(Noto Serif SC Bold), and the hero light field draws its words with 'Fox Sans
SC' (Noto Sans SC Black). Both faces are subsets that contain only the
characters of our own copy, so they stay small (see src/styles/fox/fonts.css).

Run this from web/ after changing any zh / zh-TW text used by the FoxAPI
features (src/features/fox-home, src/features/fox-overview, src/components/fox)
or the console headings listed in SERIF_EXTRA_KEYS:

    python3 scripts/fox/subset-fonts.py

Requirements: pip install fonttools brotli

The source fonts (SIL Open Font License 1.1) are downloaded once from the
official noto-cjk repository into ~/.cache/fox-fonts. Pass --serif and --sans
to use local copies instead. The subsets keep the copyright and license name
records, as the OFL requires for modified versions.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

WEB_ROOT = Path(__file__).resolve().parents[2]
LOCALES = WEB_ROOT / 'src' / 'i18n' / 'locales'
FONT_DIR = WEB_ROOT / 'src' / 'assets' / 'fox' / 'fonts'
FOX_SOURCES = [
    WEB_ROOT / 'src' / 'features' / 'fox-home',
    WEB_ROOT / 'src' / 'features' / 'fox-overview',
    WEB_ROOT / 'src' / 'components' / 'fox',
]

SERIF_URL = 'https://github.com/notofonts/noto-cjk/raw/main/Serif/SubsetOTF/SC/NotoSerifSC-Bold.otf'
SANS_URL = 'https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/SC/NotoSansSC-Black.otf'
CACHE_DIR = Path.home() / '.cache' / 'fox-fonts'

# Headline copy is shown in Simplified and Traditional Chinese.
SERIF_LOCALES = ('zh', 'zh-TW')
# Console headings set in the serif outside the folders above: display page
# titles (SectionPageLayout display), drawer titles and receipt totals.
SERIF_EXTRA_KEYS = (
    'API Keys',
    'Usage Logs',
    'Task Logs',
    'Wallet',
    'Model Square',
    'Create API Key',
    'Update API Key',
    'Key created',
    'Call details',
    'Log Details',
    'Total',
    'Refund',
    'Top-up',
    'Unlimited',
)
# Words drawn by the hero light field that Public Sans cannot render.
HERO_KEYS = ('Qwen', 'Video')
HERO_LOCALES = ('zh', 'zh-TW', 'ja', 'ru')

PUNCTUATION = '，。、：；！？“”‘’（）《》「」『』·—…'
WIDE_CHAR = re.compile(r'[—‘’“”…→　-〿㐀-䶿一-鿿＀-￯]')
NON_LATIN_LETTER = re.compile(r'[Ѐ-ӿ぀-ヿ㐀-䶿一-鿿]')
STRING_LITERAL = re.compile(r"'((?:\\.|[^'\\\n])*)'|\"((?:\\.|[^\"\\\n])*)\"|`((?:\\.|[^`\\$])*)`")


def load_translation(locale: str) -> dict[str, str]:
    with open(LOCALES / f'{locale}.json', encoding='utf-8') as handle:
        return json.load(handle)['translation']


def source_literals() -> set[str]:
    """Every string literal in the FoxAPI feature sources (keys are a subset)."""
    literals: set[str] = set()
    for root in FOX_SOURCES:
        for path in root.rglob('*'):
            if path.suffix not in ('.ts', '.tsx'):
                continue
            for match in STRING_LITERAL.finditer(path.read_text(encoding='utf-8')):
                text = next(group for group in match.groups() if group is not None)
                literals.add(text.replace("\\'", "'").replace('\\"', '"'))
    return literals


def serif_characters() -> str:
    literals = source_literals() | set(SERIF_EXTRA_KEYS)
    chars: set[str] = set(PUNCTUATION)
    for locale in SERIF_LOCALES:
        translation = load_translation(locale)
        for key in literals:
            value = translation.get(key)
            if isinstance(value, str):
                chars.update(WIDE_CHAR.findall(value))
    return ''.join(sorted(chars))


def sans_characters() -> str:
    chars: set[str] = set()
    for locale in HERO_LOCALES:
        translation = load_translation(locale)
        for key in HERO_KEYS:
            chars.update(NON_LATIN_LETTER.findall(translation.get(key, '')))
    return ''.join(sorted(chars))


def ensure_font(path: str | None, url: str) -> Path:
    if path:
        return Path(path)
    target = CACHE_DIR / url.rsplit('/', 1)[-1]
    if not target.exists():
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        print(f'Downloading {url}')
        urllib.request.urlretrieve(url, target)
    return target


def build_subset(source: Path, output: Path, text: str) -> None:
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    options.hinting = False
    options.desubroutinize = True
    # Keep copyright (0), names (1-6), license description and URL (13, 14).
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    font = subset.load_font(str(source), options)
    covered = set(font.getBestCmap())
    missing = sorted({char for char in text if ord(char) not in covered})
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    subset.save_font(font, str(output), options)
    print(f'{output.relative_to(WEB_ROOT)}: {len(text)} characters, {output.stat().st_size} bytes')
    if missing:
        print(f'  not in the source font (system fallback): {"".join(missing)}')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--serif', help='path to NotoSerifSC-Bold.otf')
    parser.add_argument('--sans', help='path to NotoSansSC-Black.otf')
    args = parser.parse_args()

    FONT_DIR.mkdir(parents=True, exist_ok=True)
    build_subset(ensure_font(args.serif, SERIF_URL), FONT_DIR / 'fox-serif-sc-bold.woff2', serif_characters())
    build_subset(ensure_font(args.sans, SANS_URL), FONT_DIR / 'fox-sans-sc-black.woff2', sans_characters())

    # Sanity check: the subsets must keep the license records.
    for name in ('fox-serif-sc-bold.woff2', 'fox-sans-sc-black.woff2'):
        names = TTFont(str(FONT_DIR / name))['name']
        if not names.getDebugName(0) or not names.getDebugName(13):
            print(f'{name}: copyright or license record missing', file=sys.stderr)
            return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
