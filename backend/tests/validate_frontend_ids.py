import pathlib
import re
from html.parser import HTMLParser

root = pathlib.Path(__file__).resolve().parents[2]
html = (root / "index.html").read_text(encoding="utf-8")
js = (root / "js" / "app-api.js").read_text(encoding="utf-8")

class IdParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == "id" and value:
                self.ids.add(value)

parser = IdParser()
parser.feed(html)
used = set(re.findall(r'\$\(["\']([^"\']+)["\']\)', js))
missing = sorted(used - parser.ids)
if missing:
    raise SystemExit("IDs usados por app-api.js que no existen en index.html: " + ", ".join(missing))

print(f"Frontend DOM IDs: {len(used)} referencias encontradas en index.html.")
