# PRUVISION UML Paketi

**Teslim dosyası hazır: `RAD_22COMP1035.vpp`.** Visual Paradigm ile açılan bu projede 10 diyagram bulunur: 3 use case, 2 class, 3 sequence ve 2 state machine. Bütün model elemanları ve ilişkileri de diyagramlarıyla birlikte projede yer alır.

## Klasör içeriği

| Dosya | Ne işe yarar |
|---|---|
| `RAD_22COMP1035.vpp` | **Teslim edilecek Visual Paradigm projesi.** |
| `preview/*.svg`, `preview/*.png` | PlantUML ile üretilmiş diyagram görselleri. RAD Word dosyasına SVG'leri koy. |
| `RAD_22COMP1035_UML_Preview.pdf` | 10 diyagramın tek PDF'te önizlemesi. |
| `puml/*.puml` | Diyagramların PlantUML kaynakları (VPasCode'da da açılır). |
| `tools/model.py` | **Tek kaynak.** Bütün aktörler, use case'ler, sınıflar, mesajlar ve durumlar burada tanımlı. |
| `tools/vpp_spec.py` | VP diyagram yerleşimlerini (koordinatları) hesaplar. |
| `vp-plugin/` | `.vpp`'yi GUI açmadan üreten Visual Paradigm plugin'i ve build script'i. |
| `tools/generate.py`, `tools/render.py` | PlantUML + XMI üretir; PNG/SVG/PDF önizlemeyi render eder. |

## .vpp'yi aç ve kontrol et

1. `RAD_22COMP1035.vpp` dosyasını Visual Paradigm'de aç.
2. Diagram Navigator'da şu 10 diyagramın olduğunu kontrol et:
   - Use Case Diagram: Student and Instructor
   - Use Case Diagram: Institution Admin
   - Use Case Diagram: Platform Administration
   - Figure 6 - Analysis Class Diagram: Institutional and Academic Domain
   - Figure 7 - Analysis Class Diagram: Attendance and Master Domain
   - Figure 8 - Sequence Diagram: Automatic Attendance Verification
   - Figure 9 - Sequence Diagram: Offline Attendance Evidence Synchronization
   - Figure 10 - Sequence Diagram: Mobile Master Operation
   - Figure 11 - State Machine Diagram: Attendance Record Lifecycle
   - Figure 12 - State Machine Diagram: Physical Master Operational States
3. Model Explorer'da şu paketler olmalı: `Use Case Model`, `Analysis Object Model` (altında `Data Types`) ve `Dynamic Model`.
4. İstersen etiketleri ve çizgileri sürükleyerek yerleşimi ince ayarla, sonra kaydet.

**Notlar:**

- Proje Visual Paradigm'in deneme sürümüyle üretildi. VP'den dışa aktarılan görsellerde "evaluation copy" filigranı çıkar. Bu yüzden RAD'deki şekiller için `preview/` klasöründeki SVG'leri kullan.
- Course ve UserAccount, Model Explorer'da birer kez geçer. Fig. 7'de bu iki sınıfın yalnızca seçili üyeleri gösterilir.

## Modeli değiştirip .vpp'yi yeniden üretmek

1. `tools/model.py` dosyasını düzenle. Yerleşimi değiştirmek istersen `tools/vpp_spec.py` dosyasını düzenle.
2. Şunları çalıştır:

```bash
sh uml/vp-plugin/build_vpp.sh                        # -> uml/RAD_22COMP1035.vpp
python3 uml/tools/generate.py                        # -> puml/*.puml ve RAD_22COMP1035_UML.xmi
python3 uml/tools/render.py /path/to/plantuml.jar    # -> preview/ ve önizleme PDF'i
```

**`build_vpp.sh` nasıl çalışır:**

1. Plugin'i derler ve geçici olarak `~/Library/Application Support/VisualParadigm/plugins/` altına kurar.
2. Boş bir proje oluşturur.
3. VP'nin `Plugin` komut satırı aracıyla bütün model elemanlarını ve diyagramları çizdirip kaydeder.
4. İş bitince plugin'i siler.

Gereksinim: Visual Paradigm'in `/Applications` altında kurulu olması.
