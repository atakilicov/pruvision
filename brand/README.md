# PRUVISION marka dosyaları

Kaynak: `source/` altındaki üç görsel (işaret, işaret + yazı, yalnız yazı; siyah zemin üzerinde metalik render). Diğer her şey bunlardan `make brand` (ya da `python3 brand/tools/build_brand.py`) ile üretilir; elle düzenleme.

| Dosya | Ne | Nerede |
|---|---|---|
| `pruvision-mark.svg` | İşaret: yükseltilmiş şerit + kıvrım tam, basık zemin %35 | Web (favicon, kenar çubuğu, giriş) |
| `pruvision-mark-mono.svg` | İşaret, tek renk (zemin yok) | Tek renkli baskı, küçük boyutlar |
| `pruvision-wordmark.svg` | "PRUVISION", sade geometrik harfler (işaret + yazı görselinden) | Ana yazı |
| `pruvision-wordmark-ribbon.svg` | "PRUVISION", kıvrımlı harfler (yalnız yazı görselinden) | Büyük başlıklar; küçükte kıvrımlar seçilmez |
| `pruvision-lockup.svg` | İşaret + yazı yan yana, render'daki oranlarla | Kenar çubuğu, kasanın arkası |
| `pruvision_brand.scad` | Aynı şekiller OpenSCAD için (`pv_mark`, `pv_wordmark`, `pv_lockup`) | `hardware/enclosure` kazımaları |
| `../firmware/main/pv_brand.c` | 64 px işaret + 16 px yazı, alfa görüntü (LVGL A8) | Cihazın açılış ekranı |
| `../apps/web/public/brand/*.svg`, `../apps/web/src/app/icon.svg` | İşaret ve lockup kopyaları; temaya göre renk değiştiren sekme simgesi | Web paneli |
| `../apps/mobile/assets/icon*.png`, `android-icon-*.png` | Uygulama ikonu: render'daki metal kare. iOS'ta siyah zeminde (açık), zeminsiz (koyu), gri tonlu (tinted); Android'de adaptive ön katman (siyah zemin `app.json`'da) + tema ikonları için tek renk işaret | Mobil uygulama |
| `../apps/mobile/assets/splash-icon*.png` | Düz işaret, açık ve koyu tema | Açılış ekranı (`expo-splash-screen`) |
| `../apps/mobile/src/components/ui/brand-paths.ts` | İşaret ve yazı path'leri; `brand.tsx` (`BrandMark`, `Wordmark`) react-native-svg ile çizer | Giriş ekranı, Hesap ekranı |
| `../apps/mobile/modules/attendance-background/android/src/main/res/drawable/ic_stat_pruvision.xml` | Tek renk işaret, vector drawable | Android bildirim simgesi (cepte yoklama) |

- SVG'ler `fill="currentColor"`: rengi kullanıldıkları yerin yazı rengi belirler, açık ve koyu temada çalışır.
- **İşaret geometrik olarak yeniden çizildi.** Köşe yarıçapı 0,19, basık bölge üstten 0,25'te başlar. Kavisler süperelips (n = 2,42 ve 2,14) ve bir çember yayıdır. Render'ın kenarlarına oturtuldu; sapma karenin %0,4'ünden az. Kasadaki ışık yarığıyla aynı eğri ailesinden.
- **Yazılar render'dan izlendi** (eşik + kontur), bu yüzden yaklaşık. Logonun özgün vektör dosyası elde edilirse onunla değiştirilmeli.
- Kasada: ön yüzde 8 mm'lik işaret üç kademe kazınır (kare 0,3 mm, kıvrım 0,6 mm, zemin 0,9 mm), render'daki gibi ışık-gölge verir. Arka kapakta işaret + yazı 0,6 mm. Masa ayağının arkasında 14 mm'lik işaret.
