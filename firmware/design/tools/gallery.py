"""Writes firmware/design/index.html: every rendered state plus a viewing-distance preview."""
import html
import json

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Round Display Mock-ups</title>
<style>
:root{--bg:#0B0B0C;--card:#161618;--line:#2A2A2D;--text:#F5F5F7;--muted:#9A9AA0;--accent:#0A84FF}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font:14px/1.45 -apple-system,"Inter",system-ui,sans-serif;padding:28px 16px 64px}
main{max-width:1180px;margin:0 auto}
h1{font-size:26px;letter-spacing:-.02em}
h2{font-size:19px;margin:40px 0 6px;letter-spacing:-.01em}
h3{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:26px 0 10px}
p.lead{color:var(--muted);max-width:760px;margin-top:6px}
a{color:var(--accent)}
.bar{position:sticky;top:0;z-index:2;background:rgba(11,11,12,.92);backdrop-filter:blur(8px);
  display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 0;margin-top:14px;border-bottom:1px solid var(--line)}
.seg{display:inline-flex;background:var(--card);border-radius:9px;padding:2px}
.seg button{border:0;background:none;color:var(--muted);font:inherit;padding:5px 12px;border-radius:7px;cursor:pointer}
.seg button.on{background:#2C2C2E;color:var(--text)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(264px,1fr));gap:14px}
.card{background:var(--card);border-radius:16px;padding:12px 12px 14px}
.card img{display:block;width:240px;height:240px;margin:0 auto 10px}
.card b{display:block;font-size:14px}
.card .st{font:11px/1.4 ui-monospace,Menlo,monospace;color:var(--accent);margin:2px 0 4px}
.card .nt{font-size:12px;color:var(--muted)}
.card .fn{font:11px ui-monospace,Menlo,monospace;color:#6E6E73;margin-top:6px;word-break:break-all}
.dist{display:flex;flex-wrap:wrap;gap:18px 22px;align-items:flex-end;background:#000;border-radius:16px;padding:22px}
.dist figure{display:flex;flex-direction:column;align-items:center;gap:8px}
.dist figcaption{font-size:11px;color:var(--muted);text-align:center;max-width:120px}
.cal{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:8px 0 14px;color:var(--muted)}
.card-ref{border:2px dashed #5E5CE6;border-radius:8px;height:22px;display:flex;align-items:center;justify-content:center;font-size:11px;color:#9E9CF5}
input[type=range]{width:220px}
table{border-collapse:collapse;margin-top:8px;font-size:13px}
td,th{padding:6px 12px 6px 0;text-align:left;border-bottom:1px solid var(--line)}
th{color:var(--muted);font-weight:500}
.sw{display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:-2px;margin-right:6px;border:1px solid #333}
code{font:12px ui-monospace,Menlo,monospace}
@media (max-width:600px){.card img{width:200px;height:200px}}
</style></head><body><main>
<h1>PRUVISION Physical Master: round display</h1>
<p class="lead">GC9A01 1.28-inch round TFT, 240 × 240 px (about 32 mm across). Every state at real pixel size, rendered from
<code>mockups/screens.html</code> with the real fonts (Inter, OFL-1.1) and icons (Phosphor, MIT); colours are snapped to RGB565.
Design rules and LVGL plan: <a href="round-ui-spec.md">round-ui-spec.md</a>.</p>

<div class="bar">
  <span class="seg" id="lang"><button data-v="en" class="on">English</button><button data-v="tr">Türkçe</button></span>
  <span class="seg" id="res"><button data-v="2x" class="on">2× PNG</button><button data-v="1x">1× PNG (pixel-exact)</button></span>
  <a href="#distance">Viewing distance ↓</a>
</div>

<section id="states">__GROUPS__</section>

<h2 id="distance">Viewing distance</h2>
<p class="lead">How large the 32.4 mm display looks from a seat. First calibrate: drag the slider until the dashed box is exactly
as wide as a bank card (85.6 mm). Then each preview below, seen from about 50 cm, covers the same visual angle as the real display
seen from the stated distance.</p>
<div class="cal"><input type="range" id="pxmm" min="2" max="8" step="0.05"><span id="pxmmv"></span>
  <div class="card-ref" id="cardref">85.6 mm</div></div>
<div class="seg" id="scr" style="margin-bottom:12px"></div>
<div class="dist" id="dist"></div>

<h2>Colour tokens</h2>
<p class="lead">Colour always comes with a shape: a check for Ready, broadcast waves for attendance, a cloud-slash badge for offline, an octagon for Safe Hold, an x for errors, a spinner for “busy”.</p>
<table><tr><th>Token</th><th>Design hex</th><th>RGB565</th><th>Shown on panel</th></tr>__TOKENS__</table>
</main>
<script>
const SCREENS = __SCREENS__;
const DIST = [0.5, 1, 2, 4, 8];
let lang = 'en', res = '2x', pick = '09-broadcasting';
function store(k, v){ try { localStorage.setItem(k, v); } catch (e) {} }
function load(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
function file(s){ return 'png/' + res + '/' + (s.langs[0] === 'xx' ? s.id : s.id + '.' + lang) + '.png'; }
function refresh(){
  document.querySelectorAll('img[data-id]').forEach(img => {
    const s = SCREENS.find(x => x.id === img.dataset.id); img.src = file(s);
    img.closest('.card').querySelector('.fn').textContent = file(s);
  });
  drawDistance();
}
function seg(id, cb){
  document.querySelectorAll('#' + id + ' button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); cb(b.dataset.v); });
}
seg('lang', v => { lang = v; refresh(); });
seg('res', v => { res = v; refresh(); });
const slider = document.getElementById('pxmm');
slider.value = load('pv-pxmm') || (96 / 25.4).toFixed(2);
function drawDistance(){
  const pxmm = +slider.value;
  document.getElementById('pxmmv').textContent = pxmm.toFixed(2) + ' CSS px per mm';
  document.getElementById('cardref').style.width = (85.6 * pxmm) + 'px';
  const s = SCREENS.find(x => x.id === pick);
  const d = document.getElementById('dist'); d.innerHTML = '';
  for (const m of DIST){
    const mm = 32.4 * 0.5 / m;
    const src = 'png/2x/' + (s.langs[0] === 'xx' ? s.id : s.id + '.' + lang) + '.png';
    d.insertAdjacentHTML('beforeend', '<figure><img src="' + src + '" style="width:' + (mm * pxmm) + 'px;height:' +
      (mm * pxmm) + 'px;border-radius:50%" alt=""><figcaption>' + (m < 1 ? (m * 100) + ' cm (admin, up close)' :
      m + ' m' + (m >= 4 ? ' (back rows)' : m >= 2 ? ' (middle rows)' : ' (front row)')) + '</figcaption></figure>');
  }
}
slider.oninput = () => { store('pv-pxmm', slider.value); drawDistance(); };
const scr = document.getElementById('scr');
for (const id of ['09-broadcasting', '10-broadcasting-qr', '08-ready-next', '13-safe-hold', '04-pairing', '12a-offline-broadcasting']){
  const s = SCREENS.find(x => x.id === id);
  scr.insertAdjacentHTML('beforeend', '<button data-v="' + id + '"' + (id === pick ? ' class="on"' : '') + '>' + s.title + '</button>');
}
seg('scr', v => { pick = v; drawDistance(); });
refresh();
</script></body></html>
"""


def write(root, screens, ids, col, tokens, rgb565):
    groups = {}
    for s in screens:
        groups.setdefault(s["group"], []).append(s)
    parts = []
    for name, items in groups.items():
        cards = []
        for s in items:
            cards.append(f'<div class="card"><img data-id="{s["id"]}" alt="{html.escape(s["title"])}" width="240" height="240">'
                         f'<b>{html.escape(s["title"])}</b><div class="st">{s["id"]} · {html.escape(s["state"])}</div>'
                         f'<div class="nt">{html.escape(s["note"])}</div><div class="fn"></div></div>')
        parts.append(f'<h3>{html.escape(name)}</h3><div class="grid">{"".join(cards)}</div>')
    rows = []
    for k, v in tokens.items():
        word, shown = rgb565(v)
        rows.append(f'<tr><td><span class="sw" style="background:{shown}"></span>{k}</td><td><code>{v}</code></td>'
                    f'<td><code>0x{word:04X}</code></td><td><code>{shown}</code></td></tr>')
    data = [dict(id=s["id"], title=s["title"], langs=list(s["langs"])) for s in screens]
    page = (PAGE.replace("__GROUPS__", "".join(parts)).replace("__TOKENS__", "".join(rows))
            .replace("__SCREENS__", json.dumps(data)))
    (root / "index.html").write_text(page)
