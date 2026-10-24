"""One-page print instructions for the shop (Turkish), from the .scad parameters.

Writes print/sheet.html next to the orientation pictures; build_print_pack.sh prints
it to print/BASKI_TALIMATI.pdf.
"""

from pathlib import Path

from scad_params import scad_params

OUT = Path(__file__).resolve().parent.parent / "print" / "sheet.html"

p = scad_params()


def mm(v):
    return f"{v:g}".replace(".", ",")


usb_w = p["usbc_w"] + 2 * p["usbc_clear"]
usb_h = p["usbc_h"] + 2 * p["usbc_clear"]

PARTS = [
    ("PRUVISION_on_kapak.stl", "front_print.png", "Ön kapak", "1",
     "Yüzü yukarıda, birleşim kenarı tablada (dosyadaki yön). İç destek gerekir."),
    ("PRUVISION_arka_kapak.stl", "back_print.png", "Arka kapak", "1",
     "Sırtı tablada (dosyadaki yön). Destek gerekmez."),
    ("PRUVISION_ekran_deneme.stl", "fit_test.png", "Ekran deneme parçası", "1",
     "İsteğe bağlı, ~3 g. Yüzü tablada, destek gerekmez. Ekranın oturuşunu denemek için."),
    ("PRUVISION_masa_ayagi.stl", "stand.png", "Masa ayağı", "1",
     "Tabanı tablada (dosyadaki yön), destek gerekmez. <b>%100 doluluk</b>: ağır olsun, devrilmesin."),
]

cards = "\n".join(
    f'<div class="card"><img src="{img}"><div><b>{title}</b> &times; {qty}<br>'
    f'<code>{name}</code><br><span>{note}</span></div></div>'
    for name, img, title, qty, note in PARTS)

SETTINGS = [
    ("Malzeme", "<b>PETG, mat beyaz</b> (olmazsa ASA beyaz). PLA olmaz: sınıfta güneşte yumuşar. "
                "Metal katkılı, simli ya da metalik filament olmaz: cihazın Bluetooth yayınını keser."),
    ("Ölçek ve yön", "%100, STL'deki yön değiştirilmesin. Delik/XY telafisi varsayılan."),
    ("Katman", "Ön kapak 0,16 mm (yüz pürüzsüz olsun), arka kapak 0,2 mm. Masa ayağı 0,12 mm: arkadaki kavis "
               "tabana yatık indiği için kalın katmanda basamaklı görünür."),
    ("Duvar / dolgu", "3 duvar, üst ve alt 5 katman, %25 dolgu (gyroid ya da grid). Masa ayağı %100 dolu."),
    ("Destek", "Ön kapakta <b>yalnızca tabladan, ağaç (tree) destek</b>: içerideki plakanın ve vida ayaklarının "
               "altı için. Ön yüzde, sol alttaki kavisli basamakta ve 1 mm'lik ışık yarığında destek izi olmasın. "
               "Arka kapak, deneme parçası ve masa ayağı desteksiz: ayağın cihaza bakan yüzündeki iki askı "
               "çıkıntısının alt yüzleri eğimli, destek istemez."),
    ("Tabla", "<b>Raft kullanmayın:</b> arka kapağın tablaya bakan yüzünde logo kazılı, raft onu bozar. "
              "Gerekirse brim olabilir."),
    ("Temizlik", "İç destekleri arka taraftan çıkarın; kavisin altındaki 1 mm'lik yarık açık ve temiz kalsın."),
]
settings = "\n".join(f"<tr><th>{k}</th><td>{v}</td></tr>" for k, v in SETTINGS)

CRITICAL = [
    (f"Ø{mm(p['window_d'])} mm", "ön yüzdeki ekran penceresi"),
    (f"Ø{mm(p['glass_d'] + 0.4)} mm", "içeride ekran camının oturduğu halka"),
    (f"{mm(round(usb_w, 2))} × {mm(round(usb_h, 2))} mm", "alt yüzde USB-C girişi (oval)"),
    (f"Ø{mm(p['insert_d'])} mm", "4 adet M2 pirinç insert deliği"),
    ("Logolar", "ön yüzde 8 mm'lik işaret (0,3 / 0,6 / 0,9 mm kademeli), arka kapakta işaret + yazı "
                "(0,6 mm), masa ayağının arkasında işaret; ön kapak için ince katman (0,12–0,16 mm) iyi sonuç verir"),
    ("2 askı çıkıntısı", f"masa ayağının üstünde, arka kapaktaki askı deliklerine girer "
                         f"(aralarında {mm(p['keyhole_spacing'])} mm)"),
]
critical = "\n".join(f"<li><b>{a}</b>: {b}</li>" for a, b in CRITICAL)

HTML = f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><title>PRUVISION kasa baskı talimatı</title>
<style>
@page {{ size: A4; margin: 0; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; font: 9.5pt/1.4 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1d1d1f; background: #fff; }}
.page {{ width: 210mm; height: 297mm; padding: 13mm 14mm; overflow: hidden; }}
h1 {{ font-size: 16pt; margin: 0 0 1mm; }}
h2 {{ font-size: 11pt; margin: 5mm 0 2mm; }}
.sub {{ color: #6e6e73; margin: 0 0 4mm; }}
.cards {{ display: flex; gap: 2.5mm; }}
.card {{ flex: 1; border: 0.25mm solid #e5e5ea; border-radius: 3mm; padding: 2mm; }}
.card img {{ width: 100%; display: block; border-radius: 2mm; background: #f5f5f7; }}
.card div {{ padding: 1.5mm 1mm 0; font-size: 8.5pt; }}
.card span {{ color: #3a3a3c; }}
code {{ font-size: 7.5pt; color: #6e6e73; }}
table {{ border-collapse: collapse; width: 100%; }}
th, td {{ border-bottom: 0.2mm solid #e5e5ea; padding: 1.4mm 1.5mm; text-align: left; vertical-align: top; }}
th {{ width: 32mm; color: #6e6e73; font-weight: 600; }}
ul {{ margin: 0; padding-left: 5mm; }}
.note {{ background: #f2f8ff; border-left: 1mm solid #007aff; padding: 2mm 3mm; margin-top: 4mm; }}
</style></head><body><div class="page">
<h1>PRUVISION kasa: baskı talimatı</h1>
<p class="sub">Duvara asılan bir Bluetooth cihazının 2 parçalı kasası (60 × 60 × 24 mm) ve masada durması için ayağı. Dosyalar: ön kapak, arka kapak, masa ayağı ve isteğe bağlı küçük bir deneme parçası.</p>
<div class="cards">
{cards}
</div>
<h2>Ayarlar</h2>
<table>
{settings}
</table>
<h2>Ölçüsü önemli yerler</h2>
<ul>
{critical}
</ul>
<div class="note">Parçalar birbirine 4 adet M2 vidayla, ön kapağa gömülen M2 pirinç insert'lerle bağlanır; insert'leri biz takacağız, delikler boş kalsın. Ölçek ya da yön değişirse ekran ve USB-C oturmaz.</div>
</div></body></html>
"""

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(HTML)
