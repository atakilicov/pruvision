# PRUVISION Physical Master kasası

İki parçalı, duvara asılan kasa: **ön kapak** (ekran penceresi, eğri ışıklı basamak, logo) ve **arka kapak** (duvar askısı). Ölçüler 60 × 60 × 24 mm. Model parametrik: bir ölçüyü değiştirince bütün parçalar birlikte güncellenir.

| Dosya | Ne |
|---|---|
| `pruvision_enclosure.scad` | Model (OpenSCAD) |
| `stl/front_print.stl`, `stl/back_print.stl` | Baskıya hazır parçalar (ikisi de birleşim yüzü tablada) |
| `stl/fit_test.stl` | Ekran köşesinin deneme parçası: önce bunu bas, ekranı tak, sonra bütün kapağı bas |
| **`print/PRUVISION_kasa_baski.zip`** | **Baskıcıya gidecek paket:** ön kapak, arka kapak, masa ayağı, ekran deneme parçası + tek sayfalık `BASKI_TALIMATI.pdf` (`make enclosure` üretir) |
| `stl/stand.stl`, `preview/desk*.png` | Masa ayağı ve cihaz ayağın üstündeyken görünüm |
| `layout/perfboard_layout.pdf` | Pertinaks yerleşimi 1:1 + kablo tablosu (yazdırıp kartın altına koy) |
| `preview/*.png` | Montaj, açık kasa (`open`), açılmış, alttan ve kesit görünümleri (`make enclosure` yeniden üretir) |

## Açmak ve oynamak

1. `/Applications/OpenSCAD.app` ile `pruvision_enclosure.scad` dosyasını aç.
2. **Window → Customizer** (sağda parametre paneli). Kaydırıcıları oynat; model anında güncellenir.
3. **F5** hızlı önizleme, **F6** tam render. Kesit görünümü (`section_view`) yalnızca F6 ile doğru görünür.
4. Alttaki USB-C ve tuş deliğini görmek için görünümü çevir (**View → Bottom** ya da fareyle döndür).
5. `part`: `assembly` (montaj, içindeki parçalarla), `open` (ön kapak çıkarılmış, pertinaksın ön yüzü görünür), `exploded` (açılmış), `front` / `back` (tek parça), `front_print` / `back_print` (baskı yönünde), `fit_test` (ekran deneme parçası).
7. **İçini görmek:** `part = open` ve fareyle arkaya çevir; ya da `exploded`; ya da `section_view` işaretle + **F6** (ekranın ortasından kesit). Parçaların renkleri: mavi ekran, lacivert ESP32, turuncu LED'ler, ten rengi pertinaks.
8. Customizer'ın üstündeki ayar seti listesinde **"design default values"** seçili olsun. Kayıtlı "New set 1" eski 70 mm ölçüleri taşır; seçilirse modeli eski haline çevirir.
6. STL: `part`'ı `front_print` ya da `back_print` yap, **F6**, **File → Export → STL**. Ya da kökte `make enclosure`.

## Önden görünüm

- Sağ üstte yuvarlak ekran, yüzün yüksek kısmında.
- **Işık yarığı, logodaki şekil:** sol alt bölüm `step_depth` (3,5 mm) aşağıda. Sınırı düz parçası olmayan tek bir kavis: sol kenardan yatay çıkar, kasanın sol alt köşesi etrafında döner ve alt kenara dikey iner (çeyrek süperelips). `gap_ry` kavisin sol kenardan çıktığı yükseklik, `gap_rx` alt kenara indiği nokta; `gap_n` doluluğu ayarlar (2 = elips, 3'ten sonra kareye benzer). Üst yüzeyin yuvarlatılmış kenarı (`lip_round`) bu sınır boyunca taşar, altında **1 mm'lik açık bir yarık** kalır (yarık = `step_depth` − `front_t`). Yarığın arkasındaki LED'lerin (`led_points`) ışığı aşağıdaki yüzeye vurur.
- Sağ altta PRUVISION işareti, render'daki gibi üç kademe kazınmış (kare 0,3 mm, kıvrım 0,6 mm, basık zemin 0,9 mm; `logo_size`, `logo_step`). Arka kapakta işaret + yazı (0,6 mm, tablaya bakan yüzde, arkadan okunacak şekilde aynalı; `back_logo_*`), masa ayağının arkasında 14 mm'lik işaret (`stand_logo_*`). Şekiller `brand/pruvision_brand.scad`'dan gelir (`make brand`).

## Ölçmen gerekenler (Display grubu)

| Parametre | Varsayılan | Ne |
|---|---|---|
| `glass_d` | 35 | LCD camının çapı (ölçüldü) |
| `display_pcb_d` | 37 | Camın arkasındaki kart, camdan 2 mm geniş (ölçüldü) |
| `window_d` | 33,4 | Ön penceredeki açıklık; camdan küçük, cam kenarına oturur |
| `display_tab_h` | 5 | Kartın altındaki pin çıkıntısı (1 mm'lik pin delikleri) |
| `display_tab_w` | 28 | Pin çıkıntısının eni (ölçülmedi) |
| `display_t` | 4,2 | Cam + kart kalınlığı (pinler hariç) |
| `display_stack` | 8,5 | Ön plakanın içinden pertinaksın üstüne mesafe: ekranın ne kadar yüksekte durduğu. Çok düşürürsen ESP32'nin USB soketi aşağıdaki yüzeyin plakasına çarpar (8,5'te ~0,7 mm pay var); OpenSCAD konsolunda `WARNING` çıkar. |
| `display_x`, `display_y` | 9, 9 | Ekranın merkezi |
| `display_pins`, `display_header_h` | 8, 2,5 | Pin sayısı ve pin başlığının siyah plastiğinin kalınlığı. ESP bu başlığa ya da ekranın kartına yaklaşırsa konsolda `WARNING` çıkar. |

## Yerleşim

- Ayrıntılı yerleşim ve kablo tablosu: **`layout/perfboard_layout.pdf`** (1:1; %100 ölçekle yazdır).
- Bütün elektronik tek pertinaksta. **7 × 9 cm** pertinaks al; 5 × 10 cm'lik kart 55 mm'ye yetmez. Bütün parçalar ön yüzde olduğu için tek yüzlü de olur (bakırlı yüz arkaya); çift yüzlü lehimde daha rahat. Pertinaksı **54 × 54 mm** kes (kasanın içi 55,2 mm; her yanda 0,6 mm pay), köşelerini 5 mm yarıçapla yuvarlat ve dört köşedeki vida yerlerini (`boss_points`, merkezden ±24 mm) 2,8 mm del.
- **ESP32-S3-Zero:** sol altta, pertinaksın **ön yüzünde** (`esp_side = "front"`), anteni ışık yarığından sınıfa bakar. Plakete sıfır: pin başlığının siyah plastiğini çıkar, pinler arkada lehimlenip kısaltılır. Yoksa USB-C soketi alçak bölgenin plakasına çarpar. USB-C ucu alt duvara 0,2 mm payla dayanır (`esp_gap`); duvar orada 1 mm'ye incelir (`usb_wall`), açıklık USB-C ölçüsünde ve ön kapağa düşer.
- **Ekran:** pinleriyle plakete lehimli, camı ön pencereye dayalı.
- **LED'ler:** 4 adet WS2812B, yarığın arkasında, pertinaksın ön yüzünde (`led_points`).
- **Tuş:** alt kenarda, alt duvara bakan 6 × 6 mm açılı (90°) tactile buton; düğmesinin ucu pertinaksın kenarına gelsin. Alt yüzdeki Ø3 mm delik dikey bir yarık (`button_slack` ±1 mm), farklı yükseklikteki butonlar da denk gelir.
- **Ekran kartı için boşluk:** ön kapakta ekran kartının çevresi 0,5 mm oyuk; pin çıkıntısının köşesi alçak bölgenin plakasının altına giriyor (orada plaka 1,3 mm), kartın kenarı sağ üstteki vida ayağına değiyordu.
- **Anten:** ESP32'nin anten ucu (USB'nin karşı ucu) ışık kavisinin arkasında, sınıfa bakar. Ucunun önündeki 4 mm'lik şerit boş kalır (yerleşim çizimindeki taralı alan). Ekranın pin çıkıntısı ~2 mm yukarıda ve birkaç mm yanda; 60 mm'lik kasada daha fazla yer yok. Kasa kapandıktan sonra RSSI'yı kasasız ölçümle karşılaştır.

## Masa ayağı

Duvar yerine masada durması için. Ayağın üstündeki iki çıkıntı, arka kapaktaki iki duvar askısı deliğine girer; vida ya da alet gerekmez.

- **Görünüm:** taban cihazla aynı genişlikte (60 mm) ve aynı köşe yuvarlaklığında. Cihazın arkasında kalan dikme, tabana logodaki kavisle bağlanır. Cihaz 15° geriye yaslanır (`stand_tilt`).
- **Yükseklik:** cihazın alt kenarı masadan 28 mm yukarıda (`stand_lift`). USB-C girişi ve tuş altta olduğu için düz bir USB-C fişine ve kablonun dönmesine yer kalır. 90° açılı (L tipi) bir USB-C kablo kullanılırsa `stand_lift` ~16 mm'ye indirilebilir.
- **Kablo:** fişin hemen altındaki yarıktan tabanın altındaki kanala girer, arkadan çıkar. Yarık USB-C fişinin geçeceği büyüklükte (9,5 × 18 mm); kanal alttan açık, kablo alttan yerleştirilir. Yarığın yeri fişin boyuna göre hesaplanır (`usbc_plug_len`, varsayılan 20 mm).
- **Takmak:** kabloyu kanala yerleştir, USB-C ucunu yarıktan yukarı çıkar ve cihaza tak. Cihazı yerinden ~6 mm yukarıda tut, arkasını ayağa bastır (çıkıntılar büyük deliklerden girer), aşağı kaydır. Çıkarmak için yukarı kaldırıp öne çek.
- **Tuş:** cihaz ayaktayken alttaki deliğe ataçla basılır.
- **Denge:** ağırlık merkezi tabanın ortasında, öne ve arkaya ~34 mm pay var. Ama takım hafif (~80–110 g): ayağı **%100 dolulukla** bastır, altına 4 silikon ayak yapıştır.
- **Kontrol:** `part = desk` cihazı ayağın üstünde gösterir. Çıkıntıların giriş deliğinden geçişi, yarıkta kayışı ve oturuşu kesişim testiyle denetlendi; yalnızca yüzey teması var.

## Montaj

1. Ön kapaktaki 4 deliğe **M2 ısıyla gömülen pirinç somun** (heat-set insert, Ø3,2 delik, 4 mm) havyayla bastır. 60 mm'de M3 sığmıyor.
2. Pertinaksı ekran camı pencereye oturacak şekilde ön kapağa koy.
3. Arka kapağı kapat; 4 adet **M2 × 14 mm** vida (16 mm sol alttaki alçak bölgede ön yüze batar) arkadan geçer, pertinaksı da sıkıştırır. Öğrenciler açamasın diye Torx güvenlik vidası kullanılabilir.
4. Duvara: iki vidayı 30 mm arayla tak (`keyhole_spacing`), kasayı yuvalardan geçirip aşağı kaydır.

## Baskı

- **Malzeme:** mat beyaz ASA ya da PETG. PLA güneşte yumuşayabilir (~55–60 °C). Metal tozlu filament ya da metal pullu boya kullanma; yayını keser. Koyu renk ışığı geçirmez.
- **Ön kapak:** birleşim yüzü tablada, ön yüz yukarıda (`front_print`). Böylece basamak ve ışık yarığı görünen tarafta destek istemez; ön plakanın altı (kasanın içi) için iç destek (tree support) aç. Katman 0,16–0,2 mm.
- **Arka kapak:** sırtı tabla üzerinde (`back_print`).
- **Destek:** ön kapakta yalnızca içeride (ekran plakasının altı); arka kapak desteksiz basılır.
- **Doluluk:** %20–30, 3 duvar (perimeter). Vida ayaklarının etrafı sağlam olsun.

## Mini sürüm (48 × 48 × 21 mm)

`pruvision_enclosure_mini.scad` ana modeli içeri alır ve yalnızca farklı parametreleri üzerine yazar (60 mm'lik sürüm değişmez). Aynı ekran; ışık yarığı ve LED'ler yok; yalnızca duvar askısı, masa ayağı yok.

- 48 mm, ekranın sığdığı en küçük ölçü: yuvarlak kart (37 mm) + alttaki pin çıkıntısı 42 mm, iç genişlik 43,2 mm. 46 mm'de sığmaz.
- Ekranın yanında yer kalmadığı için **ESP32 ve tuş pertinaksın arka yüzünde** (`esp_side`, `button_side = "back"`); USB-C ve tuş deliği yine alt duvarda.
- Pertinaks **42 × 42 mm**, köşeler 3 mm yarıçap; vida delikleri (Ø2,8) üstte ±18 / +18, altta ±18,5 / −12.
- Vida **M2 × 10 mm**; askı vidaları 26 mm arayla.
- Customizer parametre setleri bu sürüm için kullanılamaz: değerleri aralıklara sıkıştırıyor (48 → 50) ve liste parametrelerini (`boss_points`) uygulamıyor.
- Baskı: `print/PRUVISION_mini_on_kapak.stl` (**yüzü tablada**, basamak olmadığı için desteksiz), `print/PRUVISION_mini_arka_kapak.stl` (sırtı tablada, desteksiz). Çakışma testi (`intersection` ile kapak × içteki parçalar) iki kapakta da sıfır hacim verdi.

## Baskıya göndermek

1. Önce `stl/fit_test.stl`'yi bas (birkaç gram, ~20 dk; yüzü tablada, desteksiz). Ekranı penceresine bastır: cam halkaya oturmalı, pencere camdan taşmamalı. Olmuyorsa `glass_d` / `window_d`'yi düzelt, `make enclosure` çalıştır.
2. Sonra `stl/front_print.stl` + `stl/back_print.stl`'yi gönder. Dosya yükleyip teklif alan siteler: [Yazdır Gelsin](https://yazdirgelsin.com/), [Th3D](https://th3d.com.tr/), [3D Matbaa](https://www.3dmatbaa.com/); İstanbul'da yüz yüze: [Armut'taki FDM baskı ilanları](https://armut.com/istanbul-fdm-baski). Fiyat ve süreyi kendilerine sor.
3. Sipariş notu (kopyala):

> 2 parça, FDM. Malzeme: mat beyaz PETG (ya da ASA). Katman 0,2 mm (ön kapak için 0,16 mm olursa daha iyi), %25 dolgu, 3 duvar. Parçalar STL'deki yönde basılsın: ön kapak yüzü yukarıda, destek yalnızca içeride (tree support), dış yüzde destek izi olmasın. Ölçü hassasiyeti önemli (ekran ve USB-C girişi), ölçek %100.

4. Gelince: 4 adet M2 heat-set insert (Ø3,2 × 4 mm), 4 adet M2 × 14 vida.

