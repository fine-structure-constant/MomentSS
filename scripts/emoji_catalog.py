"""Rebuild the base-emoji catalog and pinned official art, without a runtime CDN."""
import concurrent.futures as futures
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'node_modules/.cache/emoji'
DEST = ROOT / 'public/emoji'
TW, FLUENT, CLDR = 'v17.0.3', '1ffb34c752ecf5d402f04cfb4b392c77f57c54bc', '46.1.0'
GROUPS = dict(zip(['Smileys & Emotion', 'People & Body', 'Animals & Nature', 'Food & Drink', 'Travel & Places', 'Activities', 'Objects', 'Symbols', 'Flags'], ['faces', 'people', 'nature', 'food', 'travel', 'activities', 'objects', 'symbols', 'flags']))


def read(url):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'MomentSS-artwork-build'}), timeout=35) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code == 404 or attempt == 2:
                raise
        except Exception:
            if attempt == 2:
                raise


def cached(name, url):
    path = CACHE / name
    if not path.exists():
        path.write_bytes(read(url))
    return path.read_bytes()


def key(value):
    return '-'.join(f'{ord(char):x}' for char in value)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    DEST.mkdir(exist_ok=True)
    legacy = {m[0]: m[1:] for m in re.findall(r"\['([^']+)', '([^']+)', '([^']+)', '([^']+)'\]", (ROOT / 'src/lib/emoji.ts').read_text(encoding='utf-8'))}
    annotations = {}
    for locale, language in [('zh-CN', 'zh'), ('zh-TW', 'zh-Hant'), ('en', 'en')]:
        annotations[locale] = {}
        for kind in ('annotations', 'annotationsDerived'):
            package = 'cldr-annotations-derived-full' if kind == 'annotationsDerived' else 'cldr-annotations-full'
            url = f'https://raw.githubusercontent.com/unicode-org/cldr-json/{CLDR}/cldr-json/{package}/{kind}/{language}/annotations.json'
            raw = json.loads(cached(f'cldr-{CLDR}-{kind}-{language}.json', url))
            annotations[locale].update(raw[kind]['annotations'])
    catalog, group = [], None
    for line in cached('emoji-test-16.txt', 'https://unicode.org/Public/emoji/16.0/emoji-test.txt').decode().splitlines():
        if line.startswith('# group: '):
            group = GROUPS.get(line.split(': ', 1)[1], 'people')
        match = re.match(r'^([0-9A-F ]+)\s*; fully-qualified\s*#\s*\S+\s+E[\d.]+\s+(.+)$', line)
        if not match:
            continue
        codes = [int(code, 16) for code in match[1].split()]
        value = ''.join(map(chr, codes))
        if any(0x1F3FB <= code <= 0x1F3FF for code in codes) and value not in legacy:
            continue
        names = {}
        for index, locale in enumerate(('zh-CN', 'zh-TW', 'en')):
            record = annotations[locale].get(value) or annotations[locale].get(value.replace('\ufe0f', ''), {})
            words = record.get('tts', []) + record.get('default', []) + ([legacy[value][index]] if value in legacy else [])
            names[locale] = ' '.join(dict.fromkeys(words)) or match[2]
        catalog.append({'value': value, 'category': group, 'names': names})
    tree = json.loads(cached(f'fluent-tree-{FLUENT}.json', f'https://api.github.com/repos/microsoft/fluentui-emoji/git/trees/{FLUENT}?recursive=1'))
    if tree.get('truncated'):
        raise RuntimeError('Fluent tree truncated')
    paths = {entry['path'] for entry in tree['tree']}
    metadata_paths = sorted(path for path in paths if path.endswith('/metadata.json'))

    def metadata(path):
        folder = path.split('/')[1]
        raw = json.loads(cached('metadata-' + urllib.parse.quote(folder, safe='') + '.json', f'https://raw.githubusercontent.com/microsoft/fluentui-emoji/{FLUENT}/' + urllib.parse.quote(path)))
        return folder, raw

    folders, colors = {}, {}
    with futures.ThreadPoolExecutor(max_workers=12) as pool:
        for index, (folder, meta) in enumerate(pool.map(metadata, metadata_paths)):
            if meta.get('glyph'):
                folders[key(meta['glyph']).replace('-fe0f', '')] = folder
            if (index + 1) % 300 == 0:
                print('Metadata', index + 1, '/', len(metadata_paths), flush=True)
    for path in sorted(paths):
        if '/Color/' in path and path.endswith('.svg'):
            colors[(path.split('/')[1], path.split('/')[2])] = path

    def download(entry):
        value = entry['value']; code = key(value)
        twcode = code if '\u200d' in value else code.replace('-fe0f', '')
        candidates = [('twemoji-v17', f'https://raw.githubusercontent.com/jdecked/twemoji/{TW}/assets/svg/{twcode}.svg')]
        base = ''.join(c for c in value if not 0x1F3FB <= ord(c) <= 0x1F3FF)
        folder = folders.get(key(base).replace('-fe0f', ''))
        path = colors.get((folder, 'Medium' if '\U0001f3fd' in value else 'Default')) or colors.get((folder, 'Color'))
        if path:
            candidates.append(('fluent-v1', f'https://raw.githubusercontent.com/microsoft/fluentui-emoji/{FLUENT}/' + urllib.parse.quote(path)))
        supported = []
        for style, url in candidates:
            target = DEST / style / (code + '.svg'); target.parent.mkdir(exist_ok=True)
            try:
                if not target.exists():
                    try:
                        payload = read(url)
                    except urllib.error.HTTPError as error:
                        if error.code == 404 and style == 'twemoji-v17' and '-fe0f' in twcode:
                            payload = read(f'https://raw.githubusercontent.com/jdecked/twemoji/{TW}/assets/svg/{twcode.replace("-fe0f", "")}.svg')
                        else:
                            raise
                    target.write_bytes(payload)
                supported.append(style)
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                print('Official asset unavailable', style, code, flush=True)
        return code, supported

    inventory = {'schema': 2, 'styles': {'twemoji-v17': [], 'fluent-v1': []}}
    with futures.ThreadPoolExecutor(max_workers=12) as pool:
        for index, (code, styles) in enumerate(pool.map(download, catalog)):
            for style in styles:
                inventory['styles'][style].append(code)
            if (index + 1) % 200 == 0:
                print('Artwork', index + 1, '/', len(catalog), flush=True)
    (ROOT / 'src/lib/emojiCatalog.json').write_text(json.dumps(catalog, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    (ROOT / 'src/lib/emojiAssets.json').write_text(json.dumps(inventory, separators=(',', ':')) + '\n', encoding='utf-8')
    for filename, url in [('Twemoji-LICENSE.txt', f'https://raw.githubusercontent.com/jdecked/twemoji/{TW}/LICENSE-GRAPHICS'), ('Fluent-LICENSE.txt', f'https://raw.githubusercontent.com/microsoft/fluentui-emoji/{FLUENT}/LICENSE'), ('Unicode-LICENSE.txt', f'https://raw.githubusercontent.com/unicode-org/cldr-json/{CLDR}/LICENSE')]:
        (DEST / filename).write_bytes(read(url))
    sources = {'unicode': {'version': '16.0', 'source': 'https://unicode.org/Public/emoji/16.0/emoji-test.txt'}, 'cldr': {'revision': CLDR, 'source': 'https://github.com/unicode-org/cldr-json', 'license': 'Unicode-3.0'}, 'twemoji': {'revision': TW, 'source': 'https://github.com/jdecked/twemoji', 'license': 'CC BY 4.0', 'attribution': 'Twemoji graphics by Twitter and jdecked contributors, unmodified'}, 'fluent': {'revision': FLUENT, 'source': 'https://github.com/microsoft/fluentui-emoji', 'license': 'MIT', 'attribution': 'Microsoft Corporation, unmodified'}, 'catalog_entries': len(catalog), 'coverage': {style: len(codes) for style, codes in inventory['styles'].items()}}
    (DEST / 'sources.json').write_text(json.dumps(sources, indent=2) + '\n')
    print(json.dumps({'catalog': len(catalog), 'coverage': sources['coverage']}), flush=True)


if __name__ == '__main__':
    main()
