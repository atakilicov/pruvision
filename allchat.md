- RAD as a pdf file, named with student numbers like RAD_10COMP9999_40SOFT9999.pdf (Check "RAD TEMPLATE FOR COMP_SOFT4902_4912"  on Requirements tab)
- Designs (use case diagram, class diagram, etc.) as Visual Paradigm Project named with student numbers like RAD_10COMP9999_40SOFT9999.vpp (If you have multiple vpp files, you may compress and upload compressed file following the naming conventions)
- User Interface—Navigational Paths and Screen Mock-ups as ".PDF" files. Make sure that your PDF files are navigable.














4m 37s düşündü






Bu teslim yönergesi önemli. PRUVISION RAD için üç ayrı teslim çıktısı hazırlamamız gerekiyor. Bundan sonra diyagramları ve arayüzleri bu gereksinimlere uygun üreteceğiz.
Teslim edilecek dosyalar
Dosya	Format	İçerik
RAD_<StudentID>.pdf	PDF	Üniversitenin şablonundaki bütün RAD bölümleri
RAD_<StudentID>.vpp	Visual Paradigm Project	Use Case, Class, Sequence ve State Machine diyagramları
PRUVISION_UI_Navigation.pdf	Etkileşimli PDF	Mobil ve web ekranları, tıklanabilir navigasyon bağlantıları
Kritik ayrım: UML diyagramlarını yalnızca PNG veya PDF olarak çizmemiz yetmiyor. Üniversite, düzenlenebilir Visual Paradigm .vpp proje dosyasını da istiyor.
UI mockup PDF'sinde de yalnızca ekran görüntüleri olmayacak. Örneğin Login ekranındaki giriş bağlantısından Dashboard'a, Dashboard'daki ders kartından Attendance Details ekranına PDF içindeki bağlantılarla geçilebilecek.
İlk UML asset'leri hazır
RAD'nin 3.4.1 bölümü için üç taslak diyagram oluşturdum. Toplam 19 use case'in tamamı yer alıyor.
Use Case Diagrams — PDF
3 sayfa · Vektörel · Student/Instructor, Institution Admin, Platform Admin



UML kaynak dosyaları — ZIP
3 PlantUML kaynak dosyası, PDF önizleme ve açıklamalar



Bunlar taslak kaynaklar, henüz istenen .vpp teslim dosyası değil. Visual Paradigm'ın resmî proje biçimi .vpp; son diyagramları Visual Paradigm Desktop'ta düzenlenebilir modeller olarak oluşturup kaydetmemiz gerekiyor. 

Visual Paradigm



Güncellenmiş çalışma sıramız
1. Use Case Diagram — ilk taslaklar hazır.
2. Analysis Class Diagram — sıradaki UML çıktısı.
3. Sequence ve State Machine diyagramları.
4. Mobil/web arayüzleri ve tıklanabilir navigasyon PDF'si.
5. UML modellerinin tek bir Visual Paradigm projesinde birleştirilmesi.
6. RAD'nin üniversite Word şablonundan nihai PDF'ye dönüştürülmesi.
Bir bilgiye ihtiyacım var: Öğrenci numaran nedir? Dosyaları üniversitenin istediği RAD_<StudentID>.pdf ve RAD_<StudentID>.vpp biçiminde adlandırmak için kullanacağım.
















22comp1035 numaram. bir de bu puml leri nasil import etcem paradigma online da kullwninoym












2m 52s düşündü






Öğrenci numaran 22COMP1035. Bundan sonra RAD teslim dosyalarını şöyle adlandıracağız:
- RAD_22COMP1035.pdf
- RAD_22COMP1035.vpp
- PRUVISION_UI_22COMP1035.pdf
PlantUML dosyalarını Visual Paradigm Online'a aktarma
Araştırdım. Visual Paradigm Online'ın normal UML editörü .puml dosyalarını doğrudan içe aktaran bir editör değil. Ancak Visual Paradigm'ın kendi VPasCode aracı PlantUML kodunu destekliyor. 

Visual Paradigm



Yöntem 1 — PUML kodunu görüntülemek
1. Visual Paradigm VPasCode aracını aç.
2. Gönderdiğim ZIP dosyasındaki .puml dosyalarından birini metin editörüyle aç.
3. Dosyanın içeriğini @startuml ve @enduml satırlarıyla birlikte kopyala.
4. Kodu VPasCode editörüne yapıştır.
5. Diyagram otomatik olarak oluşturulacak. Kod üzerinde değişiklik yapabilir, SVG veya PNG olarak dışa aktarabilirsin.
Ama dikkat: VPasCode'da diyagramı görüntülemek veya SVG olarak dışa aktarmak, üniversitenin istediği düzenlenebilir .vpp dosyasını oluşturmakla aynı şey değil.
Yöntem 2 — Visual Paradigm Online'da düzenlenebilir diyagram olarak açmak
Senin için .puml dosyalarını ayrıca draw.io XML biçimine dönüştürdüm.
PRUVISION — VP Online Import Paketi
3 UML diyagramı · XML + draw.io + PUML kaynakları


Visual Paradigm Online'da:
1. Diagram editörünü aç.
2. Open From Device seçeneğini bul.
3. ZIP içindeki 01_Student_Instructor.xml dosyasını seç.
4. Diyagram açılırsa File → Save As → VP Online ile kaydet.
5. Diğer iki XML için aynı işlemi tekrarla.
Bu, Visual Paradigm'ın draw.io diyagramlarını içe aktarmak için belgelediği yöntemdir. 

Visual Paradigm Know-how



XML dosyalarını oluşturdum ve yapısal olarak kontrol ettim; VP Online'da açılmalarını henüz doğrulayamadım.
Son aşama: .vpp oluşturmak
Üniversiten gerçek Visual Paradigm proje dosyası istediğinden son aşamada Visual Paradigm Desktop kullanmanı öneriyorum.
Visual Paradigm Desktop (macOS) kurduktan sonra:
1. Team → Select Repository ile Online hesabına bağlan.
2. Team → Import from Web Diagram üzerinden diyagramlarını seç.
3. İçe aktarılan UML elemanlarının doğru olduğundan emin ol.
4. Projeyi RAD_22COMP1035.vpp adıyla kaydet.
Visual Paradigm, Online'daki Use Case, Class, Sequence ve State Machine diyagramlarının Desktop'a aktarılmasını destekliyor; özellikler kullandığın lisansa bağlı olabilir. 

Visual Paradigm Know-how
+1



Benim önerim: Şimdilik Online'da çalışmaya devam et. Ancak .vpp oluşturma sürecini teslim gününe bırakma. Önce bu üç diyagramdan birini Desktop'a aktarıp .vpp dosyasını başarıyla kaydedebildiğini kontrol et.
Bunu hallettikten sonra Analysis Class Diagram ile devam ederiz.


















devam












4m 47s düşündü






Üç Use Case diyagramını bu şekilde tutabiliriz. Yalnız nihai RAD'ye eklerken alttaki kırmızı açıklamaları kaldırmanı, başlıkları Figure caption olarak vermeni ve yazıları biraz büyütmeni öneriyorum. İçerik açısından öğrenci, eğitmen, kurum yöneticisi ve platform yöneticisi ayrımı doğru.
3.4.2. Analysis Class Diagram
Şimdi sistemin temel nesnelerini modelledim. Burada Prisma tablolarını değil, UML analiz sınıflarını gösteriyoruz. Üniversitenin şablonu da sınıflarda niteliklerin, operasyonların ve ilişkilerin bulunmasını bekliyor.
İki diyagram hazırladım:









Figure 6 — Institutional and Academic Domain
Institution, UserAccount, InstitutionalMembership, Course, Room, Enrollment ve DataImportJob.
Kurumların, öğrencilerin, derslerin ve veri aktarımının ilişkilerini gösteriyor.












Figure 7 — Attendance and Master Domain
AttendanceSession, AttendancePolicy, VerificationWindow, AttendanceRecord, AttendanceEvidence, AttendanceReview ve Physical/Mobile Master.
Periyodik kanıtların nasıl yoklama sonucuna dönüştüğünü gösteriyor.



Hazırladığım dosyalar:
- Analysis Class Diagrams — PDF, 2 sayfa
- Düzenlenebilir kaynaklar — PlantUML, draw.io ve SVG ZIP
Bu kaynaklar gerçek .vpp dosyası değildir. Çevrim içi editöre aktarıp kontrol edebiliriz; nihai .vpp projesini Visual Paradigm'da kaydetmeliyiz.
RAD'ye eklenecek metin
3.4.2. Object Model
The analysis object model of PRUVISION represents the principal domain concepts, their attributes, operations, and relationships. The model is divided into two diagrams to improve readability and distinguish institutional administration from attendance verification.
Institutional and Academic Domain
Figure 6 presents the institutional and academic structure of the system. An Institution maintains courses, classrooms, and institutional memberships. UserAccount represents an individual user, while InstitutionalMembership defines the user's role and membership status within a particular institution.
Courses are associated with students through Enrollment relationships and may be assigned to authorized instructors. The DataImportJob class represents institutional data import operations, including field mapping, record validation, and import execution.
This model supports institutional data isolation and role-based access control without requiring separate classes for every user role.
Figure 6. Analysis Class Diagram — Institutional and Academic Domain.
Attendance and Master Domain
Figure 7 illustrates attendance collection and evaluation.
An AttendanceSession represents a scheduled or active lecture. Each session uses an applicable AttendancePolicy and contains one or more VerificationWindow objects.
AttendanceEvidence represents an individual BLE observation submitted by a student's mobile application. An AttendanceRecord represents the evaluated attendance status of a student for a particular session.
When the available evidence is insufficient, the record may enter the Review Required state. The AttendanceReview class records instructor decisions and maintains the associated audit information.
AttendanceMaster is modeled as an abstract concept with two specialized implementations: PhysicalMaster and MobileMaster. Both provide attendance broadcasting capabilities while operating under the same centralized attendance evaluation model.
The diagrams represent analysis-level concepts rather than database tables or implementation-specific software classes. Implementation details, including database relationships, backend modules, and communication protocols, will be refined in the Software Design Document (SDD).
Figure 7. Analysis Class Diagram — Attendance and Master Domain.




Önemli modelleme kararları
- Student ve Instructor ayrı kullanıcı sınıfları değil. Kullanıcıların yetkileri üyelikleri ve rolleri üzerinden yönetiliyor.
- AttendanceEvidence ile AttendanceRecord farklı. Birincisi ham BLE gözlemi, ikincisi hesaplanan yoklama sonucu.
- AttendancePolicy oturumla ilişkilendiriliyor. Eğitmen kuralları değiştirdiğinde geçmiş oturumların sonuçları sessizce değişmeyecek.
- PhysicalMaster ve MobileMaster aynı üst kavramı kullanıyor. Böylece yoklama değerlendirmesini iki kez tasarlamıyoruz.
Bunlar RAD için analiz düzeyindeki modellerdir. Henüz gerçek uygulamanın sınıfları veya veritabanı şeması değildir.
Sıradaki aşama: 3.4.3 Dynamic Model. Burada ilk olarak Automatic Attendance, Offline Evidence Synchronization ve Mobile Master Operation için üç Sequence Diagram; ardından cihaz ve yoklama durumları için State Machine Diagram hazırlayacağız.




PRUVISION_22COMP1035_Analysis_Class_Diagrams.pdfPDF














devam












7m 19s düşündü






PRUVISION RAD — 3.4.3 Dynamic Model
Beş UML diyagramını hazırladım. Bu bölümde sistemin yalnızca hangi işlevlere sahip olduğunu değil, olaylar gerçekleştiğinde bileşenlerin nasıl haberleştiğini ve durumların nasıl değiştiğini gösteriyoruz.
Hazırlanan diyagramlar
Şekil	Diyagram	İlgili senaryo
Figure 8	Automatic Attendance — Sequence	SCN-01
Figure 9	Offline Evidence — Sequence	SCN-03
Figure 10	Mobile Master — Sequence	SCN-04
Figure 11	Attendance Record — State Machine	SCN-01, SCN-02
Figure 12	Physical Master — State Machine	SCN-07, SCN-08
Dynamic Model Diagrams — PDF
5 sayfa · Vektörel diyagramlar · PDF yer imleri



Dynamic Model — Düzenlenebilir Kaynaklar
5 PlantUML · 5 draw.io XML · 5 SVG · README



Dosyaların PDF sayfalarını görsel olarak kontrol ettim. .drawio dosyaları düzenlenebilir şekiller ve bağlantılar içeriyor; yalnızca gömülü resim değiller. Ancak bunlar henüz üniversitenin istediği .vpp proje dosyası değil. Visual Paradigm'a aktarıp sonuçları doğrulamamız gerekecek.
Önemli modeller









Figure 8 — Automatic Attendance
Physical Master, öğrenci uygulaması, NestJS API ve veri deposu arasındaki akışı gösterir. Periyodik BLE kanıtları yoklama politikasına göre değerlendirilir.












Figure 11 — Attendance Record Lifecycle
PENDING, VERIFIED, REVIEW_REQUIRED, MANUALLY_APPROVED ve REJECTED durumlarını modelledim. Eksik BLE kanıtı otomatik devamsızlığa dönüşmüyor.



RAD'ye eklenecek İngilizce metin
3.4.3. Dynamic Model
The dynamic model of PRUVISION describes the interactions between system components and the transitions between operational states. Sequence diagrams illustrate the execution of selected attendance-related scenarios, while state machine diagrams describe the behavior of attendance records and Physical Master devices.
Automatic Attendance Sequence Diagram
Figure 8 illustrates the automatic attendance verification process. The Physical Master broadcasts the attendance identifier associated with the active verification window. When the student's mobile application detects the identifier, it submits the observation to the backend.
The backend validates the observation against the active session, enrollment information, and applicable attendance policy. Accepted observations are stored and evaluated to determine the attendance result.
When sufficient valid evidence is available, the attendance record becomes Verified. Otherwise, the system uses the Review Required status rather than automatically marking the student absent.
Figure 8. Sequence Diagram — Automatic Attendance Verification.
Offline Attendance Evidence Sequence Diagram
Figure 9 illustrates attendance collection during a temporary internet outage.
A Physical Master with a valid synchronized schedule and reliable time information continues broadcasting attendance identifiers. Student applications store detected observations locally when they cannot reach the backend.
After connectivity is restored, the applications resubmit their pending observations. The backend performs validation and duplicate detection before accepting the evidence. Observations whose timing or validity cannot be sufficiently established are excluded from automatic verification or marked for review.
Figure 9. Sequence Diagram — Offline Attendance Evidence Synchronization.
Mobile Master Operation Sequence Diagram
Figure 10 describes the interaction between the instructor, mobile application, native Bluetooth functionality, student applications, and backend.
The Mobile Master session is prepared according to the scheduled course information. The instructor starts the session through the mobile application, which activates the supported Bluetooth broadcasting mechanism.
The instructor may pause, resume, or terminate the session. The application updates broadcasting behavior and synchronizes the session state with the backend.
The implementation respects platform-specific restrictions, including the potential requirement for foreground operation on iOS.
Figure 10. Sequence Diagram — Mobile Master Operation.
Attendance Record State Machine
Figure 11 defines the principal states of an attendance record.
A newly created record begins in the Pending state. When sufficient valid evidence is collected, the record transitions to Verified.
If the evidence threshold is not satisfied, the record transitions to Review Required. Additional valid evidence may resolve the record, or an authorized instructor may manually approve or reject it.
Manual decisions are recorded in the audit history.
Figure 11. State Machine Diagram — Attendance Record Lifecycle.
Physical Master State Machine
Figure 12 describes the operational lifecycle of a Physical Master device.
The device progresses through provisioning, connectivity establishment, configuration synchronization, and ready states. During an appropriate scheduled verification window, it enters the Broadcasting state.
If network connectivity is lost while a valid schedule and reliable time information remain available, the device may continue operating in Offline Operation mode.
When reliable time or configuration information becomes unavailable, the device enters Safe Hold and stops producing valid time-dependent attendance evidence. Normal operation resumes after the necessary conditions are restored.
Figure 12. State Machine Diagram — Physical Master Operational States.




RAD'de sıradaki bölüm
3.4.4 User Interface — Navigational Paths and Screen Mock-ups
Burada iki ayrı çıktı hazırlayacağız: React Native mobil uygulamasının ekranları ve Next.js web yönetim panelinin ekranları. Ayrıca Mobile Master arayüzünü ve Physical Master'ın yuvarlak ekranını da göstereceğiz.
Üniversite tıklanabilir PDF istediği için ekranları yalnızca statik görseller olarak üretmeyeceğiz. Navigasyon akışına sahip bir prototip oluşturup PDF bağlantılarıyla ekranlar arasında geçiş sağlamak üzere hazırlayacağız.
Sonrasında 4. Risks and Alternatives ile 4.2 Project Plan bölümlerini tamamlayarak RAD'nin kalan akademik içeriğine geçeceğiz.
















4 ve 4.2 yi yap once mocklar beklesim












2m 22s düşündü

Mockup’ları bekletiyorum. Önce 4.1 Risks and Alternatives ile 4.2 Project Plan bölümlerini hazırlayacağım. Gönderdiğin Gantt’taki tarihleri ve 286 saatlik iş yükünü esas alıp, şablonun istediği risk tablosunu ve ayrıntılı work package tablolarını yazacağım.








Düzenlemeleri planlayıp iş paketlerini yapılandırarak riskleri çerçeveledik


Hazır metin oluşturuldu


Bölüm 4 ve proje planı taslağı hazırlanıp görsel analiz edildi


















tamammla ama asla halisünasyon görmemen gerek her bir alıntının linkini de bul türkiyeyi ayrı yurtışını ayrı araştır












2m 32s düşündü

Önce Türkiye’deki üniversite uygulamalarını, KVKK kaynaklarını ve yerli akademik çalışmaları; ardından yurt dışındaki ürünleri, BLE dokümantasyonunu ve uluslararası yayınları ayrı ayrı doğrulayacağım. Her kaynak için açılabilen özgün bağlantıyı bulacağım. Önceki taslakta doğrulanamayan veya fazla iddialı ifadeler varsa işaretleyip 5. Glossary ve 6. References bölümlerini buna göre tamamlayacağım.








Düzenleme planlandı ve kaynaklar eşleştirildi


57 web sitesi arandı






Türkiye tarafında önemli bir ek kaynak buldum: 2023’te yayımlanan ikinci bir yerli BLE yoklama çalışması da öğrencinin sınıfta bulunduğu süreyi izlemeyi ele alıyor. Bunu kaynakçaya ekleyeceğim. Ayrıca KVKK’nın yurt dışına veri aktarımını kategorik olarak yasaklamadığını doğruladım; “bütün veriler Türkiye’de kalacak” ifadesini yasal zorunluluk değil, PRUVISION’ın daha sıkı ürün gereksinimi olarak koruyacağım.








Karşılaştırma kapsamı netleştirildi


Ayarladı


Kaynakları biçimlendirdi










PRUVISION RAD — Kaynak doğrulama, Türkiye ve yurt dışı araştırması
RAD'nin 5. Glossary ve 6. References bölümlerini tamamlarken önceki bölümlerde kullanılan kaynakları da yeniden kontrol ediyorum. Amacımız yalnızca bağlantı eklemek değil; kaynakların gerçekten yazdığımız iddiaları desteklediğinden emin olmak.
Önemli bir sonuç: PRUVISION'ı Türkiye'deki ilk BLE yoklama sistemi veya dünyadaki ilk otomatik yoklama çözümü olarak tanıtamayız. Türkiye'de 2016 tarihli bir BLE yoklama makalesi, mevcut Bluetooth yoklama uygulamaları ve QR tabanlı üniversite sistemleri bulunuyor. 

dergipark.org.tr
+2



1. Türkiye araştırması — Doğrulanmış kaynaklar
Kaynak	Doğrulanan özellik	Özgün bağlantı
Bayılmış & Özdemir (2016)	BLE beacon ve telefon tabanlı öğrenci yoklaması üzerine akademik çalışma	DergiPark 

DergiPark
Anadolu Üniversitesi (2026)	Kartlı yoklamadan mobil QR tabanlı sisteme geçiş	Üniversite duyurusu 

Anadolu Üniversitesi
Düzce Üniversitesi (2026)	Öğrenci Bilgi Sistemi ile entegre QR yoklama	Üniversite duyurusu 

bilgiislem.duzce.edu.tr
İstanbul Bilgi Üniversitesi (2026)	BİLGİCampus, kampüs Wi-Fi ağı ve QR üzerinden yoklama	Resmî açıklama 

İstanbul Bilgi Üniversitesi
Hacettepe Üniversitesi	QR, Proliz Bluetooth ve manuel yoklama yöntemleri	Resmî kullanım kılavuzu (PDF) 

bby.hacettepe.edu.tr
Bursa Uludağ Üniversitesi (2026)	2026–2027 güz döneminde karekodlu akıllı yoklama	Üniversite duyurusu 

Bursa Uludağ ...
Bunlardan özellikle Hacettepe örneği önemli: Kılavuz, öğretim elemanının telefondan Bluetooth yoklaması başlatmasını ve öğrencinin uygulamada Bluetooth yöntemini seçmesini anlatıyor. Dolayısıyla PRUVISION'ın Mobile Master fikri benzersiz değil; farklılaşmayı periyodik kanıt değerlendirmesi, Physical Master ile ortak yönetim ve kesinti yönetimi üzerinden tanımlamalıyız. Bunlar mevcut ürünler karşısında kanıtlanmış üstünlükler değil, bizim tasarım hedeflerimizdir.
2. Yurt dışı araştırması — Akademik çalışmalar ve gerçek üniversite uygulamaları
Yurt dışında yalnızca ürünlerin pazarlama sitelerini değil, bağımsız akademik makaleleri ve üniversitelerin kendi kullanım yönergelerini de kontrol ettim.
Kaynak	Doğrulanan bilgi	Özgün bağlantı
Mondal & Mondal (2024)	Yoklama yöntemlerini öğretmen odaklı, öğrenci odaklı ve otomatik yöntemler olarak sınıflandıran sistematik derleme	PubMed Central 

PMC
Puckdeevongs ve diğerleri (2020)	Tayland'da BLE tabanlı sınıf yoklaması ve RSSI ile iç mekân konumlandırma çalışması	Information / MDPI 

MDPI
Azmi ve diğerleri (2018)	Malezya'da üniversite için BLE beacon tabanlı UniSas yoklama sistemi	IEEE Xplore 

IEEE Xplore
University of Illinois Chicago	Acadly ile Bluetooth mesh tabanlı otomatik yoklama; Canvas ve iClicker alternatifleriyle karşılaştırma	Resmî üniversite rehberi 

University of Illinois Chicago
Columbia Business School	Acadly üzerinden Bluetooth/UWB ile yakınlık doğrulama; öğrencinin uygulamayı açması gerekiyor	Resmî üniversite rehberi 

Columbia Business School
Moodle Attendance	Manuel kayıt, öğrenci öz-kaydı, QR/parola ve raporlama	Moodle dokümantasyonu 

MoodleDocs
Top Hat	Kod, konum ve Bluetooth yakınlık doğrulaması; Bluetooth yönteminde QR okutma ve uygulamayı açık tutma	Top Hat destek kılavuzu 

support.tophat.com
Araştırmada dikkat çeken iki nokta
Birincisi: Acadly hakkında tek bir evrensel kullanıcı etkileşimi kuralı yazamayız. University of Illinois Chicago, otomatik ve zero-tap algılamayı anlatırken Columbia Business School, öğrencilerin uygulamayı açmasını şart koşuyor. Bu farklılığı kurumsal uygulama senaryoları olarak belirtmeliyiz; bir kaynağı yok saymamalıyız. 

University of Illinois Chicago
+1



İkincisi: PRUVISION'ın dört ayrı zaman penceresiyle yoklama toplaması, araştırmalardaki süreklilik problemini ele alan bir tasarım yaklaşımıdır. Bunun daha güvenilir, daha hassas veya daha hızlı olduğunu henüz söyleyemeyiz. Böyle bir üstünlük iddiası için karşılaştırmalı test sonuçları gerekecek.