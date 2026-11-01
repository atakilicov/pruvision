# PRUVISION: RAD Projesi

Bu klasör bir üniversite bitirme projesinin (COMP/SOFT 4902–4912) **Requirements Analysis Document (RAD)** teslim çalışmasıdır. Kod tabanı yoktur; çıktılar doküman, UML modeli ve UI mockup'larıdır. Önceki sohbetin dökümü `allchat.md` içindedir.

- Öğrenci no: **22COMP1035**
- Kullanıcıyla iletişim: **Türkçe**. RAD metinleri: **İngilizce** (akademik dil).
- Şablon: üniversitenin Word şablonu "RAD TEMPLATE FOR COMP_SOFT4902_4912". Bölüm numaralarını bu şablona göre kullan.

## Teslim edilecek dosyalar

| Dosya | Format | İçerik |
|---|---|---|
| `RAD_22COMP1035.pdf` | PDF | Şablondaki bütün RAD bölümleri |
| `RAD_22COMP1035.vpp` | Visual Paradigm Project | Use Case, Class, Sequence ve State Machine diyagramları (birden fazla .vpp varsa aynı isimle zip) |
| `PRUVISION_UI_22COMP1035.pdf` | Navigable PDF | Mobil + web ekranları. Ekranlar arasında PDF içi tıklanabilir linkler olmalı (ör. Login → Dashboard → Attendance Details) |

Proje **solo**. Dosya adlarında yalnızca 22COMP1035 kullanılır.

## .vpp hakkında

- `.vpp`, Visual Paradigm'e özel bir formattır. Elle yazılamaz; yalnızca VP'nin kendisi (GUI veya CLI/plugin) üretebilir.
- Çözüm: `uml/vp-plugin/` altındaki plugin, VP'nin `com.vp.cmd.Plugin` aracıyla GUI açmadan bütün modeli ve diyagramları kurup kaydediyor (ayrıntılar aşağıda).
- XMI importu yalnızca model elemanlarını taşıyor, diyagramları taşımıyor. Bu yüzden XMI yalnızca yedek bir yol.

## UML kaynakları (`uml/`)

- **Teslim:** `uml/RAD_22COMP1035.vpp` (10 diyagram). Visual Paradigm plugin'i ile GUI açmadan üretiliyor.
- **Tek kaynak:** `uml/tools/model.py`. Diyagram değişikliğini burada yap; `.puml`/`.vpp` dosyalarını elle düzenleme. VP yerleşim koordinatları `uml/tools/vpp_spec.py` içinde.
- `sh uml/vp-plugin/build_vpp.sh` → `.vpp`'yi yeniden üretir (VP Desktop `/Applications` altında kurulu olmalı).
- SDD `.vpp`: `sh uml/vp-plugin/build_vpp.sh sdd/SDD_22COMP1035.vpp sdd_vpp_spec.py`. Kaynak `uml/tools/sdd_vpp_spec.py` (SDD Fig. 1–10'un aynısı; LaTeX figürüyle birlikte değiştir). Sequence yerleşimi iki spec'te ortak: `uml/tools/vpp_common.py`.
- `python3 uml/tools/generate.py` → `uml/puml/*.puml` + XMI; `python3 uml/tools/render.py <plantuml.jar>` → `uml/preview/` + önizleme PDF'i (Graphviz gerekmez).
- VP CLI notları:
  - `scripts/*.sh` sistem Java'sıyla çalışmaz (MaxPermSize hatası verir). Java'yı `jre.bundle` (Java 11) ile doğrudan çağır.
  - Class shape'lerinde `fitSize()` GUI'siz çalışırken boyutu 0 yapar; boyutu açıkça ver.
  - Package shape'i class'ların üstüne çiziliyor ve onları gizliyor (çocuk shape yapınca da). Gruplama çerçevesi için spec'te `FRAME` komutu: şeffaf dolgu + `sendToBack()`.
  - `ExportDiagramImage` tek diyagram dışa aktarırken `-out` parametresini dosya yolu olarak kullanır.
- Kullanılan VP deneme sürümü: VP'den dışa aktarılan görseller filigranlı çıkar. RAD şekilleri için PlantUML SVG'lerini kullan.

## RAD PDF (`rad/`)

- LaTeX kaynağı: `rad/main.tex` + `rad/sections/*.tex`. Teslim dosyası: `rad/RAD_22COMP1035.pdf`.
- Derleme: `cd rad && latexmk -xelatex main.tex && cp main.pdf RAD_22COMP1035.pdf`. TeX Live `~/texlive/2025/bin/universal-darwin` altında; font Times New Roman (XeLaTeX + fontspec).
- Biçim Word şablonuyla aynı: A4, 1,905 cm kenar boşluğu, 12 pt, 1,5 satır aralığı, "Page X of Y" altbilgisi.
- UML figürleri: `rad/figures/*.pdf`, `uml/preview/*.svg` dosyalarından cairosvg ile üretiliyor (Ghostscript yok, EPS yolu çalışmıyor).
- Figür numaraları: 1 bağlam, 2 doğrulama pencereleri, 3–5 use case, 6–7 class, 8–10 sequence, 11–12 state, 13–14 navigasyon, 15–17 UI mockup seçkisi, 18 Gantt.
- Kaynakçadaki her kaynak 14 Ekim 2026'da açılıp doğrulandı. Columbia Business School sayfası doğrulanamadığı için kullanılmadı; onun yerine Acadly'nin CBS sayfası kullanılıyor.
- Kaynak doğrulamasının düzelttiği iddialar: BLE ile süre/süreklilik ölçümü yeni değil (Bayılmış 2016, Akçay & Altay 2023). Hacettepe E-Yoklama'nın Bluetooth modunda uygulama ders boyunca açık kalıyor. Mondal & Mondal makalesinin yılı 2023.

## UI mockup PDF (`ui/`)

- `ui/build.py` (ekran içerikleri) + `ui/style.css` → HTML; `sh ui/build_pdf.sh <qrcode kurulu python>` headless Chrome ile `ui/PRUVISION_UI_22COMP1035.pdf` üretir (33 sayfa: index + 32 ekran).
- Mockup içindeki her buton, satır, tab ve sidebar öğesi `<a href="#ID">`; Chrome bunları PDF'te iç bağlantı (named destination) olarak koruyor. `build.py` kırık bağlantı varsa hata verir.
- Ekran kodları: M01–M03 ortak, S01–S07 öğrenci, I01–I08 eğitmen, W01–W10 kurum yöneticisi, P01–P03 platform, D01 Physical Master ekranı. RAD Fig. 13–14 navigasyon haritasıyla uyumlu.
- Görsel dil: Apple (iOS grouped list, large title, SF Pro, sistem renkleri; web için macOS sidebar). Örnek veriler kurgusal ve sayfalar arasında tutarlı (ör. B-112 Safe Hold, 22/24 cihaz çevrimiçi).
- `python ui/crop_figures.py` → RAD figürleri `rad/figures/ui_*.png` (UI değişince yeniden çalıştır, sonra RAD'i derle).
- Teslim kopyaları: `teslim/` klasörü (üç dosya). Kaynak dosya değişince buraya yeniden kopyala.

## SDD / API tasarımı (`sdd/`)

- **SDD teslim dosyası (31 Ekim):** `sdd/SDD_22COMP1035.pdf` (39 sayfa, kopyası `teslim/`'de). LaTeX kaynağı `sdd/tex/` (RAD ile aynı biçim; şablon bulunamadığı için Bruegge & Dutoit SDD yapısı). Derleme: `cd sdd/tex && latexmk -xelatex main.tex && cp main.pdf ../SDD_22COMP1035.pdf`. Diyagramlar TikZ ve pgf-umlsd ile yazıldı, PlantUML kullanılmadı. Markdown notları (aşağıdakiler) SDD'nin ayrıntılı ekleridir. Yeni kaynaklar 31 Ekim'de doğrulandı; Android ScanFilter ve Bluetooth 0xFFFF iddiaları doğrulanamadığı için metinde yok. Kapak tarihi 31 October 2026. UML projesi `sdd/SDD_22COMP1035.vpp` (1 Kasım, 10 diyagram; kapakta ve 1.4'te anılıyor, kopyası `teslim/`'de).
- `sdd/api-design.md`: backend mimarisi ve API tasarımı (İngilizce, SDD'ye girdi; WP4 Task 4.1–4.3, SDD teslimi 30 Ekim 2026).
- Yaklaşım (kullanıcı onayladı, 23 Ekim 2026): NestJS **modüler monolit**. Her özellikte `controller → service → repository` katmanları var. Kuralı zengin özellikler (sessions, records/evidence, policy, devices, identity) ayrıca framework'süz bir `domain/` klasörü ve repository port'u kullanır. Service HTTP exception fırlatmaz, `DomainError` fırlatır. Modüller birbirine yalnızca `index.ts` ve outbox event'leri üzerinden erişir; `forwardRef` kullanılmaz. Brocoders boilerplate'i fork edilmedi (TypeORM/Mongo, tek tenant), yalnızca klasör düzeni örnek alındı.
- Modüller: NFR-M2'deki 6 modül (identity, institution, scheduling, attendance, devices, reporting) + policy, import, platform, audit, notifications.
- RAD analiz modelinden bilinçli sapmalar `api-design.md` §4'te listeleniyor (rol kümesi, CANCELLED, beaconMinor yerine HMAC token, MobileMaster entity değil). RAD dosyaları değiştirilmez.

## Makefile (kök dizin)

- `make` komutları listeler. İlk kurulum: `make setup`; her şeyi başlatmak: `make up` (API :3000 + panel :3001).
- Veritabanı: Docker açıksa compose (5432), değilse `.local/pgdata` altında Homebrew PostgreSQL 15 (54329). `DB_MODE=docker|local` ile zorlanabilir. `db-up` dev, test ve e2e veritabanlarını oluşturur.
- Geliştirme verisi (cihaz kaydı, oturumlar) **yerel** PostgreSQL'de (`.local/pgdata`, 54329). Docker açıkken `make up` compose PostgreSQL'ini (5432, ayrı ve boş) seçer; bu yüzden `DB_MODE=local make up` kullan. 24 Ekim'de eski veri başka bir oturumun geçici klasöründen `.local/pgdata`'ya taşındı; boş kalan kopya `.local/pgdata.empty-20261024` (silinebilir).
- Saat dilimi (24 Ekim): Prisma pg adapter zamanı bölgesiz metin gönderiyor; oturum UTC'ye sabitlendi (`src/shared/prisma/pg-session.ts`, `PrismaService` ve seed kullanıyor). Öncesinde İstanbul saatindeki yerel PostgreSQL'de kayıtlar 3 saat kaymıştı; dev veritabanı sıfırlandı, kart yeniden eşleştirildi.
- Mosquitto: `compose.yaml` her açılışta şifre dosyasını silip yeniden yazar (`mosquitto_passwd -c` var olan dosyayı reddediyordu). API broker yokken de açılır ve arka planda yeniden bağlanır.
- Diğer hedefler: `migrate` (üç veritabanına), `migration NAME=...`, `seed`, `test`, `test-e2e`, `test-web`, `check`, `contracts`, `certs`/`mqtt-up`, firmware için `fw-build`/`fw-flash PORT=...` (ESP-IDF v6.1).

## Backend kodu (`apps/api`)

- pnpm workspace (kökte `pnpm-workspace.yaml`). Stack: NestJS 12 (**ESM**: relative import'lar `.js` uzantılı), TypeScript 6, Prisma 7 (`pg` driver adapter, `prisma.config.ts`, client `src/generated/prisma`'ya üretilir ve git'e girmez), Vitest, oxlint, dependency-cruiser.
- Şema: `apps/api/prisma/schema/<modül>.prisma`. FK yalnızca modül içinde; modüller arası referans düz UUID kolonu (AD-14).
- Komutlar (`apps/api` içinde): `pnpm check` (typecheck + lint + depcheck + unit), `pnpm test:e2e` (`DATABASE_URL`'deki gerçek PostgreSQL ister), `pnpm prisma:migrate`, `pnpm build`.
- Swagger plugin'i yalnızca `*.dto.ts`, `*.query.ts` ve `*.response.ts` dosyalarını okur; başka uzantıyla yazılan DTO OpenAPI'de boş çıkar.
- dependency-cruiser'da pnpm yolları `../../node_modules/.pnpm/...` biçiminde çözülür; node_modules desenlerini `^` ile başlatma.
- Yerel servisler: kökte `compose.yaml` (postgres:17, redis:7). Docker kapalıysa Homebrew PostgreSQL 15 ile geçici instance açılabilir (`LC_ALL=en_US.UTF-8` gerekli, socket yolu 103 karakteri aşmamalı).
- Örnek modül: `modules/scheduling/rooms` (CRUD referansı; yeni basit özellikler bu düzeni izler).
- Modüller arası public API'ler: `InstitutionDirectory` (institution), `MemberDirectory` (identity; üye/rol doğrulama), `PolicyCatalog` (policy; `snapshotFor` sessions içindir), `AuditLog` (audit). `/courses/{id}/policy` scheduling'de; policy, scheduling'e bağımlı değil.
- Outbox: değişikliği yapan transaction içinde `Outbox.publish(...)` çağrılır. İşleyiciler `onModuleInit` içinde `Outbox.subscribe(...)` ile kaydedilir ve idempotent olmalıdır. E2E'de `OUTBOX_POLL_MS=0` olduğu için testler `app.get(OutboxRelay).drain()` çağırır. Relay işleyicileri istek dışında çalıştırır; bu yüzden onların çağırdığı servisler `TenantContext` değil açık `institutionId` alır.
- Kanıt token'ları: `shared/identifiers` altında `bleToken` / `qrPayload`. Testte gizli değer `app.get(SecretBox).open(session.identifierSecret)` ile çözülür.
- Slot ekleme/düzenleme/silme o slotun gelecekteki `SCHEDULED` oturumlarını hemen yeniden üretir (`SessionsService.syncSlot`) ve cihaz programı yeniden yayınlanır; dönemdeki "Generate sessions" yalnızca eksikleri tamamlar. Slot en az pencere sayısı kadar dakika sürmeli (`SLOT_TOO_SHORT`).
- Ders erişimi: `CoursesService.requireManageable` (admin her dersi, eğitmen yalnızca atandığı dersi yönetir). Ders altındaki özellikler bunu kullanır.
- Transaction: birlikte başarılı olması gereken yazmalar `@Transactional()` servis metodunda yapılır. Repository'ler `Database.client` kullanır, `PrismaService`'i doğrudan kullanmaz. E-posta commit'ten sonra gönderilir. Login'deki hatalı deneme sayacı bilinçli olarak transaction dışındadır, çünkü hata fırlatılınca geri alınmamalı.
- Migration: bu ortamda `prisma migrate dev`, uyarı içeren değişikliklerde (ör. yeni unique index) etkileşimli onay istediği için durur. Bu durumda `prisma migrate diff --from-config-datasource --to-schema prisma/schema --script > prisma/migrations/<ts>_<ad>/migration.sql`, ardından `prisma migrate deploy` ve `prisma generate` kullanılır.
- Zaman: domain kararları `Clock` ile verilir. E2E'de `createTestApp({ clock: new TestClock(...) })` kullanılır. Slot saatleri kurumun saat diliminde, oturumlar UTC'dir (Luxon).
- Seed: `pnpm prisma:seed`. Seed oturum üretmez; Ayşe olarak `POST /api/v1/terms/{id}/session-generation` çağrılır. Kişiler RAD senaryolarındaki kurgusal kişilerdir (`ayse@demo.edu.tr` admin, `kaya@demo.edu.tr` iki kurumlu eğitmen, `elif@ogr.demo.edu.tr` öğrenci …); hepsinin şifresi `Pruvision2026`.
- E2E testleri **ayrı test veritabanında** çalışır: `DATABASE_URL=.../pruvision_test pnpm test:e2e`. Compose bu veritabanını `infra/postgres-init.sql` ile oluşturur. Session clock bütün kurumlara baktığı için testler sayıya değil, kendi kayıtlarına göre assert eder. Arka plan döngüleri testte kapalıdır (`OUTBOX_POLL_MS`, `SESSION_CLOCK_MS`, `DEVICE_PRESENCE_MS` = 0); `TestClock` ile `drain()` ve `tick()` elle çağrılır. Provider değiştirmek için `createTestApp({ overrides: [...] })` kullanılır (cihaz CA'sı, `RecordingDeviceChannel`).
- Cihaz CA'sı: `pnpm tsx scripts/create-dev-device-ca.ts >> .env`. CA yoksa cihaz kaydı 503 `DEVICE_CA_NOT_CONFIGURED` döner. `@peculiar/x509` öncesinde `reflect-metadata` import edilmelidir.
- E2E: `test/support` altında `createTestApp` (Mailer yerine `Mailbox`) ve `Fixtures` var. Her test kendi kurumunu ve kullanıcısını oluşturup siler.

## Web paneli (`apps/web`)

- Next.js 16.4 (App Router, React 19). Bu sürümde breaking change'ler var; kod yazmadan önce `node_modules/next/dist/docs/` altındaki ilgili rehberi oku. Middleware'in adı artık `proxy.ts`; `cookies()`, `params` ve `searchParams` asenkron.
- `cacheComponents` kapalı (WD-02). Oturum BFF deseniyle yönetiliyor: token'lar httpOnly çerezlerde, yenilemeyi `proxy.ts` yapıyor (WD-03/04). 401 gelince kullanıcı `/auth/expired`'a yönlendirilir; bu route çerezleri temizler ve yönlendirme döngüsünü önler.
- API tipleri `packages/contracts`'tan gelir. API değişince kökte `pnpm contracts` çalıştırılır; istemci `openapi-fetch`. API çağrıları yalnızca `lib/api` üzerinden yapılır.
- Formlar `<form action>` değil `useFormAction` (onSubmit + startTransition) kullanır. Sebep: React 19'un otomatik form sıfırlaması, hatalı gönderimden sonra kullanıcının yazdığı değerleri siliyordu (WD-07).
- `Field` bileşeni `name` ister ve `htmlFor` + `aria-describedby` bağlantısını kurar; onay kutusu grupları `FieldSet` ile yazılır.
- CSS Modules + `globals.css` token'ları (mockup renkleri, cam `--glass*`, koyu mod, Reduce Transparency'de opak). Bir modülde `.x span` gibi geniş seçicilerden kaçın: bir keresinde `Tile` ikonunu boyamıştı.
- Görsel kontrol: Playwright ekran görüntüleri `apps/web/e2e/screenshots/` altına yazılır (git'e girmez). `e2e/spatial.spec.ts` bütün ekranları açık/koyu, masaüstü (1440×900) ve mobil (390×844) olarak yazar.
- E2E: kendi veritabanı `pruvision_e2e_web` (seed'li). Playwright, derlenmiş API'yi (:3100) ve paneli (:3101) kendisi başlatır. Her koşu yeni cihaz ve kişi bıraktığı için filo sayıları büyür.
- Arayüz (25 Ekim): visionOS tarzı spatial kabuk, kararlar `sdd/web-design.md` WD-16–WD-23. Kenar çubuğu yok: bölümler alttaki dock'ta (`nav aria-label="Sections"`, 640 px altında tam genişlik sekme çubuğu) ve ⌘K komut paletinde. Üstte ornament'ler: kimlik, arama, hesap menüsü (Sign out burada), köşedeki küçük cihaz.
- 3D Physical Master: tek R3F canvas'ı `features/devices/stage/stage.tsx` (`StageProvider`) tutar; `(panel)`, `(platform)` ve `sign-in` layout'larında olduğu için navigasyonda ve `router.refresh()`'te yeniden yüklenmez. Sayfalar canvas render etmez, cihazın yerini `<DeviceSlot variant="hero|page|corner">` ile işaretler; sahne en önemli görünür slota uçar. three.js yalnızca `features/devices/model` içinde ve `next/dynamic` ile yüklenir; WebGL 2 yoksa poster (`physical-master.png`) ve üstüne çizilen 2D ekran kalır.
- Cihaz ekranı `features/devices/display`: `draw.ts` firmware'in `round-ui-spec.md`'sine göre 240×240 çizer (3D doku ve W07'deki küçük ekranlar aynı kod); `device-screens.ts` cihaz durumuna, odanın bugünkü oturumlarına ve canlı sayıya göre ekranı seçer. Firmware ekranları değişirse buraya da yansıt.
- Model: `make web-model` → OpenSCAD (snapshot, manifold) `.scad`'dan ön/arka kapak STL'si → `public/models/physical-master.{glb,json}` (AO vertex renklerine gömülü) + headless Chrome ile poster `physical-master.png`; marka SVG'lerini `public/models/brand/`'e kopyalar. Kasa değişince çalıştır ve çıktıları commit'le; `.scad` yalnızca okunur. Ekran fontları: `python3 apps/web/scripts/freeze-display-fonts.py` (`pip install fonttools brotli`), firmware fontları değişince.
- Bilinen: Lightning CSS `backdrop-filter` ile `-webkit-backdrop-filter` birlikte yazılınca yalnızca prefix'liyi bırakıyor ve Chrome'da blur kayboluyor; yalnızca prefix'siz yaz. Platform hesabıyla girişte API logunda "This endpoint needs an institution-scoped token" görünür (signIn önce `/dashboard`'a yönlendiriyor, layout `/platform`'a çeviriyor; Server Action değiştirilmedi). Ön kapağın dudak kenarında yakından bakınca hafif AO çizgileri kalıyor.

## Physical Master firmware (`firmware/`)

- Donanım (kullanıcının elindeki, kesin): Waveshare **ESP32-S3-Zero** (S3FH4R2: 4 MB flash, 2 MB PSRAM, native USB, RGB LED GPIO21) + **GC9A01 1,28" yuvarlak** 240×240 TFT. RAD'deki ESP32-C3 ve dikdörtgen ekrandan sapma; SDD'ye yazılacak, RAD değiştirilmez. D01 mockup'ı dikdörtgen kaldı.
- ESP-IDF **6.1** (EIM ile `~/.espressif`). Her terminalde `source ~/.espressif/tools/activate_idf_v6.1.sh`, sonra `firmware/` içinde `idf.py -p /dev/cu.usbmodem101 flash monitor`. Hedef ve 4 MB flash `sdkconfig.defaults`'ta; `set-target` gerekmez.
- Pinler `main/board.h`: SCLK 12, MOSI 11, CS 10, DC 9, RST 8, BL 7. Jumper kabloda SPI 20 MHz. Panel ayarı: BGR + invert + mirror X (doğrulandı).
- mbedTLS 4.1: `mbedtls_md_hmac` private; HMAC için PSA (`psa_mac_compute`) kullan. Token kodu (`main/tokens.c`) backend'deki `shared/identifiers` ile aynı olmalı; açılışta device-protocol §3.2 test vektörlerini kontrol eder.
- Wi-Fi bilgileri git'e girmeyen `firmware/sdkconfig.local` dosyasında (`CONFIG_PV_WIFI_SSID/PASSWORD`). Defaults yalnızca yeni sembollere uygulanır; `sdkconfig.defaults` veya `sdkconfig.local` değişince `sdkconfig`'i silip yeniden derle. Bölüm tablosu `partitions.csv`: iki OTA alanı, her biri 1,9 MB.
- Arayüz: LVGL 9.5 (9.6 freetype/libpng çekiyor, kullanılmıyor) + `esp_lvgl_port` 2.9. Tasarım kaynağı `firmware/design/round-ui-spec.md` (mockup'lar `design/png`, galeri `design/index.html`; kullanıcı 24 Ekim'de hepsini onayladı). `main/ui.c` spesifikasyonun slot tablosunu uygular: sabit kutu, tek satır, `LONG_MODE_DOTS`; yeni metin eklerken §7.1 genişliklerine uy. LVGL çağrıları `lvgl_port_lock` altında. Fontlar `main/fonts/pv_*.c`: Inter 4.1 (OFL) + Phosphor 2.1.2 ikonları (MIT); SF Pro/SF Symbols lisans gereği kullanılamaz. Yeniden üretim: `design/tools/convert_fonts.sh` (önce `pyftfeatfreeze` ile tnum/zero). Kart LED'i (`led.c`) ekranla aynı durum rengini gösterir. PSRAM (2 MB quad) açık; LVGL malloc kullanıyor.
- Akış: `main.c` → kimlik yoksa `provisioning.c` (PSA ile P-256 anahtar + CSR, Crockford kodu, kayıt/sorgu; bekleyen kayıt NVS `pv_enrol`'da, yeniden başlatma sonrası aynı kodla devam) → `link.c` (esp-mqtt mTLS, büyük mesajları birleştirir) → `master.c` (Fig. 12 durum makinesi, saniyede bir). `schedule` mesajında `roomName` var.
- Yerel uçtan uca kurulum: Docker Desktop + `make mqtt-up`; broker sertifikası Mac'in LAN IP'siyle (`make certs HOSTS=<ip>`; IP'ler IP SAN olarak yazılır, mbedTLS DNS SAN'daki IP'yi kabul etmez); `apps/api/.env`'de `MQTT_URL/USERNAME/PASSWORD/PUBLIC_HOST`; firmware'de `CONFIG_PV_API_URL` (`sdkconfig.local`).
- Seri port: macOS'ta portu açmak kartı resetler. Logu tek bir uzun süreli okuyucuyla al (pyserial, `esp-idf venv`); `idf.py monitor` açıkken yükleme yapılamaz.
- Bilinen sorun (24 Ekim): MQTT birkaç dakikada bir `No PING_RESP` ile düşüyor, 30–60 sn sonra geri bağlanıyor (Wi-Fi −81 dBm, BLE ile ortak kullanımda modem uykusu zorunlu). Bu sırada cihaz OFFLINE_OPERATION'da yayına devam ediyor.
- BLE (WP3): test yayını iki aday biçimi birlikte gönderiyor (bkz. device-protocol §3.2). Android'de doğrulandı; iOS test edilmedi.
- Kart üstündeki RGB LED kapalı (`CONFIG_PV_STATUS_LED=n`, kullanıcı: çok parlak ve ısınıyor); harici LED'ler (GP5) gelene kadar yakılmıyor. `led_show` çağrıları kalıyor, açılışta LED söndürülür.
- Tuş (`button.c`, GPIO4 → GND, gömük delik): <1 sn yeniden başlat, 3 sn bırak = derin uyku (tuşla uyanır), 10 sn bırak = fabrika ayarı (NVS silinir). Pencere yayınlanırken kilitli. Olaylar `events` topic'inde `BUTTON_*` (device-protocol §3.7). Kart üstündeki BOOT (GPIO0) de aynı tuş gibi çalışır, ama uykudan uyandırmaz (strapping pini; RESET ya da GPIO4 kullan).
- Yayın ekranı (09, 24 Ekim, kullanıcı isteği): üstte küçük yayın simgesi ve küçük canlı sayaç `present/enrolled` (backend `live` topic'i, device-protocol §3.9); ders kodu tam merkezde (`pv_course32`/`26`); altında ders adı (uzunluğa göre 15 px → 14 px → iki satır + "…", `add_course_title`) ve eğitmen. Program mesajı `courseTitle`, `instructorName`, `enrolled` taşır. Pencereler halkanın içinde yay boyunca noktalar (`add_arc_dots`). Oda/bitiş satırı ve "Uygulama açık kalsın" kaldırıldı.
- Hareket: ekranlar 280 ms fade ile geçer (`lv_screen_load_anim`, eski ekran sonra silinir; bu yüzden ekrana bağlı tamponlar `LV_EVENT_DELETE` ile serbest bırakılır), dolu halkalar 600 ms'de dolar, meşgul halkası tek, ucu yuvarlak 120°'lik yay; 2 sn'de bir tur saat yönünde döner; LVGL spinner'ı kullanılmıyor.
- Kullanıcı adımları kendisi uyguluyor (yükleme, kablolama); komutları açıklamasız ver (zsh `#`'ı yorum saymıyor).

## Kasa (`hardware/enclosure`)

- Parametrik OpenSCAD modeli `pruvision_enclosure.scad`: 60×60×24 mm (kullanıcı istedi), iki parça. Sağ üstte ekran; sol altta logodaki gibi ışık yarığı: kasanın sol alt köşesi merkezli tek kavis, düz parça yok (çeyrek süperelips `gap_rx/gap_ry/gap_n`; düz hat + köşe kare göründüğü için reddedildi), üst yüzey 3,5 mm basamakla taşar, altında 1 mm açık yarık, LED'ler arkasında. ESP pertinaksın **ön** yüzünde, anten ışık yarığından sınıfa bakar (kullanıcı istedi, 24 Ekim; USB-C ön kapaktan, duvar 1 mm; `display_stack` 8,5 ile soket–alçak plaka payı ~0,7 mm). M2 insert, 4 vida simetrik köşelerde (±24; kullanıcı vida yerlerinin kaymasını istemiyor), ESP `esp_x=-11` ile vidaların arasında. Kullanıcı modeli OpenSCAD'de açık tutuyor: editörde eski hali kaydedip değişiklikleri ezebiliyor, düzenlemeden önce dosyayı kontrol et.
- Yerleşim kılavuzu: `tools/perfboard_layout.py` .scad parametrelerini okur → `layout/perfboard_layout.{html,pdf,png}` (1:1, iki yüz + kablo tablosu; `make enclosure` içinde, headless Chrome). Dış LED zinciri GP5 (330 Ω, 5V) olarak planlandı, firmware'de henüz yok. Pertinaks çift yüzlü 7×9 cm olmalı (kullanıcının 5×10 tek yüzlüsü yetmez). Vida M2×14 (16 alçak bölgede ön yüze batar). `part=open` içi gösterir, `fit_test` ekran deneme baskısı. Customizer'da kullanıcının kayıtlı "New set 1" seti eski 70 mm değerlerini taşır.
- Baskı paketi (24 Ekim): `make enclosure` → `print/PRUVISION_kasa_baski.zip` (`tools/build_print_pack.sh` + `print_sheet.py`, Türkçe talimat PDF'i). Parametreleri okuyan ortak kod `tools/scad_params.py`. Çakışma testi: `include` + `part="none"` ile `intersection(){front_cover(); components();}`; hacmi sıfır olmayan parça kalmamalı (24 Ekim'de temiz). Ekran kartı çevresinde 0,5 mm oyuk (pin çıkıntısı alçak plakaya 0,9 mm giriyordu), pertinaks 54×54, tuş deliği dikey yarık.
- Masa ayağı (24 Ekim): `part=stand` (baskı yönü aynı), `part=desk` önizleme. İki T başlı çıkıntı arka kapağın keyhole'larına girer (`KEYHOLE_*`, `keyhole_lip`; geometri önceki keyhole ile aynı). Cihaz 15° geride, alt kenarı masadan 28 mm (`stand_lift`, düz USB-C fişi için), kablo fişin altındaki yarıktan tabanın altındaki kanala. Taban 60 mm ve `corner_r`; dikme–taban arası `gap_n` kavisi (`corner_curve`). Çıkıntıların alt yüzleri baskıda ≤45° (dikme 15° eğik), giriş deliğinden geçiş/kayma/oturma kesişim testiyle temiz. Takım hafif: %100 doluluk önerildi.
- **Kullanıcı OpenSCAD editöründen kaydedip dosyayı eski haline döndürebiliyor** (24 Ekim 21:34'te oldu; düzenlemeler yeniden uygulandı, STL'ler baskı paketiyle bayt bayt aynı çıktı). Düzenlemeden önce dosyayı oku; bitince `make enclosure` STL'lerini kontrol et.
- Kurallar: kasa **metal olmaz** (BLE/Wi-Fi'yi keser); mat beyaz ASA/PETG, metal katkılı filament ya da metal pullu boya yok. ESP32 anteni ışıklı kavisin arkasında, metal ve kablodan uzak. Işık basamağın arkasındaki 0,7 mm deriden geçer (ayrı parça yok).
- Ekran modülü: Robotistan GC9A01, kullanıcının ölçümü: kart ~40 mm, altında ~5 mm pin çıkıntısı (cam çapı ve kalınlık tahmin). Ekranın yüksekliğini kullanıcı kendisi ayarlıyor.
- OpenSCAD: Homebrew'daki kararlı sürüm (`openscad`) Gatekeeper yüzünden kapalı; `openscad@snapshot` kurulu. Komut satırındaki önizleme (`-o x.png`) `difference` içeren kesiti çizmiyor; kesit için `--render --backend=manifold`. `make enclosure` STL ve önizlemeleri üretir.

## Marka (`brand/`)

- Kaynak: kullanıcının üç logo görseli (`brand/source/`, ChatGPT ile üretilmiş metalik render'lar, 24 Ekim). `make brand` → SVG'ler (`currentColor`) + `pruvision_brand.scad`. İşaret geometrik olarak yeniden kuruldu (render kenarlarına oturtulmuş süperelipsler; parametreler `build_brand.py` başında), yazılar render'dan izlendi (yaklaşık; özgün vektör gelirse değiştir).
- Kasa `include <../../brand/pruvision_brand.scad>` ile kullanır: ön yüzde üç kademeli işaret, arkada lockup (aynalı, tabla yüzü), masa ayağının arkasında işaret.
- Web (24 Ekim): `src/components/ui/brand.tsx` (`BrandMark`, `BrandLockup`; CSS mask + `currentColor`), giriş sayfaları ve üst ornament'teki kimlik hapı; sekme simgesi `src/app/icon.svg` (sistem temasıyla renk değiştirir) ve `apple-icon.png` (render'dan kırpılmış metalik kare). `public/brand/*.svg` ve `icon.svg`'yi `make brand` yazar; `brand.tsx`'teki `LOCKUP_RATIO` lockup viewBox'ından elle alındı. `proxy.ts` matcher'ı `icon.svg|apple-icon.png|brand/` yollarını oturum yönlendirmesinden muaf tutar (oturumsuz giriş sayfası logoyu yükleyebilsin diye); `models/` (3D model, poster, ekran fontları) da muaf.
- Cihaz: açılış ekranında (01) 64 px işaret + yazı, beyaz. Alfa görüntüler (`LV_COLOR_FORMAT_A8`, `firmware/main/pv_brand.c`) `make brand` ile üretilir, `image_recolor` ile boyanır. `pv_word22` yazı tipi kaldırıldı.

## Sistem özeti (PRUVISION)

PRUVISION, üniversiteler için **BLE tabanlı, periyodik kanıta dayalı yoklama sistemidir**.

- **Physical Master:** Sınıfa sabitlenen BLE yayın cihazı (ESP32-C3; dikdörtgen E-Ink 2,13" veya TFT 1,8" ekran). Aktif verification window'a ait attendance identifier yayınlar.
- **Mobile Master:** Eğitmenin telefonundan BLE yayını. Start, pause, resume ve stop desteklenir. iOS'ta foreground kısıtı olabilir.
- **Öğrenci mobil uygulaması (React Native):** Yayını algılar ve kanıtı backend'e gönderir. Offline durumda kanıtı yerelde saklayıp sonra senkronize eder.
- **Web yönetim paneli:** Next.js. **Backend:** NestJS API. **Veri katmanı:** Prisma.
- Çok kurumlu (multi-tenant) yapı vardır ve veri izolasyonu ile rol tabanlı erişim kontrolü uygulanır.
- Her oturumda birden fazla (taslakta 4) **verification window** bulunur. Yoklama, tek anlık okumaya değil, periyodik kanıtlara dayanır.
- Eksik kanıt **otomatik devamsızlığa dönüşmez**; kayıt `REVIEW_REQUIRED` durumuna düşer.
- KVKK: "Tüm veriler Türkiye'de kalır" ifadesi yasal zorunluluk değildir, PRUVISION'ın kendi ürün gereksinimidir. KVKK yurt dışı aktarımı kategorik olarak yasaklamaz.

### Aktörler ve use case'ler
Aktörler: Student, Instructor, Institution Admin, External Information System, System Admin, Superadmin. Toplam 19 use case (UC-01…UC-19), 3 diyagram: Student/Instructor (UC-01–10), Institution Admin (UC-01, 11–17), Platform Admin (UC-01, 18–19).

### Analysis class modeli (3.4.2)
- **Fig. 6, Institutional & Academic:** Institution, UserAccount, InstitutionalMembership, Course, Room, Enrollment, DataImportJob
- **Fig. 7, Attendance & Master:** AttendanceSession, AttendancePolicy, VerificationWindow, AttendanceRecord, AttendanceEvidence, AttendanceReview, AttendanceMaster (abstract) → PhysicalMaster, MobileMaster

Modelleme kararları (bunları koru):
- Student/Instructor ayrı sınıf değildir. Roller `InstitutionalMembership` üzerinden yönetilir.
- `AttendanceEvidence` ham BLE gözlemidir; `AttendanceRecord` ise hesaplanmış sonuçtur.
- `AttendancePolicy` oturuma bağlıdır. Politika değişikliği geçmiş sonuçları değiştirmez.
- Bunlar analiz düzeyindeki modellerdir; DB şeması veya implementasyon sınıfları değildir. Bu ayrıntılar SDD'ye kalır.

### Dynamic model (3.4.3)
- Fig. 8: Automatic Attendance, sequence (SCN-01)
- Fig. 9: Offline Evidence Synchronization, sequence (SCN-03)
- Fig. 10: Mobile Master Operation, sequence (SCN-04)
- Fig. 11: Attendance Record state machine (SCN-01, SCN-02). Durumlar: `PENDING → VERIFIED | REVIEW_REQUIRED → MANUALLY_APPROVED | REJECTED`. Manuel kararlar audit geçmişine yazılır.
- Fig. 12: Physical Master state machine (SCN-07, SCN-08). Akış: Provisioning → Connectivity → Config Sync → Ready → Broadcasting, ayrıca Offline Operation ve Safe Hold durumları. Güvenilir zaman veya config yoksa cihaz Safe Hold'a geçer ve geçerli kanıt üretmez.

## İlerleme durumu

1. ✅ 3.4.1 Use Case diyagramları (3 adet, PlantUML + draw.io + PDF taslak)
2. ✅ 3.4.2 Analysis Class diyagramları (Fig. 6–7)
3. ✅ 3.4.3 Dynamic Model (Fig. 8–12)
4. ✅ 4.1 Risks and Alternatives, 4.2 Project Plan taslağı (kullanıcının Gantt'ı; toplam 286 saat)
5. ✅ 5. Glossary ve 6. References (doğrulanmış kaynaklarla)
6. ✅ 3.4.4 UI: `ui/PRUVISION_UI_22COMP1035.pdf` (33 sayfa, tıklanabilir). Physical Master ekranı dikdörtgen (E-Ink 2,13" / TFT 1,8"), yuvarlak değil
7. ✅ `uml/RAD_22COMP1035.vpp`: 10 diyagram hazır
8. ✅ RAD PDF: `rad/RAD_22COMP1035.pdf` (LaTeX, 48 sayfa; 3.4.4'te navigasyon haritaları + mockup figürleri). Kapak tarihi hâlâ 16 October 2026
9. ✅ SDD: `sdd/SDD_22COMP1035.pdf` (31 Ekim 2026, son tarih 30 Ekim'di). Ayrıntılı notlar `sdd/*.md`; `api-design.md` §12'deki kararlar hâlâ onay bekliyor
10. ✅ Backend anlık durumu (23 Ekim 2026): `apps/api/README.md`. 84 operasyon, 50 unit + 52 e2e test. Açık işler: MQTT, notifications, reporting, import, platform.
11. 🔄 Web paneli (`apps/web`, 25 Ekim 2026). Tasarım: `sdd/web-design.md`.
    - Hazır: W01–W10 ve P01–P03 ekranları.
    - Spatial arayüz (25 Ekim, `feat/spatial-ui` dalı): dock + ornament'ler, kalıcı 3D cihaz (pano ortasında filo, diğer sayfalarda köşede, W08 ve kurulumda o cihaz), cam pencereler. İlk yük rota başına ~+10 KB gzip; 3D parça 250 KB gzip, sonradan yüklenir.
    - Physical Master (24 Ekim): W07 liste canlı yenileniyor; "Register device" → kurulum sihirbazı `/devices/new` (güç/Wi-Fi, seri no + eşleştirme kodu, boş oda) → `/devices/{id}/setup` (cihaz Ready olana kadar bekler). W08 detay: canlı durum (`AutoRefresh`, 5 sn), config desired/reported (Pending/Applied), oda taşıma, re-sync, restart (`POST /devices/{id}/reboot`, yalnızca cihaz raporlarken; audit `DEVICE_REBOOT_REQUESTED`), komut geçmişi (`GET /devices/{id}/commands`), sertifika, seri no yazılarak decommission.
    - Playwright e2e: 23 test (9'u spatial kabuk). E2E API'si broker'sız çalışır (`MQTT_URL` boş); cihaz durumu `e2e/support.ts` (`reportStatus`, `openAlert`) ile veritabanına yazılarak simüle edilir.
    - Bilinen: yerel PostgreSQL (Europe/Istanbul) ile Prisma pg adapter'ı zamanları UTC duvar saati olarak yazıp okuyor; API kendi içinde tutarlı ama SQL `now()` ile yazılan değerler API'ye 3 saat kaymış görünür. API e2e testleri `.env`'deki `MQTT_URL`'yi okur; broker açıkken `MQTT_URL= ` ile çalıştır (platform health testi `DISABLED` bekliyor).
12. 🔄 Firmware (`firmware/`, 24 Ekim 2026): uçtan uca doğrulandı: eşleştirme (claim) → mTLS MQTT → schedule/config → Fig. 12 → pencere yayını; kartın token'ı öğrenci kanıtı olarak `ACCEPTED`. Cihaz `PM-S3-4B1FC4`, B-204. Demo için COMP4902'ye cumartesi 15:26–15:38 B-204 ders saati eklendi (silinebilir). Açık: yuvarlak ekran arayüzünün yeniden tasarımı (yazılar üst üste biniyor), MQTT kopmaları, QR gösterimi, OTA, iOS BLE testi, SDD sapma kaydı.

Not: Önceki sohbetin use case ve class kaynakları `~/Downloads/PRUVISION_*` klasörlerinde duruyor. Güncel ve tutarlı sürüm `uml/` altındadır.

## Diyagram teslim kuralları
- Nihai RAD'de diyagramların altındaki kırmızı açıklama notlarını kaldır.
- Başlıkları "Figure N. ..." biçiminde caption olarak ver.
- Yazı boyutunu okunur tut.
- Figure numaralarını yukarıdaki sırayla tutarlı tut.

## Kaynaklar ve iddialar: kesin kurallar
- **Asla halüsinasyon yok.** Her alıntının açılabilen özgün linki olmalı ve kaynak, yazılan iddiayı gerçekten desteklemeli. Doğrulanamayan kaynağı kullanma, işaretle.
- **Türkiye** ve **yurt dışı** araştırmalarını ayrı ayrı yap ve ayrı sun.
- PRUVISION'ı "Türkiye'de ilk", "dünyada ilk" ya da mevcut çözümlerden "daha güvenilir/hızlı/hassas" diye tanıtma. Bunlar kanıtlanmış üstünlük değil, tasarım hedefidir. Karşılaştırmalı test olmadan üstünlük iddiası yazma.
- Mobile Master benzersiz değildir (ör. Hacettepe/Proliz Bluetooth yoklaması). Farklılaşmayı periyodik kanıt değerlendirmesi, Physical + Mobile Master'ın ortak modeli ve kesinti yönetimi üzerinden tanımla.
- Aynı ürünün kurumlara göre farklı uygulamalarını (not: doğrulanan Acadly sayfalarına göre hem UIC'de hem CBS'de otomatik yoklama için uygulamanın açık olması gerekiyor; önceki "UIC'de zero-tap" iddiası doğrulanmadı) kurumsal senaryo farkı olarak yaz; kaynaklardan birini yok sayma.

### Şu ana kadar doğrulanan kaynaklar
- **Türkiye:** Bayılmış & Özdemir (2016, DergiPark, BLE yoklama); 2023 tarihli ikinci bir yerli BLE yoklama çalışması (sınıfta kalma süresi takibi); Anadolu Üni. (2026, mobil QR); Düzce Üni. (2026, ÖBS entegre QR); İstanbul Bilgi Üni. (2026, BİLGİCampus Wi-Fi + QR); Hacettepe Üni. (QR, Proliz Bluetooth, manuel; resmi kılavuz PDF); Bursa Uludağ Üni. (2026–27 güz, karekodlu yoklama)
- **Yurt dışı:** Mondal & Mondal (2023, J. Educ. Health Promot., sistematik derleme); Puckdeevongs vd. (2020, MDPI *Information*, BLE + RSSI); Azmi vd. (2018, IEEE Xplore, UniSas); UIC Acadly rehberi + Acadly UIC FAQ; Acadly CBS öğrenci sayfası (Columbia'nın kendi sayfası doğrulanamadı, kullanılmıyor); Moodle Attendance dokümantasyonu; Top Hat "What's New" sayfası + Indiana Üni. Top Hat rehberi; Apple Core Bluetooth, Android Bluetooth izinleri, Bluetooth Core 6.0, ESP32-C3, MQTT 5.0, KVKK 6698, UN SDG 4/16

Doğrulanmış tam künyeler ve linkler `rad/sections/06-references.tex` içinde.
