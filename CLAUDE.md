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

- `make` komutları listeler. İlk kurulum: `make setup`. `make up`: veritabanı + MQTT broker (Docker açıksa) + API :3000 + panel :3001; Ctrl-C API ile paneli durdurur. `make down`: API, panel, veritabanı ve Docker servislerini durdurur, hiçbir şey silmez. `make status`: ne çalışıyor, kart USB'de mi.
- **Kullanıcı 25 Ekim'den beri her şeyi Makefile'dan kendisi yönetiyor.** Sunucuları arka planda başlatma ya da durdurma; gerekirse hangi `make` komutunu çalıştıracağını söyle. 24–25 Ekim'de iki `make up` ve başka bir Claude oturumunun `make api`'si aynı anda çalışıp 3000 portunda çakıştı.
- Veritabanı: `.local/pgdata` varsa yerel Homebrew PostgreSQL 15 (54329; geliştirme verisi burada), yoksa Docker açıksa compose (5432). `DB_MODE=docker|local` ile zorlanabilir. `db-up` dev, test ve e2e veritabanlarını oluşturur.
- Geliştirme verisi (cihaz kaydı, oturumlar) **yerel** PostgreSQL'de (`.local/pgdata`, 54329); compose PostgreSQL'i (5432) ayrı ve boş. 24 Ekim'de eski veri başka bir oturumun geçici klasöründen `.local/pgdata`'ya taşındı; boş kalan kopya `.local/pgdata.empty-20261024` (silinebilir).
- Saat dilimi (24 Ekim): Prisma pg adapter zamanı bölgesiz metin gönderiyor; oturum UTC'ye sabitlendi (`src/shared/prisma/pg-session.ts`, `PrismaService` ve seed kullanıyor). Öncesinde İstanbul saatindeki yerel PostgreSQL'de kayıtlar 3 saat kaymıştı; dev veritabanı sıfırlandı, kart yeniden eşleştirildi.
- Mosquitto: `compose.yaml` her açılışta şifre dosyasını silip yeniden yazar (`mosquitto_passwd -c` var olan dosyayı reddediyordu). API broker yokken de açılır ve arka planda yeniden bağlanır.
- Diğer hedefler: `migrate` (üç veritabanına), `migration NAME=...`, `seed`, `test`, `test-e2e`, `test-web`, `check`, `contracts`, `certs`/`mqtt-up`, firmware için `fw-build`/`fw-flash`/`fw-monitor` (ESP-IDF v6.1). Port, ESP32-S3'ün "USB JTAG/serial debug unit" kimliğinden bulunur; takılı bir telefon gibi diğer usbmodem portları seçilmez. `PORT=` ile elle verilebilir.

## Bulut demo (Google Cloud, 2 Aralık)

- Sunum için her şey tek bir e2-micro VM'de (ücretsiz katman, us-central1-a), Docker'sız: panel https://pruvision.kilicov.dev, API https://api.pruvision.kilicov.dev, MQTT `mqtt.pruvision.kilicov.dev:8883` (mTLS), PostgreSQL 16 yalnızca VM içinde. Ayrıntılar `infra/gcp/README.md`.
- GCP hesabı ve proje adı `CLAUDE.local.md`'de ve `infra/gcp/local.env`'de (ikisi de git'e girmez; depo herkese açık). Aktif gcloud yapılandırması iş hesabı; ona dokunma, komutlarda `CLOUDSDK_CORE_ACCOUNT`/`CLOUDSDK_CORE_PROJECT` kullan.
- Cloudflare DNS kayıtları DNS only (kullanıcı ekledi; wrangler girişinin DNS yetkisi yok). Kullanıcı Cloud Run'ı sordu: API sürekli döngüler ve MQTT bağlantısı tuttuğu, broker TCP istediği için uygun değil.
- Güncelleme: `make deploy` (Mac'te derler, yükler, migration'ı SSH tüneliyle uygular). VM'deki `/etc/pruvision/api.env` Mac'teki `.env` ile aynı JWT/şifreleme/cihaz CA anahtarlarını taşır; veri Mac'teki dev veritabanının dökümüyle başladı.
- Kart `PM-S3-4B1FC4` USB protokolüyle buluta yönlendirildi (`set`). Release APK `EXPO_PUBLIC_API_URL=https://api.pruvision.kilicov.dev` ile derlenir; Metro gerekmez.
- Android SDK 2 Aralık'ta yeniden kuruldu (`brew install --cask android-commandlinetools`, `~/Library/Android/sdk`); eksik parçaları Gradle indirir.

## Backend kodu (`apps/api`)

- pnpm workspace (kökte `pnpm-workspace.yaml`). Stack: NestJS 12 (**ESM**: relative import'lar `.js` uzantılı), TypeScript 6, Prisma 7 (`pg` driver adapter, `prisma.config.ts`, client `src/generated/prisma`'ya üretilir ve git'e girmez), Vitest, oxlint, dependency-cruiser.
- Şema: `apps/api/prisma/schema/<modül>.prisma`. FK yalnızca modül içinde; modüller arası referans düz UUID kolonu (AD-14).
- Komutlar (`apps/api` içinde): `pnpm check` (typecheck + lint + depcheck + unit), `pnpm test:e2e` (`DATABASE_URL`'deki gerçek PostgreSQL ister), `pnpm prisma:migrate`, `pnpm build`.
- Swagger plugin'i yalnızca `*.dto.ts`, `*.query.ts` ve `*.response.ts` dosyalarını okur; başka uzantıyla yazılan DTO OpenAPI'de boş çıkar.
- dependency-cruiser'da pnpm yolları `../../node_modules/.pnpm/...` biçiminde çözülür; node_modules desenlerini `^` ile başlatma.
- Yerel servisler: kökte `compose.yaml` (postgres:17, redis:7). Docker kapalıysa Homebrew PostgreSQL 15 ile geçici instance açılabilir (`LC_ALL=en_US.UTF-8` gerekli, socket yolu 103 karakteri aşmamalı).
- Örnek modül: `modules/scheduling/rooms` (CRUD referansı; yeni basit özellikler bu düzeni izler).
- Modüller arası public API'ler: `InstitutionDirectory` (institution), `MemberDirectory` (identity; üye/rol doğrulama), `PolicyCatalog` (policy; `snapshotFor` sessions içindir), `AuditLog` (audit). `/courses/{id}/policy` scheduling'de; policy, scheduling'e bağımlı değil.
- MQTT publish broker'ı en çok 3 sn bekler; onay gelmezse mesaj mqtt.js kuyruğunda kalır, yeniden bağlanınca gider (broker yokken outbox ve cihaz HTTP istekleri takılmasın diye).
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
- E2E: kendi veritabanı `pruvision_e2e_web` (seed'li). Playwright, derlenmiş API'yi (:3100) ve paneli (:3101) kendisi başlatır; portlar doluysa `E2E_API_PORT`/`E2E_WEB_PORT` (11 Kasım'da 3100/3101'i başka bir projenin, certipilot'un sunucuları tutuyordu; 3200/3201 kullanıldı). Başsız Chrome'da 3D sahne yüzünden testler yavaş (iki test ~15 dk); uzun testlere `test.setTimeout` ver. Her koşu yeni cihaz ve kişi bıraktığı için filo sayıları büyür.
- Arayüz (25 Ekim): visionOS tarzı spatial kabuk, kararlar `sdd/web-design.md` WD-16–WD-23. Kenar çubuğu yok: bölümler alttaki dock'ta (`nav aria-label="Sections"`, 640 px altında tam genişlik sekme çubuğu) ve ⌘K komut paletinde. Üstte ornament'ler: kimlik, arama, hesap menüsü (Sign out burada), köşedeki küçük cihaz.
- 3D Physical Master: tek R3F canvas'ı `features/devices/stage/stage.tsx` (`StageProvider`) tutar; `(panel)`, `(platform)` ve `sign-in` layout'larında olduğu için navigasyonda ve `router.refresh()`'te yeniden yüklenmez. Sayfalar canvas render etmez, cihazın yerini `<DeviceSlot variant="hero|page|corner">` ile işaretler; sahne en önemli görünür slota uçar. three.js yalnızca `features/devices/model` içinde ve `next/dynamic` ile yüklenir; WebGL 2 yoksa poster (`physical-master.png`) ve üstüne çizilen 2D ekran kalır.
- Cihaz ekranı `features/devices/display`: `draw.ts` firmware'in `round-ui-spec.md`'sine göre 240×240 çizer (3D doku ve W07'deki küçük ekranlar aynı kod); `device-screens.ts` cihaz durumuna, odanın bugünkü oturumlarına ve canlı sayıya göre ekranı seçer. Firmware ekranları değişirse buraya da yansıt.
- Model: `make web-model` → OpenSCAD (snapshot, manifold) `.scad`'dan ön/arka kapak STL'si → `public/models/physical-master.{glb,json}` (AO vertex renklerine gömülü) + headless Chrome ile poster `physical-master.png`; marka SVG'lerini `public/models/brand/`'e kopyalar. Kasa değişince çalıştır ve çıktıları commit'le; `.scad` yalnızca okunur. Ekran fontları: `python3 apps/web/scripts/freeze-display-fonts.py` (`pip install fonttools brotli`), firmware fontları değişince.
- Bilinen: Lightning CSS `backdrop-filter` ile `-webkit-backdrop-filter` birlikte yazılınca yalnızca prefix'liyi bırakıyor ve Chrome'da blur kayboluyor; yalnızca prefix'siz yaz. Platform hesabıyla girişte API logunda "This endpoint needs an institution-scoped token" görünür (signIn önce `/dashboard`'a yönlendiriyor, layout `/platform`'a çeviriyor; Server Action değiştirilmedi). Ön kapağın dudak kenarında yakından bakınca hafif AO çizgileri kalıyor.

## Mobil uygulama (`apps/mobile`)

- Brief ve adım sırası: `sdd/mobile-brief.md`. Stack: Expo SDK 58 (RN 0.88, yalnızca New Architecture), Expo Router (rotalar `src/app/`), TypeScript 6. BLE kütüphaneleri Expo Go'da çalışmaz, development build gerekir. `ios/` ve `android/` klasörleri `npx expo prebuild` ile üretilir ve git'e girmez; native ayarları `app.json` ve config plugin'lerle yap.
- Komutlar (`apps/mobile` içinde): `pnpm typecheck`, `pnpm lint` (eslint-config-expo), `pnpm test` (jest-expo), `pnpm start` (Metro, dev client), `pnpm ios --device`, `pnpm android`. Paket eklerken `npx expo install` kullan, SDK'ya uygun sürümü o seçer. CocoaPods için `LANG=en_US.UTF-8` gerekir.
- TS 6'da `types` varsayılanı boş listedir; Jest global'leri için tsconfig'de `"types": ["jest"]` tanımlı.
- Tarama `react-native-ble-manager` 12.6 ile yapılır. Android'de `serviceUUIDs` filtresi `ScanFilter.setServiceUuid` kullanır; bu filtre yalnızca UUID listesine bakar, service data UUID'sine bakmaz.
- Yayın (Mobile Master) için yerel Expo modülü: `modules/ble-advertiser` (`prepare/start/stop`, `onStateChange`). iOS tarafı Swift `CBPeripheralManager` ile yazıldı ve yalnızca UUID + local name yayınlayabilir; service data verilirse `ERR_SERVICE_DATA_UNSUPPORTED` döner. Android tarafı Kotlin `BluetoothLeAdvertiser` ile yazıldı (legacy, bağlanılamaz). Android ön plan servisi henüz yok, I03'te eklenecek.
- Token kodlaması `src/lib/ble/encoding.ts` içinde; §3.2 test vektörleriyle ve firmware'in paket düzeniyle test ediliyor. Uygulama token türetmez. UUID taşıyıcısı ancak reklam kendini PRUVISION olarak tanıtıyorsa (sabit UUID ya da `PV` adı) kabul edilir; böylece başka cihazların UUID'leri sunucuya gitmez.
- BLE spike (Step 1) geçicidir: `src/features/ble-spike` + `src/app/dev/ble-spike.tsx`; Ayarlar → Development → BLE spike ile açılır. Karar §3.2'ye yazılınca silinecek. Telefonlar logu Metro'nun çalıştığı Mac'e (port 8099) yollar; `node apps/mobile/scripts/spike-collector.mjs` bunları `apps/mobile/.spike/*.jsonl` dosyasına yazar. Spike taramayı `scanner.claim('spike')` ile alır; o sürede kanıt toplama durur (`lib/ble/manager.ts`).
- Yayın/tarama düzeni spike sonucundan önce seçildi ve yalnızca `src/lib/ble/layout.ts` içinde: Mobile Master sabit UUID + token UUID'si yayınlar (Android token'ı scan response'a koyar). Android taraması sabit UUID **veya** `PV` adıyla filtrelenir; iOS ön planda filtresiz, arka planda sabit UUID ile tarar. Spike farklı karar verdirirse yalnızca bu dosya değişir.
- Ekranlar: M01–M03 kökte (`sign-in`, `onboarding`, `accounts`); öğrenci sekmeleri `src/app/(student)` (S01–S07, S04 = `evidence/[sessionId]`); eğitmen sekmeleri `src/app/(instructor)` (I01–I08, I03 = `broadcast/[id]`, I04 = `sessions/summary/[id]`). Rotalar `Stack.Protected` ile oturum durumuna göre açılır (`src/app/_layout.tsx`).
- Oturum: `lib/auth/session.ts`. Refresh token ve installation ID SecureStore'da (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`; kilitli telefonda da kanıt gönderilebilsin diye), access token yalnızca bellekte. Yenileme tek seferliktir (paralel yenileme token reuse sayılıp aileyi iptal ederdi). `DEVICE_BINDING_CONFLICT` gelince kullanıcıya sorulur, `rebindDevice: true` ile yeniden giriş yapılır.
- API çağrıları: `lib/api/client.ts` (`api` + `call()`), sorgular `lib/api/queries.ts` (TanStack Query). Expo SDK 58 global `fetch`'i kendi native `expo/fetch`'iyle değiştiriyor; o da `Request` gövdesini RN polyfill'inin gizli alanından okuyor. Bu yüzden `lib/api/transport.ts` openapi-fetch'in `Request`'ini `(url, init)` + metin gövdeye çevirir. Testte sahte fetch'i `renderRouter`'dan **sonra** kur (rotalar yüklenince Expo kendi fetch'ini yeniden kuruyor).
- Kanıt hattı (`lib/evidence`): `collector.ts` yalnızca programdaki bir ders sürerken tarar, oturum ve token başına bir kayıt kuyruğa alır (SQLite, `store.ts`, satırlar kullanıcı ID'li), 100'lük paketlerle `POST /me/evidence` gönderir ve yalnızca ağ hatası/5xx'te yeniden dener. Son program ve kullanıcı ID'si yerelde tutulur; uygulama sınıfta internetsiz açılınca da tarama başlar (SCN-03). QR (S04) sunucunun alış saatiyle doğrulandığı için hemen gönderilir.
- iPhone'a yükleme (24 Aralık): Apple ekibi artık ücretli (kimliği `CLAUDE.local.md`'de), iPhone 17 hesaba kayıtlı. Release derlemesi `EXPO_PUBLIC_API_URL=https://api.pruvision.kilicov.dev` ile buluta bağlanır; `xcodebuild … -destination id=<UDID> -allowProvisioningUpdates DEVELOPMENT_TEAM=<ekip>`, sonra `xcrun devicectl device install app`. Disk darsa `GCC_GENERATE_DEBUGGING_SYMBOLS=NO CLANG_ENABLE_MODULE_DEBUGGING=NO` (~1,5 GB yeter; sembollerle 3 GB'ı aşıyor).
- Push bildirimi yok (bilinçli): karar verildiğinde Apple ekibi ücretsizdi; Android için de Firebase `google-services.json` yok. S07 uygulama içi liste + okunmamış sayısı (60 sn'de bir) ile çalışıyor. Push için ücretli Apple ekibi + Firebase projesi gerekir.
- Öğrenciler kurumun devam eşiğini okuyamıyor (`/policies/default` yalnızca A, I); S05'te eşik satırı bu yüzden yok.
- Testler: saf mantık (`encoding`, `qr`, `matching`, `session`) + `src/__tests__/app.test.tsx` (gerçek rotalar, sahte API: öğrenci giriş → izin → canlı ders → S03; eğitmen kurum seçimi → I01 → I02). `expo-router/testing-library` sahte zamanlayıcı açar; `fireEvent` RNTL 14'te async'tir.
- Telefonda deneme için ders: `node apps/mobile/scripts/demo-session.mjs --mode MOBILE|PHYSICAL --in 3 --minutes 16` (Ayşe ile slot ekler, bugünkü oturumu hemen üretir; çıktıdaki `--delete` komutuyla silinir; slot haftalıktır, denemeden sonra sil). Uygulama API'yi Metro'nun IP'sinde, 3000 portunda arar (`EXPO_PUBLIC_API_URL` ile değişir).
- **Cepte yoklama (Android, temel vaat; 25 Ekim'de telefonda doğrulandı):** `modules/attendance-background` (yalnızca Android). Her ders için `startsAt − 2 dk`'ya exact alarm kurulur (program 8 gün ileriye yüklenir, ayrıca her gün 05:30'da yenileme alarmı). Alarm `AttendanceService`'i başlatır: `HeadlessJsTaskService` + `connectedDevice` ön plan servisi. Servis JS toplayıcıyı headless çalıştırır (`src/background/attendance-task.ts`, kaydı `index.ts` giriş dosyasında) ve ders bitince durur. Uygulamadan ders sırasında ya da dersten 10 dk önce çıkılırsa servis hemen başlar. Yeniden başlatma, güncelleme ve saat değişiminde `BootReceiver` alarmları yeniden kurar. Toplayıcının iki sahibi var: `acquire/release('ui' | 'background')`.
  - Ekran kapalıyken RN zamanlayıcıları durur (Choreographer kareleri gelmez). Bu yüzden servis 5 saniyede bir `onTick` olayı gönderir ve arka plan işi bununla ilerler (`onBeat`/`nextBeat`). Arka plan kodunda `setTimeout`'a güvenme.
  - Samsung, ekran kapalı taramayı ~90 sn'de "downgraded" moda düşürüyor; arka planda tarama 60 sn'de bir yeniden başlatılır.
  - Samsung, bellek baskısında ön plan servisini de öldürüp yeniden başlatmayı 29 dk erteleyebiliyor. Servis çalışırken 3 dk'lık bir bekçi alarmı onu geri getirir.
  - Öğrenci bir kez şunları açmalı: bildirimler, "Alarmlar ve hatırlatıcılar", sınırsız pil. Eksikse Bugün ekranında kart çıkar, Ayarlar'da her zaman görünür. Pil kısıtlaması kaldırılınca arka plandan servis başlatmak her zaman serbesttir.
  - Doğrulanan ölçümler: ekran 3 dk kapalıyken pencere açıldıktan 6 sn sonra `ACCEPTED`; uygulama hiç açılmadan (soğuk süreç, kullanıcı Instagram'dayken) 20 sn sonra.
  - **iOS (25 Ekim, yazıldı, iPhone'da henüz denenmedi):**
    - Belirli saatte uyandırma yok. Öğrenci girişliyken sabit UUID filtreli tarama hep açık; iOS bunu uygulama adına sürdürür ve eşleşmede uygulamayı arka planda uyandırır. Uygulama iOS tarafından kapatıldıysa yeniden başlatır (state restoration, `restoreIdentifierKey: 'app.pruvision.evidence'`). Öğrenci uygulamayı kaydırıp kapattıysa uyandırmaz.
    - Ders dışındaki görmeler `onPeripheral`'da atılır ve cihazdan çıkmaz.
    - Toplayıcı ekransız açılış için `src/background/register.ts`'de tutulur.
    - Arka planda kanıt hemen gönderilir; `modules/background-time` (iOS) ~30 sn ek süre alır.
    - Yayın düzeni §3.2'de: iOS arka planda scan response almadığı için token'ın ilk 8 baytı ve sabit UUID ana pakette. ESP her pencerede yeni rastgele adresle yayın yapar; iOS bilinen bir cihazı arka planda bir kez bildiriyor.
- Android'de çalıştırma: derleme `cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a` (prebuild klasörü sıfırlarsa önce `echo "sdk.dir=$HOME/Library/Android/sdk" > android/local.properties`); APK `android/app/build/outputs/apk/debug/app-debug.apk`; `adb install -r -g`, sonra `adb reverse tcp:8081 tcp:8081` (aynısı `3000` ve `8099` için). Açmak: `adb shell am start -a android.intent.action.VIEW -d "exp+pruvision://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" app.pruvision.mobile`. Metro'yu `CI=1` ile başlatma: dosya izleme kapanır ve değişiklikler telefona gitmez.
- Logo seti (25 Ekim) `make brand` ile üretilir, elle düzenlenmez (`brand/README.md`). Uygulama ikonu render'daki metal kare (iOS açık/koyu/tinted, Android adaptive + monochrome), açılış ekranı düz işaret (`expo-splash-screen`), giriş ekranı ve Hesap ekranı `BrandMark`/`Wordmark` (`components/ui/brand.tsx`), Android bildirimi `ic_stat_pruvision`. İkon ya da açılış ekranı değişince `npx expo prebuild` + yeniden derleme gerekir.
- Üst bar ve sekme çubuğu (25 Ekim, kullanıcı isteği): sekme kök ekranlarında barın ortasında lockup (`useTabStackOptions`, `components/navigation/stack.tsx`), ekran başlığı içerikte büyük yazılır (`<Screen title>`). Detay ekranları (`detailOptions`) normal başlığa döner. Sekme çubuğu `IslandTabBar` (`components/navigation/tabs.tsx`): yüzen kapsül ve kayan vurgu. Seçili sekmede ikonun dolu hali, diğerlerinde `-outline` hali görünür. Çubuk ekranların üstünde durur ve yüksekliğini `BottomTabBarHeightCallbackContext` ile bildirir. `Screen` içeriğin altına bu kadar boşluk bırakır; `Screen` kullanmayan yeni bir kaydırmalı ekran bu boşluğu kendisi vermeli.
- Öğrenci ekranları (25 Ekim, iki tur). Kullanıcının ilkesi: Apple sadeliği, native ama modern; öğrenciye fazla bilgi gösterme.
  - Gradyanlı kart, kenar şeritleri, ders renkleri, radar ve pencere şeridi kullanıcı tarafından "AI slop" diye reddedildi ve kaldırıldı.
  - Ana ekranlarda her ders için yalnızca yoklama durumu görünür; pencereler yalnızca oturum detayında (S03).
  - Ekranlar:
    - **Bugün:** yalnızca iki şey var. Biri `UpNext` kartı: ders kodu, ders adı, saat ve oda; ders sürüyorsa tek satırlık yoklama durumu. Diğeri günün dersleri: `ClassRow` satırında saat, ders kodu, oda ve sağda bir durum ikonu (`SessionStatus`; ikonun sözlü karşılığı erişilebilirlik etiketinde). İkinci turda kullanıcı "çok yazı var" dedi: ders adı, eğitmen ve bitiş saati satırlardan, yoklama listesi Bugün'den kaldırıldı. `BluetoothHint quiet` yalnızca bir sorun varsa görünür.
    - **Program:** Takvim tarzı hafta satırı (`DayStrip`: seçili gün dolu daire, ders olan günde gri nokta) ve günün listesi.
    - **Yoklama:** `AttendanceSummary` halkası ve ders listesi; ders detayı `attendance/course/[id]` sayılar, gün-saat-oda, eğitmen, sıradaki ders ve geçmişten oluşan gruplanmış listeler.
  - Oran backend'deki gibi hesaplanır: (verified + approved) / (verified + approved + in review + rejected).
  - "Kiminle" bilgisi için `SessionResponse`'a `instructorName` ve `enrolledCount` eklendi (kullanıcı onayladı, yeni endpoint değil).
- Animasyon: `react-native-reanimated` 4 + `react-native-worklets`.
  - `components/ui/motion.tsx`'de yalnızca iki şey var: `ProgressRing` (halka dolar) ve `PressableScale` (kart basılınca kritik sönümlü yayla hafifçe küçülür). Sıçrayan yay, döngüdeki animasyon ve titreşim kullanılmaz; sekme vurgusu da sıçramaz.
  - Shared value'lar `.get()/.set()` ile kullanılır (React Compiler lint'i).
  - Jest'te reanimated'in yerine `jest/reanimated.js` geçer (`package.json` `moduleNameMapper`). Paketin kendi mock'u native giriş noktasını yüklüyor ve çöküyor; reanimated'in Jest resolver'ı da pnpm klasör adlarındaki `react-native-worklets` yüzünden `expo-modules-core`'u web sürümüne çeviriyor. expo-router'ın test mock'u `react-native-reanimated/mock`'u yüklediği için o ayrı dosyaya (`jest/reanimated-mock.js`) eşlenir.
- Navigasyon teması kök düzende `ThemeProvider` ile veriliyor; verilmezse koyu modda etkin olmayan sekmeler görünmüyor.
- **Eğitmen use case'leri (2 Aralık, sunum öncesi geri bildirim):**
  - I02'de (`sessions/[id]`) oda ve mod ders sürerken de değişir (`RoomSheet`, onay sorusuyla). Yeni oda ya da mod kalan pencereleri devralır; pencere ve token'lar aynı kalır. Telefona geçen eğitmen operatör olur, cihaza dönünce broadcaster yayını bırakır (`use-mobile-master`).
  - "Classroom device" grubu (`ClassroomDevice.tsx`, I10): odadaki cihazın durumu, bul (identify), programı yeniden gönder (resync), yeniden başlat. Ders sürerken cihaz raporlamıyorsa ya da Safe Hold'daysa "Use my phone instead" görünür.
  - Öğrenci listesi `sessions/students/[id]` (I09): her öğrenci elle var/yok işaretlenir (`MarkSheet`, hazır gerekçeler). I02, broadcaster ve özet ekranından açılır.
  - I01'de önümüzdeki 7 günün dersleri görünür; oda değişikliği ve iptal önceden yapılabilir. Broadcaster'da "Students" ve QR aç/kapa düğmeleri var.
  - Cihaz komutları (I10) yalnızca dersten 30 dk önce ile ders bitişi arasında (`SESSION_NOT_NEAR`). Oturumu MOBILE'a yönetici çevirirse operatör boş kalır, dersin eğitmeni yayını alır.
  - API: `PATCH /sessions/{id}` artık ACTIVE/PAUSED'da da çalışır. `POST /records/{id}/marks` (`statusAfterMark`, audit `ATTENDANCE_MARKED`) eklendi. `GET /sessions/{id}/device` ve `POST /sessions/{id}/device/commands/{resync|identify|reboot}` eklendi. RAD'den sapmalar `api-design.md` §4'te.
- Yarış durumu: cihaz yayına kendi saatiyle `startsAt`'ta başlıyor, sunucunun oturum saati dersi birkaç saniye sonra ACTIVE yapıyor. Arada gelen kanıt `REJECTED SESSION_NOT_ACTIVE` alıyor. Toplayıcı bu durumda aynı token'ı 15 sn sonra yeniden kuyruğa alıyor (`requeueAfter`).

## Physical Master firmware (`firmware/`)

- Donanım (kullanıcının elindeki, kesin): Waveshare **ESP32-S3-Zero** (S3FH4R2: 4 MB flash, 2 MB PSRAM, native USB, RGB LED GPIO21) + **GC9A01 1,28" yuvarlak** 240×240 TFT. RAD'deki ESP32-C3 ve dikdörtgen ekrandan sapma; SDD'ye yazılacak, RAD değiştirilmez. D01 mockup'ı dikdörtgen kaldı.
- ESP-IDF **6.1** (EIM ile `~/.espressif`). Her terminalde `source ~/.espressif/tools/activate_idf_v6.1.sh`, sonra `firmware/` içinde `idf.py -p /dev/cu.usbmodem101 flash monitor`. Hedef ve 4 MB flash `sdkconfig.defaults`'ta; `set-target` gerekmez.
- Pinler `main/board.h`: SCLK 12, MOSI 11, CS 10, DC 9, RST 8, BL 7. Jumper kabloda SPI 20 MHz. Panel ayarı: BGR + invert + mirror X (doğrulandı).
- mbedTLS 4.1: `mbedtls_md_hmac` private; HMAC için PSA (`psa_mac_compute`) kullan. Token kodu (`main/tokens.c`) backend'deki `shared/identifiers` ile aynı olmalı; açılışta device-protocol §3.2 test vektörlerini kontrol eder.
- **Wi-Fi ve sunucu adresi panelden, USB ile ayarlanır (11 Kasım):** W07 → "Set up over USB" (`/devices/usb`, yalnızca Chrome/Edge, Web Serial). Panel ağları cihaza taratır, SSID/şifre ile `GET /devices/server-address`'ten gelen API ve broker adresini yollar; cihaz NVS'ye (`pv_net`, `settings.c`) yazıp yeniden başlar. `mqttHost` eşleştirmede gelen broker adresinin yerine geçer, yani IP değişince yeniden eşleştirme gerekmez. Cihaz eşleştirme kodu gösteriyorsa sayfa "Register this device" ile sihirbazı oda adımında doldurur. Protokol: device-protocol §1.1 (`usb_setup.c`, satır başına JSON, cevaplar `@pv ` önekli). macOS'ta portu açmak kartı yeniden başlatır.
- **Telefondan Wi-Fi kurulumu (24 Aralık):** Wi-Fi yokken cihaz ekranında QR (`pvs1.<seri>.<anahtar>`, ekran 02d) gösterir; uygulamada eğitmen → Hesap → "Set up Wi-Fi" (`src/app/device-setup.tsx`, `src/lib/setup`) QR'ı okutur, BLE GATT ile bağlanır, ağı seçtirir. Mesajlar QR'daki anahtarla AES-GCM şifreli; cihaz yeniden başlamadan ağa geçer (`net_apply`). Kayıtlı cihazın sunucusu bu yoldan değişmez (`SERVER_LOCKED`). USB ile ortak komutlar `setup_commands.c`, BLE taşıması `ble_setup.c`, protokol device-protocol §1.2. Yalnızca 2,4 GHz; eduroam (802.1X) desteklenmez; iPhone erişim noktasında "Uyumluluğu Artır" açık olmalı.
- `firmware/sdkconfig.local` (`CONFIG_PV_WIFI_SSID/PASSWORD`, `CONFIG_PV_API_URL`, git'e girmez) artık yalnızca USB'den ayar yapılana kadar geçerli varsayılan; fabrika ayarı NVS'yi silince yine bunlar geçerli olur. Defaults yalnızca yeni sembollere uygulanır; `sdkconfig.defaults` veya `sdkconfig.local` değişince `sdkconfig`'i silip yeniden derle. Bölüm tablosu `partitions.csv`: iki OTA alanı, her biri 1,9 MB.
- Arayüz: LVGL 9.5 (9.6 freetype/libpng çekiyor, kullanılmıyor) + `esp_lvgl_port` 2.9. Tasarım kaynağı `firmware/design/round-ui-spec.md` (mockup'lar `design/png`, galeri `design/index.html`; kullanıcı 24 Ekim'de hepsini onayladı). `main/ui.c` spesifikasyonun slot tablosunu uygular: sabit kutu, tek satır, `LONG_MODE_DOTS`; yeni metin eklerken §7.1 genişliklerine uy. LVGL çağrıları `lvgl_port_lock` altında. Fontlar `main/fonts/pv_*.c`: Inter 4.1 (OFL) + Phosphor 2.1.2 ikonları (MIT); SF Pro/SF Symbols lisans gereği kullanılamaz. Yeniden üretim: `design/tools/convert_fonts.sh` (önce `pyftfeatfreeze` ile tnum/zero). Kart LED'i (`led.c`) ekranla aynı durum rengini gösterir. PSRAM (2 MB quad) açık; LVGL malloc kullanıyor.
- Akış: `main.c` → kimlik yoksa `provisioning.c` (PSA ile P-256 anahtar + CSR, Crockford kodu, kayıt/sorgu; bekleyen kayıt NVS `pv_enrol`'da, yeniden başlatma sonrası aynı kodla devam) → `link.c` (esp-mqtt mTLS, büyük mesajları birleştirir) → `master.c` (Fig. 12 durum makinesi, saniyede bir). `schedule` mesajında `roomName` var.
- Yerel uçtan uca kurulum: Docker Desktop + `make up`. `.env`'de `MQTT_PUBLIC_HOST=localhost` ve `API_PUBLIC_URL=http://localhost:3000`, cihazlara Mac'in o anki LAN IP'si olarak verilir (`DeviceServerAddress`, her istekte okunur). `make up` (`mqtt-auto` → `broker-cert`) broker sertifikasında bu IP yoksa eski IP'leri koruyarak ekler ve Mosquitto'yu yeniden başlatır (IP'ler IP SAN olarak yazılır, mbedTLS DNS SAN'daki IP'yi kabul etmez).
- Mac'in IP'si değişirse (ağ değişimi): `make up`'ı yeniden başlat, sonra panelden "Set up over USB" ile cihaza yeni adresi gönder. Eski `ifconfig alias` geçici çözümüne gerek yok.
- Seri port: macOS'ta portu açmak kartı resetler. Logu tek bir uzun süreli okuyucuyla al (pyserial, `esp-idf venv`); `idf.py monitor` açıkken yükleme yapılamaz.
- MQTT işleyicisinde (`on_command` vb.) `esp_restart()` ya da uzun bekleme yapma: esp-mqtt QoS 1 PUBACK'ini işleyici döndükten sonra gönderiyor, oturum kalıcı (`disable_clean_session`). 2 Aralık'ta REBOOT komutu bu yüzden her bağlantıda yeniden geldi ve cihaz döngüye girdi; artık bayrak (`reboot_requested`) ile ana döngüde yeniden başlıyor.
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

## SIS entegrasyonu (EduMetrics, 25 Ekim)

- Sözleşme: `sdd/sis-integration.md` (iki tarafın tek kaynağı). `api-design.md`'de `sis` 12. modül (§3, §4, §6.10, §9–11). RAD kapsam dışı diyor; kapsam genişletmesi, RAD değiştirilmez.
- İki yönde de PRUVISION aktif: EduMetrics'ten katalog çeker (`GET /terms`, `/terms/{y}/{s}/sections`), oturum başına tam yoklama görüntüsü iter (`PUT /attendance/sessions/{id}`, `revision` ile idempotent). EduMetrics'te cron/kuyruk yok, gerekmez.
- Kullanıcı kararları: öğrenci e-postası bağlantıdaki şablondan (`{studentNo}@ogr…`; EduMetrics'te öğrenci e-postası yok). Şube = ders (`COMP4902-01`), yönetici şubeleri tek derste birleştirebilir; sonuç öğrencinin kendi şubesine yazılır.
- Durum eşlemesi: VERIFIED/MANUALLY_APPROVED → PRESENT, REJECTED → ABSENT, REVIEW_REQUIRED → UNDER_REVIEW. PENDING gönderilmez.
- EduMetrics tarafı (`../edumetrics`, ayrı git deposu) hazır: `api/controllers/IntegrationController.php`, `lib/IntegrationAuth.php` (`X-Api-Key`, `emk_` anahtarlar, `php api/bin/integration-key.php create pruvision`), `lib/AttendancePayload.php`, migration `010` (ilk istekte `Migrations::ensure` uygular), PHPUnit. Kurulum notu `docs/PRUVISION_INTEGRATION.md`. Yoklama sekmesi 26 Aralık'ta eklendi (`AttendanceController.php`, `lib/AttendanceReport.php`, `admin-app/src/components/AttendanceTab.jsx`); tarayıcıda ve gerçek veritabanında henüz denenmedi, `admin-app`'te `node_modules` yok.
- PRUVISION tarafı 26 Aralık'ta yazıldı: `apps/api/src/modules/sis` (bağlantı, senkron, şube birleştirme/atama, yoklama gönderimi), migration `20261226170000_sis_integration`, panel sayfası `/imports/sis` (Data import'tan ve ⌘K'dan açılır). Zamanlayıcılar `SIS_SYNC_MS` / `SIS_PUSH_MS` (0 = kapalı; testlerde kapalı).
- Kullanıcıya sorulmadan seçilen varsayılanlar (26 Aralık, onay bekliyor): senkronla eklenen kişilere davet e-postası **gitmez** (`inviteNewMembers` kapalı; adres şablondan üretildiği için), yönetici kişi sayfasından "Send invitation" ile yollar (`POST /users/{id}/invitation`). Aynı kodlu var olan ders kopyalanmaz, devralınır. Elle kaydedilen öğrenci senkronla silinmez ve EduMetrics'e gönderilmez. Oturum yalnızca bitip değerlendirilince gönderilir. Toplu silme koruması: en az 10 öğrenci ve %20'den fazlası.
- Bağlantı kaydedilince kapalı gelir ("Synchronise every day and send attendance" işaretlenene kadar otomatik senkron ve gönderim yok). Üretimde adres yalnızca herkese açık `https://` olabilir; anahtar `SecretBox` ile saklanır, API'den geri dönmez.
- Testler: `apps/api/test/sis.e2e-spec.ts` (10 test; EduMetrics yerine `test/support/sis-stub.ts`), `apps/web/e2e/sis.spec.ts`. `SIS_STUB_DUMP=<dosya>` ile stub'ın aldığı gövdeler dosyaya yazılır; 26 Aralık'ta bunlar EduMetrics'in gerçek `AttendancePayload::parse`'ından geçirildi (5/5 kabul).
- **Gerçek EduMetrics + MySQL ile uçtan uca henüz denenmedi:** bu Mac'te Homebrew MySQL 9.3 açılmıyor (abseil kütüphanesi güncellenmiş, `brew upgrade mysql` gerekir; kullanıcının veri klasörünü yükselteceği için yapılmadı), Docker kapalıydı.
- Canlıya (VM) dağıtılmadı. VM ABD'de olduğu için gerçek öğrenci verisiyle bağlanmamalı; yalnızca demo verisi.
- EduMetrics'i yerel MySQL 9'da denerken: eski `schema.sql` `restrict_fk_on_non_standard_key=OFF` olmadan yüklenmiyor (`fk_co_po_mapping_courseoutcomes`); `mysql` istemcisini `--default-character-set=utf8mb4` ile kullan, yoksa Türkçe karakterler çift kodlanıyor. Kullanıcının `edumetrics` veritabanına dokunmadan denemek için ayrı DB + ayrı `APP_STORAGE_DIR` kullan (migration marker'ları storage'da).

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
13. 🔄 Mobil uygulama (`apps/mobile`, 25 Ekim 2026): bütün ekranlar yazıldı (M01–M03, S01–S07, I01–I08) ve BLE spike ekranı Ayarlar'da duruyor. iOS (imzasız, cihaz hedefi) ve Android (arm64) derleniyor; typecheck, lint ve 28 test geçiyor (2'si gerçek rotalarla uçtan uca). Gerçek telefonda henüz denenmedi; kullanıcı 25 Ekim sabahı deneyecek. Açık: spike ölçümleri ve §3.2 kararı (15 senaryo, `src/features/ble-spike/cases.ts`), Android Mobile Master ön plan servisi, push (ücretli Apple ekibi + Firebase gerekir), S05'te eşik. Disk dolmuştu (24 Ekim): kullanıcı onayıyla uv/npm önbellekleri, eski NDK'lar (26.1, 27.0) ve Medium_Phone AVD'si silindi; boş alan ~7 GB, emülatör ya da ayrı simülatör derlemesi için yetmiyor.
14. 🔄 SIS entegrasyonu (EduMetrics, 26 Aralık 2026): iki taraf da yazıldı ve testleri geçiyor (API 97 unit + 83 e2e, EduMetrics 129 PHPUnit, panel tarayıcı testi). Kalan: gerçek EduMetrics + MySQL ile deneme, commit, canlıya dağıtım (`make deploy` migration'ı da uygular).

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
