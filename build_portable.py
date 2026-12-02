"""用 Python 3 运行本脚本，在同目录生成可独立打开的 repo2prompt_portable.html。"""

import base64
import hashlib
import json
import re
from html import escape
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def csp_hash(source):
    digest = hashlib.sha256(source.encode("utf-8")).digest()
    return "'sha256-" + base64.b64encode(digest).decode("ascii") + "'"


def inline_script(source):
    # HTML parses raw-text elements before JS sees its strings, regular
    # expressions and comments. Keep even tagged templates byte-for-byte
    # when a literal contains an HTML tokenizer sentinel.
    if re.search(r"</script(?=[\s/>])|<!--", source, re.I):
        literal = json.dumps(source, ensure_ascii=True).replace("<", r"\u003c")
        loader = ("(() => {const s = document.createElement('script');"
                  "s.textContent = " + literal + ";document.currentScript.after(s);})();")
        return "<script>" + loader + "</script>", [csp_hash(loader), csp_hash(source)]
    return "<script>" + source + "</script>", [csp_hash(source)]


class AssetParser(HTMLParser):
    def __init__(self, root, page):
        super().__init__(convert_charrefs=False)
        self.root = root.resolve()
        self.page = page
        self.line_starts = [0] + [m.end() for m in re.finditer("\n", page)]
        self.edits = []
        self.scripts = []
        self.hashes = []
        self.pending_script = None
        self.policy = None
        self.body_end = None

    def source_offset(self):
        line, column = self.getpos()
        return self.line_starts[line - 1] + column

    def read_asset(self, name):
        path = (self.root / name).resolve()
        if self.root not in path.parents:
            raise ValueError("Asset must be inside the project: " + name)
        return path.read_text(encoding="utf-8-sig")

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        start = self.source_offset()
        end = start + len(self.get_starttag_text())
        if tag == "meta" and attrs.get("http-equiv", "").lower() == "content-security-policy":
            self.policy = (start, end)
        elif tag == "link" and "stylesheet" in attrs.get("rel", "").lower().split():
            css = self.read_asset(attrs["href"])
            # In CSS, an escaped forward slash decodes to a literal slash.
            css = re.sub(r"</(?=style[\s/>])", lambda _: r"<\/", css, flags=re.I)
            self.edits.append((start, end, "<style>" + css + "</style>"))
        elif tag == "script":
            if "src" not in attrs or attrs.get("type", "").lower() == "module" or "async" in attrs:
                raise ValueError("Expected an external classic script in index.html")
            script, hashes = inline_script(self.read_asset(attrs["src"]))
            self.scripts.append(script)
            self.hashes.extend(hashes)
            self.pending_script = start

    def handle_endtag(self, tag):
        if tag == "script" and self.pending_script is not None:
            end = self.page.index(">", self.source_offset()) + 1
            self.edits.append((self.pending_script, end, ""))
            self.pending_script = None
        elif tag == "body":
            self.body_end = self.source_offset()


def build(root):
    page = (root / "index.html").read_text(encoding="utf-8-sig")
    parser = AssetParser(root, page)
    parser.feed(page)
    parser.close()
    if parser.policy is None or parser.body_end is None or not parser.scripts:
        raise ValueError("Missing page policy, body or application scripts")
    hashes = " ".join(dict.fromkeys(parser.hashes))
    policy = ("default-src 'none'; script-src " + hashes +
              "; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; "
              "object-src 'none'; base-uri 'none'; form-action 'none'")
    meta = '<meta http-equiv="Content-Security-Policy" content="' + escape(policy) + '">'
    parser.edits.append((*parser.policy, meta))
    # Inline scripts ignore defer. Put them after the UI, in entry-point order.
    parser.edits.append((parser.body_end, parser.body_end, "\n".join(parser.scripts) + "\n"))
    for start, end, replacement in sorted(parser.edits, reverse=True):
        page = page[:start] + replacement + page[end:]
    return page


if __name__ == "__main__":
    output = ROOT / "repo2prompt_portable.html"
    output.write_bytes(build(ROOT).encode("utf-8"))
    print(f"{output.name} ({output.stat().st_size:,} bytes)")
