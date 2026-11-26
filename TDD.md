# Patchway Teknik Tasarım Dokümanı

| Alan | Karar veya öneri |
|---|---|
| Ürün adı | **Patchway** |
| Durum | Geliştirme için başlangıç tasarımı |
| İlk dağıtım hedefi | Windows masaüstü uygulaması |
| Önerilen temel | Eclipse Theia, TypeScript, Electron |
| İlk doğrulama projesi | TypeScript/React projesi |
| Açık ürün kararı | Açık kaynak lisansı ve dağıtım modeli |

## 1. Ürün hedefi

Patchway, geliştiricinin mevcut bir projeyi açıp düzenleyebileceği, terminalden çalıştırabileceği, Git değişikliklerini inceleyebileceği ve seçtiği yapay zekâ sağlayıcısıyla aynı çalışma alanında konuşabileceği bir IDE olacak.

İlk tamamlanmış kullanım senaryosu şu olacak. Kullanıcı kurulum paketini başka bir Windows bilgisayarda çalıştırır, kendi projesini açar ve bir dosyayı kaydeder. PowerShell'de başarısız bir test çalıştırır. İlgili çıktıyı ve kodu sağdaki AI paneline ekler. Önerilen düzenlemeyi ortadaki editörde inceler, seçtiği bölümleri uygular ve aynı testi tekrar çalıştırır. Patchway iki test sonucunu ve uygulanan değişiklikleri gösterir.

## 2. Çalışma alanı ve etkileşimler

| Bölge | Varsayılan içerik | Temel etkileşim |
|---|---|---|
| Sol | Dosya ağacı, proje araması ve kaynak kontrolü | Dosya açma, klasörden terminal açma, seçili dosyayı AI bağlamına ekleme |
| Orta | Sekmeli editör, bölünmüş editör ve değişiklik karşılaştırması | Kod düzenleme, tanıma gitme, önerilen düzenlemeyi inceleme |
| Alt | Terminal, sorunlar ve test sonuçları | Komut çalıştırma, çıktı seçme, hata satırına tıklama, yeniden çalıştırma |
| Sağ | AI görevleri, mesajlar, bağlam ve model seçimi | Sağlayıcı bağlama, dosya veya çıktı ekleme, öneri isteme ve görevi durdurma |

Paneller klavyeyle açılıp kapanabilmeli ve boyutları proje bazında hatırlanmalı. Komut paletinden başlıca işlemlere erişilebilmeli. Terminal veya AI paneli genişletilebilmeli. Uygulama yeniden açıldığında açık dosyalar ve son çalışma alanı geri yüklenmeli. Her terminal sürecinin yeniden bağlanabilmesi ayrı bir yetenektir ve kullanılan arka uca göre ele alınır.

## 3. Geliştirme sırası

| Aşama | Teslimat | Aşama tamamlandığında |
|---|---|---|
| **0. Teknik prototip** | Theia/Electron masaüstü kabuğu ve sağlayıcı denemesi | Windows'ta dört panel açılır, gerçek dosya kaydedilir ve gerçek PowerShell süreci çalışır. Ayrı bir denemede uygun sağlayıcı kimlik doğrulama ve tek bir gerçek AI yanıtı sınanır. |
| **1. Projeler ve editör** | Dosya ağacı, editör sekmeleri, arama ve çalışma alanı ayarları | Kullanıcı kendi projesini açar, dosya oluşturur, düzenler, değişiklikleri kaydeder ve yeniden başlatma sonrası oturumu açar. |
| **2. Terminal ve ilk kurulum paketi** | PowerShell, çoklu terminal, klasörden açma ve ilk Windows paketi | Geliştirme araçları kurulu olmayan temiz Windows ortamında Patchway kurulur. PowerShell komutları, etkileşimli istemler ve süreç durdurma doğrulanır. |
| **3. Git, test ve hata ayıklama** | Git görünümü, görevler, test sonuçları ve ilk hata ayıklama profili | React örnek projesinde bir değişiklik incelenir, test çalıştırılır ve bir breakpoint'te durulur. |
| **4. AI bağlantıları ve sohbet** | Sağ panel, sağlayıcı/model seçimi, canlı yanıt, görev geçmişi | Kullanıcı bir gerçek sağlayıcı bağlar, dosya ve terminal çıktısını ekler, yanıt alır ve daha sonra görevi yeniden açar. İkinci sağlayıcı mevcut panel akışı üzerinden eklenir. |
| **5. AI düzenleme ve doğrulama** | Plan, diff, seçerek uygulama, test tekrarı ve görev bazında geri alma | Ürün hedefindeki başarısız testten doğrulanmış düzeltmeye uzanan senaryo baştan sona tamamlanır. |
| **6. Genel kullanıma hazırlık** | Kurulum ve güncelleme, kurtarma, erişilebilirlik ve uyumluluk | Temiz kurulum, önceki sürümden güncelleme ve hata sonrası kurtarma sınanır. |

Aşama 0'daki AI denemesi, giriş ve model erişimi gereksinimlerini erken öğrenmek için masaüstü prototipiyle aynı aşamada yürür. Geliştirme sırası tam Windows masaüstü altyapısını ve AI entegrasyonunu aynı anda bitirmeye dayanmaz.

## 4. Dosyalar ve kod editörü

### Dosya ve proje yönetimi

- Klasör açma, son projeler listesi ve komut paletinden hızlı dosya açma.
- Dosya ve klasör oluşturma, yeniden adlandırma, taşıma ve çakışmayı gösterme. Silme için işletim sistemi geri dönüşüm kutusu kullanılabildiğinde tercih edilir.
- Dosya ağacında Git durum renkleri, arama, gizli dosya gösterimi ve yapılandırılabilir hariç tutma. Büyük klasörler gerektikçe yüklenir.
- Proje genelinde metin araması ve önizlemeli değiştirme. Varsayılan arama kapsamı proje kökü ve yapılandırılan hariç tutma kurallarıyla belirlenir.
- Haricî değişiklikler dosya izleyicisiyle algılanır. Açık dosyada kaydedilmemiş değişiklik varsa yeniden yükleme, karşılaştırma veya mevcut düzenlemeyi koruma seçeneği gösterilir.
- Birden çok köklü çalışma alanı sonraki sürüm hedefidir. Dosya kimliği ve ayarlar ilk günden çalışma alanı kökünü taşıyabilmelidir.

### Editör

- Sekmeler, sabitlenen dosyalar, ikiye bölme, çoklu imleç, geri alma, bul/değiştir, satıra git ve bölge katlama.
- Sözdizimi renklendirme, tanılama, kod tamamlama, tanıma gitme, referanslar, yeniden adlandırma ve biçimlendirme. İlk uçtan uca dil doğrulaması TypeScript/JavaScript üzerinde yapılır.
- Ayarlar proje, kullanıcı ve varsayılan seviyelerinde çözümlenir. İlk sürümde tema, yazı tipi, satır kaydırma, otomatik kaydetme ve kısayollar bulunur.
- Kaydedilmemiş içerik ve düzenleme konumu kurtarılabilir. CRLF/LF ve UTF-8 davranışı Windows'ta sınanır. Büyük dosya açıldığında pahalı dil özellikleri gerektiğinde kademeli azaltılır.
- Yapay zekâ destekli satır içi tamamlama ayrı bir sonraki sürüm özelliğidir. Editörün dil sunucusu tamamlaması AI hesabı olmadan kullanılabilir.

## 5. Terminal, Git ve hata ayıklama

### Terminal

- Theia terminali üzerinden gerçek bir kabuk çalıştırılır. İlk profil PowerShell'dir. Renkli çıktı, etkileşimli programlar, terminal boyutu değişikliği, kopyala/yapıştır ve Ctrl+C doğrulanır.
- Her oturumun çalışma klasörü, kabuk profili, adı, süreç durumu ve ekran çıktısı ayrıdır. Kullanıcı oturumu sonlandırabilir, paneli bölebilir ve bir klasörden yeni oturum açabilir.
- Komut blokları için kabuk entegrasyonu komutun başlangıcını, bitişini, çalışma dizinini ve çıkış kodunu bildirir. Bu bilgi varsa çıktı katlama, hatayı AI'a ekleme ve komutu yeniden çalıştırma kullanılabilir.
- Kullanıcı terminalden çıktının bir bölümünü seçerek AI paneline ekler. Gönderim öncesi seçili metin ve komut bilgisi görülebilir. Büyük çıktı parçası kısaltıldığında arayüz bunu belirtir.
- CMD, Git Bash ve WSL profilleri Windows'taki ikinci terminal paketine girer. SSH ve konteyner çalışma alanları için dosya sistemi, terminal ve dil araçlarının aynı uzak ortamda koordine edilmesi ayrı bir aşama gerektirir.

### Git, görevler ve debugger

- Git görünümü değişiklikler, hazırlanmış dosyalar, diff, commit ve dal seçimini kapsar. Çakışma çözümü temel akışlar doğrulandıktan sonra eklenir.
- Proje görevleri belirli bir çalışma dizini ve komutla tanımlanır. Örnek görevler geliştirme sunucusunu başlatma, test ve derlemedir.
- İlk hata ayıklama kapsamı bir Node.js/TypeScript profili ile breakpoint, adımlama, değişkenler ve çağrı yığınıdır. Daha sonra tarayıcı hata ayıklama ve ek dil adaptörleri değerlendirilir.
- Test görünümü komut, zaman, çıkış durumu ve varsa test çalıştırıcısından gelen ayrıntılı sonuçları tutar. Önce/sonra karşılaştırması aynı görev tanımıyla yapılan çalıştırmalara dayanır.

## 6. AI bağlantıları ve model seçimi

AI panelinde **sağlayıcı bağlantısı**, **model** ve **çalışma modu** üç ayrı seçimdir. Bağlantı hesabı ve kullanım koşullarını, model seçimi kullanılacak modeli, mod ise Patchway'de izin verilen işlemleri belirler.

| Bağlantı | Giriş ve kullanım | Plan |
|---|---|---|
| **ChatGPT hesabı / Codex** | Uygun ürün dağıtım modelinde resmî tarayıcı girişi, kullanıcı onayı ve Codex App Server entegrasyonu. | Aşama 0'da uygunluk, gerçek giriş ve bir yanıt doğrulanır. Ücretli veya uzaktan barındırılan ürün için OpenAI ayrı bir ilgi formu sunuyor. [ChatGPT plan kullanımı](https://developers.openai.com/siwc/token-sharing-open-source) · [Codex App Server](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) |
| **Claude API** | Kullanıcının kendi Claude API anahtarı ile sağ panelden sohbet ve model seçimi. Abonelik yerine API kullanımı olarak etiketlenir. | Claude tarafındaki ilk sağ panel entegrasyonu. [Anthropic kimlik doğrulama koşulları](https://code.claude.com/docs/en/legal-and-compliance) · [Model listesi](https://platform.claude.com/docs/en/api/models/list) |
| **Claude Code terminalde** | Kullanıcının yüklediği resmî Claude Code komutu terminalde çalışır. Giriş Claude Code'un kendi akışından tamamlanır. | Terminal uyumluluğu kapsamında doğrulanır. Dağıtıma gömme yönünde karar verilirse Anthropic'in ürün koşulları ayrıca değerlendirilir. [Claude Code ürün koşulları](https://code.claude.com/docs/en/legal-and-compliance) |
| **Ek sağlayıcılar** | OpenAI API anahtarı, yerel model sağlayıcısı ve diğer resmî entegrasyonlar aynı panelde bağlantı olarak sunulabilir. | İlk iki bağlantı üzerinden ortak arayüz doğrulandıktan sonra. İlk AI sohbeti için kullanılabilir resmî API anahtarı bağlantısı, ChatGPT plan entegrasyonu sonuçlanana kadar geliştirilebilir. |

Sağlayıcı arayüzü bağlantı durumunu, model keşfini, canlı mesaj akışını, iptali ve desteklenen yetenekleri kapsar. Bağlı hesap değiştiğinde ilgili model listesi yenilenir. Katalogda yer alan ama o hesapla kullanılamayan bir model seçilirse panel nedeni gösterir. Başarısız bağlantı, süresi dolan oturum, kota ve bağlantı kesintisi ayrı durumlar olarak ele alınır.

API anahtarları ve Patchway'in yönettiği bağlantı belirteçleri işletim sistemi destekli güvenli depoda saklanır. Arayüze bağlantı durumu ve gösterilebilir hesap bilgisi döner. İsteği göndermeden önce bağlam etiketleri açılıp incelenebilir. Bulut bağlantısına gönderilen bağlam için sağlayıcı adı görünür. Varsayılan proje bağlamı hassas dosyalar ve kullanıcı hariç tutma kurallarına uyar. Patchway hesabı oluşturmak temel yerel IDE işlemlerinin ön koşulu değildir.

## 7. AI görevleri ve değişikliklerin uygulanması

| Mod | Davranış |
|---|---|
| **Sor** | Kullanıcının eklediği kod ve çıktılarla yanıt verir. Yanıttaki dosya bağlantıları editörde ilgili satıra götürebilir. |
| **Planla** | Değişmesi önerilen dosyaları, adımları ve doğrulama komutlarını listeler. Kullanıcı planı inceleyip düzenleyebilir. |
| **Uygula** | Düzenlemeleri incelemeye hazırlar. Kullanıcı bir dosyayı veya diff bölümünü kabul eder. Test ve derleme komutları için komut ve çalışma dizini gösterilir. |

- Her görev çalışma alanına bağlıdır ve mesajları, bağlam başvurularını, sağlayıcı oturum kimliğini, önerilen düzenlemeleri ve test sonuçlarını tutar.
- Panel dosya inceleme, öneri hazırlanması, onay bekleme ve test sonucu gibi olayları göstermelidir. Kullanıcı isteği durdurabilmeli ve yarım kalan göreve soru sorarak devam edebilmelidir.
- Bir düzenleme önerisi, okunduğu dosya sürümüne bağlıdır. Dosya bu sırada değişmişse panel güncel içeriği karşılaştırır veya önerinin yeniden hazırlanmasını ister. Çok dosyalı uygulamada kısmi hata oluşursa hangi değişikliklerin gerçekleştiği gösterilir ve geri alma için kayıt tutulur.
- Görevi geri alırken Patchway, uyguladığı değişiklikleri tersine çevirmeye çalışır. Çakışan manuel düzenleme varsa fark gösterilir ve kullanıcı çözümü seçer. Aynı dosyada görevden önce veya sonra yapılan düzenlemeler için ayrı test senaryoları vardır.
- Test doğrulaması bir çalıştırma kaydına bağlıdır. Sonuç durumları “geçti”, “başarısız”, “iptal edildi” ve “çalıştırılmadı” olabilir. Belirsiz veya eksik çıktı başarı olarak işaretlenmez.

## 8. Teknik mimari ve kalıcılık

| Bileşen | Sorumluluk |
|---|---|
| **Theia çalışma alanı** | Dosyalar, editör, sekmeler, komut paleti, terminal, Git, sorunlar ve dil araçları. |
| **Patchway uzantıları** | Varsayılan panel düzeni, AI paneli, terminalden bağlam yakalama, değişiklik ve test inceleme deneyimi. |
| **Masaüstü arka ucu** | Dosya sistemi, terminal süreçleri, görev çalıştırma, yerel sağlayıcı süreçleri ve erişim kısıtları. |
| **AI sağlayıcı entegrasyonları** | Kimlik doğrulama, yenileme, model keşfi, mesaj akışı ve sağlayıcıya özgü olayların ortak görev modeline aktarılması. |
| **Yerel durum** | Proje ayarları, açık dosyalar, terminal profilleri, AI görevleri ve uygulama geçmişi. Kimlik bilgileri güvenli depoda ayrı tutulur. |

Theia, bileşenleri bir masaüstü uygulamasında birleştirmeye ve özel paneller oluşturmaya izin verir. İlk prototipte sağ panel ve terminal entegrasyonu için gerekli uzantı noktaları doğrulanır. Tema, yerleşim ve Patchway özellikleri mümkün olduğunca uygulama uzantılarında geliştirilir. [Theia uygulama bileşimi](https://theia-ide.org/docs/composing_applications/) · [Özel paneller](https://theia-ide.org/docs/widgets/)

Proje ayarları ile kişisel yerel ayarlar ayrı saklanır. Görev geçmişi, geri alma kayıtları ve kurtarma verisi için şeması sürümlenmiş yerel depolama kullanılır. Yazma işlemleri kesildiğinde son okunabilir durum korunmalıdır. Uygulama ve sağlayıcı süreçleri arasında yalnızca tanımlanmış istekler iletilir. Dosya ve komut işlemlerinin yetki kontrolü masaüstü arka ucunda uygulanır. AI panelinden ayrılan kullanıcı terminali kendi kabuk oturumu olarak bağımsız çalışır.

## 9. Test ve kabul ölçütleri

Her aşamadaki davranış, önce kabul senaryosu ile tanımlanır. Dosya sürümü, model durumu, komut sınırları ve değişiklik uygulama gibi belirli kurallarda önce başarısız bir otomatik test yazılır, ardından uygulama ve sadeleştirme gelir. Panel yerleşimi ve klavye akışı Windows'ta uçtan uca doğrulanır.

| Senaryo | Kabul ölçütü |
|---|---|
| **Temiz Windows kurulumu** | Kurulum paketi geliştirme araçları olmadan açılır. Kullanıcı bir proje klasörü açar, dosyayı kaydeder ve PowerShell çalıştırır. |
| **Windows dosya yolları** | Boşluk ve Türkçe karakter içeren proje yolunda açma, arama, kaydetme ve terminalden görev başlatma çalışır. |
| **Haricî dosya değişikliği** | Haricî değişiklik ile açık sekmedeki kaydedilmemiş içerik birbiri üzerine sessizce yazılmaz. |
| **Terminal oturumları** | İki terminal ayrı dizinlerde çalışır. Etkileşimli istem yanıt alır. Bir oturumun durdurulması diğerini kapatmaz. |
| **Git ve dil araçları** | Git diff, TypeScript hatası, tanıma gitme ve seçili hata ayıklama profili örnek projede doğrulanır. |
| **Bağlantı ve model değişimi** | Bağlantı değiştiğinde doğru model listesi gelir. İptal edilen giriş, biten oturum ve çağrı hatası açıklanır. |
| **Terminalden AI'a** | Seçili hata çıktısı doğru göreve eklenir ve gönderim öncesi görüntülenebilir. |
| **Diff ve geri alma** | Seçili diff bölümü uygulanır. Sonradan yapılan manuel düzenleme geri alma sırasında korunur veya çakışma açıkça gösterilir. |
| **Test tekrarı** | Önceki ve sonraki sonuç gerçek komut kayıtlarıyla gösterilir. Komut çalıştırılmadıysa sonuç açıkça belirtilir. |
| **Bağlantı kesintisi** | Editör ve terminal çalışmaya devam eder. AI yanıtı kesintili durumuyla gösterilir ve görev yeniden açılabilir. |

Otomatik testlerde sağlayıcı sözleşmesi için yerel taklit yanıtlar kullanılır. Gerçek giriş ve model isteği ayrı bir entegrasyon kontrolünde doğrulanır. Test veya derleme sırası sürüm adayında temiz Windows kurulumuyla birlikte çalıştırılır. Açılış süresi, büyük projede dosya arama ve terminal çıktısı altındaki arayüz tepkisi Aşama 0'da ölçülür. Hedef değerler referans sistem ve proje kaydedildikten sonra belirlenir.

## 10. Açık kararlar ve sonraki sürümler

| Karar | Başlangıç önerisi |
|---|---|
| **Lisans ve dağıtım** | Yerel masaüstü ve açık kaynak seçeneğini incele. Lisans ile dağıtım modelini kullanıcı kararı ve sağlayıcı uygunluğu doğrulandıktan sonra kesinleştir. |
| **İlk sağlayıcı** | Önce ChatGPT hesabıyla Codex teknik denemesi yap. İlk sağ panel bağlantısını uygunluk ve gerçek uçtan uca sonuçlara göre seç. |
| **Eklenti uyumluluğu** | Open VSX ve kullanılacak eklentileri örnek projelerle doğrula. Dil, tema ve debugger eklentilerinin uyumluluğunu ayrı ayrı değerlendir. [Theia eklenti desteği](https://theia-ide.org/docs/extensions/) |
| **Kurulum ve güncelleme** | İlk iç testte Windows kurulum paketi. Genel dağıtımdan önce güncelleme ve Windows kod imzalama seçeneklerini değerlendir. |
| **Sonraki geliştirmeler** | Python ve başka diller, WSL/SSH çalışma alanları, konteynerler, macOS/Linux, modele göre satır içi AI tamamlama ve çoklu proje profilleri. |

Geliştirme için ilk iş, Theia ile bir Windows kabuğu açıp dört panelin varsayılan yerleşimini kurmak ve bir React projesinde dosya düzenleme ile PowerShell çalıştırmayı kanıtlamaktır. Bunun yanında sağlayıcı denemesi, sağ panelin daha sonra hangi bağlantıyla ilk kez gerçek yanıt vereceğini belirler.

