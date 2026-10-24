# Görev: PRUVISION web paneli, 3D Physical Master merkezli "spatial" arayüz

Bu klasördeki Next.js web panelinin (`apps/web`) arayüzünü yeniden tasarlayacaksın. Kullanıcı, mevcut Apple görsel dilini koruyan, fiziksel cihazımızı (Physical Master) gerçek zamanlı 3D model olarak arayüzün merkezine yerleştiren, visionOS hissi veren futuristik bir arayüz istiyor. Kenar çubuğu (sidebar) gibi klasik öğeler kullanılmayacak.

Kök dizindeki `CLAUDE.md` proje bağlamını veriyor; önce onu oku. Kullanıcıyla Türkçe konuş. Arayüz metinleri İngilizce kalacak.

---

## 1. Kullanıcının kararları (24 Ekim 2026 soru-cevap turu)

Bu kararlar kesinleşti. Değiştirmen gerekiyorsa önce kullanıcıya sor.

| Konu | Karar |
|---|---|
| Kapsam | **Tüm web paneli**: giriş ekranları (`/sign-in`, `/sign-in/choose`), kurum paneli W02–W10 (`(panel)`), platform konsolu P01–P03 (`(platform)`). Route'lar, veriler, sorgular ve Server Action'lar aynı kalır; yalnızca kabuk ve görsel dil değişir. |
| Cihaz modeli | **Gerçek zamanlı 3D** (React Three Fiber). Model, OpenSCAD kasasından GLB olarak üretilir. Yalnızca istemcide, tembel yüklenir. |
| Cihazın rolü | **Uygulamanın kalbi.** Dashboard'da büyük ve ortada durur; KPI'lar ve "Needs attention" etrafında yüzen cam pencerelerdir. |
| Diğer sayfalar | Dashboard'dan çıkılınca model **akıcı biçimde küçülüp köşeye gider**, dashboard'a dönünce yine akıcı biçimde büyür. Model sayfa geçişlerinde yeniden yüklenmez. |
| Navigasyon | **Altta ortada yüzen cam dock** (visionOS ornament / macOS Dock). İkon, hover ve focus'ta etiket, aktif bölüm işareti, bildirim rozeti. Buna ek olarak **⌘K komut paleti**. Sidebar ve hamburger çekmece yok. |
| Ton | **visionOS: cam ve derinlik.** Yarı saydam paneller, yumuşak ortam ışığı, katmanlar, ince parlak kenarlar. Açık ve koyu tema aynı kalitede olmalı ve sistem temasını izlemeli (bugünkü gibi). |
| Modelin yansıttığı bilgi | **Yalnızca ekranda canlı durum.** Yuvarlak ekran, firmware tasarımındaki ekran dilini kullanır. Işık yarığının durum rengiyle yanması ve patlatılmış görünüm **seçilmedi**; kapsam dışı. Yarık sönük ve nötr kalır. |
| Filo | **Tek model, filonun temsilcisi.** Dashboard'da ve köşede ekran filonun özetini gösterir. Tek tek cihazlar yalnızca Physical Masters sayfalarında görünür (bkz. §4.4). Birden fazla 3D model kullanılmaz. |
| Etkileşim | **Sürükle-döndür + yayla geri dönüş.** Fare/parmakla sınırlı açıda döner, bırakılınca yay animasyonuyla ana açıya döner. Boştayken çok hafif bir süzülme olur. Reduce Motion açıksa sabit durur. |
| Süreç | **Doğrudan kodda.** Kullanıcı onayı Playwright ekran görüntüleriyle, sayfa grubu sayfa grubu verir (§7). |
| Güvenlik | Başlamadan önce **`git init` + ilk commit**, iş ayrı dalda (§3). |

---

## 2. Önce oku

1. `CLAUDE.md` (özellikle "Web paneli", "Kasa", "Marka", "Physical Master firmware" bölümleri).
2. `apps/web/node_modules/next/dist/docs/`: Next 16.4'teki breaking change'ler (`proxy.ts`, asenkron `params`/`cookies()`, App Router layout davranışı). Kod yazmadan önce ilgili rehberleri oku.
3. `sdd/web-design.md`: WD-01…WD-15 kararları. Bunlar korunur, yalnızca WD-09'un görsel dil kısmı değişir.
4. Mevcut kabuk ve bileşenler: `src/app/(panel)/layout.tsx`, `src/app/(platform)/layout.tsx`, `src/components/shell/*`, `src/components/ui/*`, `src/app/globals.css`.
5. Mevcut ekran görüntüleri: `apps/web/e2e/screenshots/*.png`. Bugünkü durumu görmek için hepsine bak.
6. Cihaz ekranı dili: `firmware/design/round-ui-spec.md` (halka, renkler, şablonlar, slot genişlikleri, §6 ekran tablosu), `firmware/design/png/1x/*.png`, `firmware/design/mockups/screens.html`, fontlar `firmware/design/assets` altında (Inter + Phosphor).
7. Kasa: `hardware/enclosure/pruvision_enclosure.scad` (`part` seçenekleri: `assembly, open, exploded, desk, front, back, …`), `hardware/enclosure/tools/scad_params.py`, önizlemeler `hardware/enclosure/preview/assembly.png`, `desk.png`.
8. Marka: `brand/*.svg`, `src/components/ui/brand.tsx`.
9. Cihaz durumunun bugünkü 2D gösterimi: `src/features/devices/display-preview.tsx`, `state.ts`, `setup-wizard.tsx`; dashboard verisi: `src/features/dashboard/queries.ts`.
10. Testler: `apps/web/e2e/*.spec.ts` (14 test), `e2e/support.ts`, `playwright.config.*`.

Kullanabileceğin skill'ler: `apple-design` (yaylar, materyaller, hareket), `react-three-fiber`, `threejs-webgl`, `frontend-design:frontend-design`, `emil-design-eng`. İlgili adımdan önce yükle.

---

## 3. Başlamadan: git

Proje git deposu değil. İlk iş:

1. Kökteki `.gitignore` çok eksik. **İlk commit'ten önce** en azından şunları ekle:
   - Derleme çıktıları: `.next/`, `test-results/`, `playwright-report/`, `*.tsbuildinfo`, `firmware/build/`, `firmware/managed_components/`, `uml/vp-plugin/build/`, `apps/mobile/.expo/`, LaTeX ara dosyaları (`rad/*.aux`, `*.log`, `*.fls`, `*.fdb_latexmk`, `*.xdv`, `*.out`, `*.toc`).
   - Gizli bilgiler: `.env*` (`!.env.example` ile örnekler kalsın; şu an `apps/web/.env.local` korunmuyor), `firmware/sdkconfig.local`, `firmware/sdkconfig` ve `firmware/sdkconfig.old` (bunlar `sdkconfig.local`'daki Wi-Fi şifresini de içerir), `infra/mosquitto/certs/` ve mosquitto şifre dosyası.
2. `git init`, ardından `git add -A` ve `git status`. Commit'lemeden önce kontrol et:
   - Stage'deki dosyalarda özel anahtar ya da şifre var mı: `git diff --cached --name-only -z | xargs -0 grep -lE "PRIVATE KEY|PASSWORD=|SECRET=" 2>/dev/null`. Çıkan her dosyayı incele.
   - 20 MB'tan büyük dosya var mı. Varsa commit'lemeden önce kullanıcıya sor.
3. `main` üzerinde ilk commit: `chore: snapshot before spatial UI redesign`. Ardından `git switch -c feat/spatial-ui`.
4. Remote ekleme, push yapma.
5. Bu daldaki commit'lerde **yalnızca kendi dosyalarını stage'le** (`apps/web`, model hattı, dokümanlar). `git add -A` kullanma: kullanıcı ve başka oturumlar aynı anda `firmware/` ve `hardware/` üzerinde çalışıyor olabilir.

---

## 4. Tasarım

### 4.1 Görsel dil

- Apple dili korunur: sistem font yığını (SF Pro; web'e gömülmez), iOS sistem renkleri, large title, grouped list, sakin tablolar. `globals.css` token'ları genişletilir, baştan yazılmaz.
- visionOS katmanı: içerik **cam pencerelerde** durur (`backdrop-filter` blur + saturate, yarı saydam dolgu, 1 px iç parlak kenar, yumuşak geniş gölge, büyük köşe yarıçapı). Zemin, cihazın içinde durduğu yumuşak bir "oda" hissi verir: açıkta sıcak açık gri stüdyo, koyuda derin grafit. Jenerik mor-mavi gradyan blob'ları kullanma.
- Hiyerarşi derinlikle kurulur: zemin → 3D cihaz → cam pencereler → dock ve ornament'ler → dialog/palet.
- `prefers-reduced-transparency` açıksa cam yerine opak dolgu kullan. Cam üstündeki metin her iki temada WCAG AA kontrastını karşılamalı.
- Hareket Apple yaylarıyla yapılır (kritik sönümlü, kısa). Değerleri `apple-design` skill'inden al. `prefers-reduced-motion` açıksa uçuş yerine kısa fade kullan, idle süzülme olmasın.

### 4.2 Kabuk

- **Dock:** altta ortada, cam. Kurum paneli öğeleri bugünkü `ADMIN_SECTIONS` + Notifications (rozetli). Platform konsolu öğeleri `PLATFORM_SECTIONS`, role göre süzülür. Etiket hover ve focus'ta görünür, ama her bağlantının erişilebilir adı her zaman etiketin kendisidir. Klavyeyle gezilebilir olmalı. İçerik dock'un altında kalmamalı; sayfa altına dock yüksekliği kadar boşluk bırak.
- **Üst ornament'ler** (küçük, yüzen): solda marka lockup'ı ve kurum adı, sağda ⌘K arama düğmesi ve kullanıcı menüsü (ad, rol, kurum değiştirme varsa o, **Sign out**). Sign out, mevcut `signOut` Server Action'ını çağıran bir form olarak kalır.
- **⌘K komut paleti:** bölümlere gitme ve sık eylemler (ör. "Register device", "New import"). Native `<dialog>`, focus trap, Esc ile kapanma (WD-10). Kapsamı sade tut: statik bölümler ve eylemler yeterli. Uzak veriyle arama ekleyeceksen önce kullanıcıya sor.
- **Mobil genişlik** (≤ 640 px): dock alttan tam genişlik tab bar'a dönüşür (ikonlar, gerekirse yatay kaydırma ya da "More"). Model, sayfa başlığının yanında küçük kalır. Kenar boşluğu 16 px, yatay sayfa kaydırması olmamalı.

### 4.3 3D cihaz

**Model hattı (tekrarlanabilir olmalı):**
- `.scad` dosyasını **düzenleme**. Kullanıcı modeli OpenSCAD'de açık tutuyor ve kaydedince değişiklikleri ezebiliyor. Yalnızca oku ve dışa aktar. Dışa aktarma için `.scad`'de değişiklik gerekiyorsa kullanıcıya sor.
- `openscad@snapshot` ile, `--backend=manifold` ve `-D 'part="front"'` / `"back"` kullanarak montaj pozunda STL'ler üret (gerekirse daha yüksek `$fn`). Ekran camını ve ekran düzlemini STL'den değil, `scad_params.py` ile okunan ölçülerden (ekran merkezi, çapı, derinliği) three.js'te kur. Böylece ekran dokusu tam oturur.
- STL → GLB dönüşümünü bir script yapar (ör. `apps/web/scripts/build-device-model.mjs`; three `STLLoader` + `toCreasedNormals` + `GLTFExporter`, ya da `@gltf-transform` ile weld/simplify/meshopt). Çıktılar `apps/web/public/models/physical-master.glb` ve ekran yerleşimini taşıyan küçük bir JSON. Kökteki `Makefile`'a `web-model` hedefi ekle. Mevcut `enclosure`/`brand` hedeflerini değiştirme.
- Hedef GLB boyutu ≤ ~1 MB. OpenSCAD'in köşeli yüzeyleri yuvarlak köşelerde yumuşak görünmeli. Ön yüzdeki marka işareti kabartması ve ışık yarığının basamağı okunmalı.

**Sahne:**
- Malzeme: mat beyaz plastik (ASA/PETG; pürüzlü, hafif yarı-mat). Ekran camı siyah ve parlak; ekran dokusu emissive. Metalik görünüm yok (kasa kuralı: metal yok).
- Işık: yumuşak stüdyo ışığı. **Çalışma anında dış CDN'den HDR çekme.** drei'nin `Environment preset` seçenekleri uzaktan yükler; bunun yerine `Lightformer` kullan ya da HDR'yi `public/` altına koy. Temas gölgesi kullan. Koyu temada cihaz yine beyaz kalır, ortam ışığı kısılır.
- **Tek kalıcı canvas.** Canvas, `(panel)` ve `(platform)` layout'larında bir client bileşeninde yaşar, böylece navigasyonda ve `router.refresh()` (AutoRefresh, WD-15) sırasında yeniden mount edilmez. Dashboard'daki "hero" konumu ile diğer sayfalardaki "köşe" konumu arasında yay animasyonuyla geçer (FLIP ya da kamera/viewport animasyonu; seçimini gerekçelendir). Köşe konumu üst ornament'lerin yanında olmalı, içeriği ve dock'u örtmemeli.
- Köşedeki model bir bağlantıdır: `/devices`'a gider ve erişilebilir adı durumu söyler (ör. "Physical Masters: 22 of 24 online").
- Etkileşim: yatayda yaklaşık ±35°, dikeyde ±15° sürükleme; bırakınca yayla ana açıya dönüş; boştayken çok hafif süzülme. Reduce Motion açıkken sabit açı. Sürükleme sayfa kaydırmasını ve metin seçimini bozmamalı (`touch-action` dikkat).
- Performans: `three`/R3F yalnızca istemci chunk'ında ve ilk boyamadan sonra yüklenir (`next/dynamic`, `ssr: false`). Canvas'ı `frameloop="demand"` ile çalıştır, yalnızca hareket ve doku değişiminde `invalidate` et, sekme gizliyken dur. DPR en fazla 2. Model yüklenene kadar yer tutucu göster, sonra fade-in yap.
- Yedek yol: WebGL yoksa ya da context kaybolursa statik poster (sahneden üretilmiş PNG, `public/models/`) ve üstünde 2D ekran gösterilir.
- `proxy.ts` matcher'ı: giriş sayfası da modeli gösterecekse `models/` yolunu oturum yönlendirmesinden muaf tut (`brand/` gibi).

### 4.4 Cihaz ekranı (yuvarlak, 240×240)

- Ekran dokusu, `round-ui-spec.md`'deki dili birebir izleyen ortak bir çizim modülünden gelir: halka, renkler, şablon A/B, pip'ler, slot genişlikleri, Inter + Phosphor. Aynı modül hem 3D dokuyu (Canvas2D → `CanvasTexture`) hem de 2D küçük görüntüleri çizer. `display-preview.tsx`'teki dikdörtgen e-ink önizlemesi bununla değiştirilir.
- Ne gösterilir:
  - **Dashboard ve köşe:** web'e özgü bir **filo ekranı**. Spec dilinde tasarla: halka çevrimiçi oranını gösterir; rengi en kötü durumdan gelir (hepsi çevrimiçi → yeşil, çevrimdışı var → turuncu, Safe Hold var → kırmızı). Ortada `22/24`, altında "online", altında canlı oturum sayısı. Veri `loadDashboard` figürlerinden gelir. Platform konsolunda P01'in sağladığı filo verisi kullanılır; attendance içeriği gösterilmez (AD-09).
  - **W08 cihaz detayı ve kurulum sihirbazı:** kalıcı model o cihazı temsil eder ve sayfanın hero'su olur. "Display now" kartının yerini alır. Ekran, raporlanan duruma göre spec'teki ekranı gösterir (Ready, Broadcasting, Safe Hold, Offline…). Sihirbazda kod adımında 04-pairing, beklemede bağlanma/sync, sonda Ready gösterilir.
  - **W07 liste:** her satırda/kartta ortak modülle çizilmiş küçük 2D yuvarlak ekran. Birden fazla 3D model kullanılmaz.
- Bir ekranın verisi API'de yoksa (ör. `present/enrolled`) o slot boş kalır (spec §7). **Backend'e ve `packages/contracts`'a dokunma**, yeni endpoint ekleme.
- Ekrandaki bilgi DOM'da da metin olarak bulunmalı (görünür ya da görsel olarak gizli). Canvas `aria-hidden` olur. 5 sn'lik yenilemede ekran okuyucuyu sürekli konuşturan bir live region kullanma.
- Not: RAD'deki Physical Master dikdörtgen ekranlı ESP32-C3'tür. Panel, kullanıcının gerçek cihazını (ESP32-S3 + yuvarlak GC9A01) gösterir. Bu sapma SDD'ye yazılacak; RAD dosyalarına dokunma.

### 4.5 Sayfalar

- **Dashboard (W02):** ortada büyük model, büyük başlık ("Good evening, Ayşe" + tarih). KPI'lar modelin iki yanında cam kartlar, "Needs attention" altında. Geniş ekranda kompozisyon dengeli olmalı; dar ekranda model üstte, kartlar altta.
- **Diğer sayfalar:** büyük başlık + cam pencereler içinde mevcut içerik. Tablolar, formlar ve dialog'lar aynı bileşen API'leriyle yeni görünüme geçer. `components/ui/primitives.tsx` arayüzünü koru ki sayfalar az değişsin.
- **Giriş ekranları:** cihaz modeli 01-boot ekranıyla (marka) büyük olarak, yanında cam giriş kartı.
- **Platform konsolu:** aynı kabuk. Dock'ta role göre bölümler; model platform filosunu temsil eder.

---

## 5. Teknik kurallar (değişmez)

- WD-01…WD-15 korunur: Server Component varsayılan; BFF oturumu ve httpOnly çerezler; `proxy.ts` yenilemesi; API çağrıları yalnızca `lib/api` üzerinden; formlar `useFormAction`; `Field`/`FieldSet` erişilebilirlik bağlantıları; native `<dialog>`; `AutoRefresh` ile `router.refresh()`.
- CSS Modules + `globals.css` token'ları. Tailwind ya da hazır UI kütüphanesi ekleme. Modülde `.x span` gibi geniş seçicilerden kaçın (bir kere `Tile` ikonunu boyamıştı; `auth.module.css`'teki `.choice span` hatası hâlâ duruyor, bu iş sırasında düzelt).
- Yeni bağımlılıkları en aza indir: `three`, `@react-three/fiber`, gerekirse `@react-three/drei`; dönüşüm için dev bağımlılıkları. React 19.3 ve Next 16.4 uyumluluğunu kontrol et, sürümleri tam sabitle. Her yeni paket için kullanıcıya bir satır gerekçe yaz.
- Mevcut e2e testleri rol ve etiketle seçer. Navigasyonun `aria-label`'ını ("Sections") ve bağlantı adlarını koru. Bir testi değiştirmen gerekiyorsa nedenini yaz ve anlamını zayıflatma.
- Headless Chromium'da WebGL'in ekran görüntülerinde gerçekten çizildiğini doğrula (boş canvas olmasın). Gerekirse Playwright'a SwiftShader/ANGLE başlatma argümanları ekle.

---

## 6. Kapsam dışı

- API, `packages/contracts`, Prisma şeması, firmware, `.scad` dosyaları, RAD/`ui/`/`uml/` teslim dosyaları.
- Işık yarığında durum rengi, patlatılmış görünüm, birden fazla 3D model (kullanıcı seçmedi; sonra istenebilir).
- Mobil uygulama (`apps/mobile`).

---

## 7. Çalışma sırası ve onay noktaları

Her onay noktasında `apps/web/e2e/screenshots/` altına **açık + koyu**, **masaüstü (1440×900) + mobil (390×844)** ekran görüntüleri üret. Dosyaların yollarını ve kısa bir değişiklik özetini kullanıcıya ver, sonra **onay bekle**. Onaydan sonra commit'le ve devam et.

0. **git** (§3). Kullanıcıya ilk commit'in hash'ini ve ignore edilen önemli yolları bildir.
1. **Model + kabuk + dashboard:** GLB hattı, kalıcı canvas, dock, ornament'ler, ⌘K, filo ekranı, dashboard kompozisyonu, hero ↔ köşe geçişi. Ek olarak geçişi gösteren kısa bir Playwright videosu ya da kare dizisi üret. **Bu en önemli onay noktası:** dil burada oturur.
2. **Cihaz sayfaları:** W07 liste, W08 detay (model hero), kurulum sihirbazı (`/devices/new`, `/devices/[id]/setup`).
3. **Kalan kurum sayfaları:** users, courses (+ rooms, terms), imports, policies, reports (+ audit, exports, retention), notifications.
4. **Giriş ekranları ve platform konsolu** (P01–P03 + admins, settings, audit, institutions detay, firmware rollouts).
5. **Bitiş:** dokümanlar (§9) ve tam doğrulama (§8).

Belirsiz bir tasarım kararında tahmin etme; seçenekleri ve kendi önerini kullanıcıya kısa yaz.

---

## 8. Doğrulama

Her onay noktasından önce `apps/web` içinde:
- `pnpm typecheck` ve `pnpm lint` temiz olmalı.
- `pnpm test:e2e`: 14 test geçmeli. E2E kendi veritabanını (`pruvision_e2e_web`) ve sunucularını kendisi başlatır.
- `pnpm build`: `three` sunucu paketine ve 3D olmayan ilk yükleme JS'ine girmemeli. Build çıktısındaki route boyutlarını önce/sonra karşılaştırıp raporla.
- Gerçek veriyle elle kontrol: `DB_MODE=local make up` (panel :3001, `ayse@demo.edu.tr` / `Pruvision2026`). Gerçek cihaz `PM-S3-4B1FC4`, oda B-204. Docker açıkken `DB_MODE=local` şart; yoksa boş compose veritabanına bağlanır.
- Reduce Motion, Reduce Transparency, koyu tema ve klavyeyle gezinme ayrı ayrı denenmeli (Playwright `emulateMedia` ile).

Başarısız bir adımı gizleme: çıktısıyla birlikte raporla.

---

## 9. Dokümanlar

- `sdd/web-design.md`: WD-09'u güncelle (sidebar → dock + spatial kabuk). Yeni kararları WD-16 ve sonrası olarak ekle (kalıcı 3D sahne, model hattı, ekran çizim modülü, filo ekranı, yedek yol, performans bütçesi). Dokümanın dili İngilizce.
- `CLAUDE.md` → "Web paneli" bölümü: kısa ve Türkçe notlar (model nasıl yeniden üretilir, `make web-model`, canvas nerede yaşar, bilinen sorunlar).
- Bu dosya (`apps/web/SPATIAL_UI_PROMPT.md`) iş bitince silinebilir; silmeden önce kullanıcıya sor.
