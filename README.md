<img src="docs/images/logo.png" width="96" alt="Patchway logosu">

# Patchway

**Ajan yazar, neyin kalacağına sen karar verirsin.**

Patchway, terminalde çalışan yapay zekâ kodlama ajanlarının yaptığı işi **görünür, incelenebilir ve geri alınabilir** hale getirmeyi amaçlayan açık kaynak bir Windows IDE'sidir. Kendi ajanını (Claude Code, Codex, Antigravity) kendi hesabınla terminalde kullanırsın; Patchway sana neyin değiştiğini gösterir ve sonucu doğrulamana yardım eder.

> [!IMPORTANT]
> Patchway **erken geliştirme aşamasındadır** ve günlük kullanıma hazır değildir. Yayımlanmış bir kurulum dosyası yoktur; kaynaktan derlenir. Aşağıda neyin çalıştığı, neyin henüz tasarım olduğu ayrı ayrı belirtilmiştir.

![Patchway tasarım prototipi: dosya ağacı, bölüm bölüm inceleme, terminal ve görev yolu](docs/images/inceleme.png)

<sub>Tasarım prototipinden (`ui/`) bir görüntü. Verileri örnektir; masaüstü uygulaması bu görünümün tamamına henüz sahip değildir.</sub>

## İçindekiler

- [Neden Patchway?](#neden-patchway)
- [Nasıl çalışır?](#nasıl-çalışır)
- [Güncel durum](#güncel-durum)
- [Kurulum](#kurulum)
- [İlk deneme](#ilk-deneme)
- [Gizlilik ve güvenlik](#gizlilik-ve-güvenlik)
- [Mimari](#mimari)
- [Geliştirme](#geliştirme)
- [Yol haritası](#yol-haritası)
- [Lisans](#lisans)

## Neden Patchway?

Terminaldeki bir ajana “testi düzelt” dediğinde iş birkaç dosyaya yayılabilir. Hangi satırların değiştiğini, neyi tutmak istediğini ve düzeltmenin gerçekten işe yarayıp yaramadığını takip etmek sana kalır. Patchway bu döngüyü tek bir yerde toplamayı hedefler:

1. **Görev ver.** Her zamanki gibi ajanın terminaline yaz.
2. **İncele.** Değişiklikleri bölüm bölüm gör; tut veya geri al.
3. **Doğrula.** Aynı testi tekrar çalıştır; önceki ve sonraki sonucu yan yana gör.

Temel ilkeler:

- **Ajan senin.** Giriş ve sohbet ajanın kendi programında kalır. Patchway ayrı bir AI aboneliği, sohbet paneli veya API anahtarı istemez.
- **Kimlik bilgisi saklanmaz.** Patchway hesabına gerek yoktur.
- **Kanıt gerçek kayda dayanır.** Çalıştırılmayan test “geçti” sayılmaz.
- **Yerel IDE önce gelir.** Editör, dosyalar ve terminal ajan olmadan da çalışır.

## Nasıl çalışır?

Claude Code, belirli anlarda dışarıya haber veren bir [hook mekanizmasına](https://code.claude.com/docs/en/hooks) sahiptir. Patchway terminal yazısını tahmin ederek okumaz; bu olayları dinler.

```mermaid
flowchart LR
    A[Terminalde claude] -- görev, dosya, bitiş olayları --> B[.patchway/hook.mjs]
    B -- satır ekler --> C[.patchway/events.jsonl]
    C -- dosya izleyici --> D[Görevler paneli]
```

### Arayüz

| Bölge | İçerik |
|---|---|
| **Sol** | Dosya ağacı; altında **Değişiklikler**: ajanın değiştirdiği dosyalar, Tut / Geri al ve testin önce / sonra sonucu |
| **Orta** | Editör ve altında PowerShell; karar bekleyen her bölümün üstünde eski satırlar ve **Not yaz / Geri al / Tut** |
| **Sağ** | Tam boy **ajan terminali**: arama kutusu (listede olmayan komutu da çalıştırıp kaydeder), kurulu ajanlar ve kendi komutların; katlı **Diğer ajanlar** (kurulum komutunu terminale yazar) |
| **Üst** | Menü, proje adı ve Git dalı, dosya araması; sağda satır, dil, sorunlar ve bildirimler |
| **Alt dock** | Panelleri aç / kapat, test komutu ve sonucu, **Açık / Koyu** tema anahtarı, ayarlar |

### Klavye kısayolları

`Alt+Shift+Y` uygulamada listeyi açar.

| Kısayol | İşlem |
|---|---|
| `F7` / `Shift+F7` | Sonraki / önceki değişiklik |
| `Alt+T` / `Alt+G` / `Alt+N` | İmleçteki değişikliği tut / geri al / not yaz |
| `Alt+A` | Seçili satırları ajana gönder |
| `Alt+Shift+N` | Yeni ajan veya terminal |
| `Alt+Shift+J` / `L` | Önceki / sonraki ajan sekmesi |
| `Alt+Shift+B` | Görevi başlat veya bitir |
| `Alt+Shift+W` | Sıradaki bekleyen ajana git |
| `Ctrl+Shift+E` / `G` / `A` | Dosyalar / Değişiklikler / Ajan paneli |
| `Alt+Shift+G` | Git paneli |
| `Ctrl+J` | Terminal |
| `Ctrl+,` | Ayarlar |
| `Alt+Shift+T` | Testi çalıştır |
| `Alt+Shift+K` | Açık / koyu tema |

Tek `Alt` harfli kısayollar yalnızca editörde çalışır; terminaldeki ajanın tuşlarına karışmaz.

**Test:** projede test izi bulunursa dock’ta **Test bağla** çıkar ve komutu önerir. Test kırılırsa **Hatayı ajana gönder** raporu `.patchway/test-hatasi.txt` dosyasına yazar ve isteği ajanın terminaline bırakır; Enter’a sen basarsın.

**Diller:** Ayarlar → **Dil** bölümünden Türkçe, English, 日本語, 한국어, 简体中文, Deutsch, Español, Français, Italiano, Português (BR) veya Русский seçilir; ekran seçmeden önce önizlenir ve pencere yeniden yüklenir. Çeviriler anadili konuşanlarca henüz gözden geçirilmedi.

**Menüler** seçilen dildedir ve simgelidir; Patchway’de karşılığı olmayan hata ayıklama ve kaynak denetimi maddeleri gösterilmez.

**Ayar ekranı** (`Ctrl+,`): görünüm, editör, terminal, ajanlar, Git ve test, dil, kısayollar; arama ve canlı örnek. Ayrıntılı ayarlar “Tüm ayarlar (gelişmiş)” altındadır.

Paneller renkli bir zemin üstünde yüzen yarı saydam yüzeylerdir. Durum çubuğu ve yan simge çubukları yoktur.

İlk proje açılışında dört adımlı bir **tanıtım turu** ve küçük bir “İlk görevin” listesi çıkar; **Yardım → Tanıtım turu** ile yeniden açılır.

Açık klasör yokken yalnızca **başlangıç ekranı** görünür: klasör aç, yeni proje oluştur veya son projelerden birine dön.

### Birden çok ajan

| Özellik | Ne yapar? |
|---|---|
| **Yasak bölge** | Dosya ağacında sağ tıkla işaretlediğin dosya veya klasör değişirse uyarır ve tek tuşla geri aldırır. Yazmayı engellemez |
| **Hakeme incelet** | Başka bir ajan görevin farkını inceler; bulgular satırlara işlenir ve ajana gönderilebilir |
| **Başka ajana devret** | Görevi, değişen dosyaları ve test sonucunu rapor yapıp yeni ajana verir |
| **Düello** | İki ajan aynı görevi ayrı Git klasörlerinde yapar; seçtiğinin değişiklikleri projene uygulanır |
| **Ekip** | Biri planlar, biri yapar, biri inceler; her adımı sen başlatırsın |
| **Görev özeti** | Görev kartının başında satır sayıları, dağılım ve önce bakılacak dosyalar. Bu bilgisayarda basit kurallarla hesaplanır |
| **Görevden öncesine dön** | Projeyi bir görevin başındaki hâle döndürür; sonradan değiştirdiğin dosyada sorar, dönüş geri alınabilir |
| **Canlı önizleme** | Yerel geliştirme sunucundaki sayfayı içeride gösterir; işaretlediğin öğeler ajana istek olur. Yalnızca yerel adresler açılır |
| **Zaman şeridi** | Dosyaya sağ tık: dosyanın görev görev nasıl değiştiği, her satırı kimin eklediği ve adım adım oynatma. Yalnızca saklanan son görevler |
| **Karne** | Ajan başına görev, tutulan ve geri alınan dosya, test, ihlal, süre ve düello sayıları |

Düello, Ekip, Karne, Kuyruk ve Proje kuralları sağdaki ajan listesinin altında ve **Çalıştır** menüsündedir. Bu özellikler şimdilik yalnızca sahte ajan komutlarıyla denendi.

### Ajanı denetlemek

| Özellik | Ne yapar? | Sınırı |
|---|---|---|
| **Proje kuralları** | Kuralları bir kez yazarsın; onaydan sonra `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` ve istersen Copilot dosyasına iki işaret satırı arasına yazılır. Geri alınabilir | İşaretlerin dışına dokunmaz; ajanın kurallara uyacağı garanti değildir |
| **Bekleyenler** | Onay veya cevap bekleyen ajanlar üst çubukta listelenir; istersen Windows bildirimi ve ses | Kesin bilgi yalnızca Claude Code için; diğerlerinde terminalin sustuğuna bakılır. Birden çok Claude sekmesinde yanlış sekmeye bağlanabilir |
| **Komut bekçisi** | Claude Code zorla push, klasör silme, `git reset --hard`, veritabanı silme, indirilen betik, paket yayımlama veya proje dışına yazma yapmadan önce sorar ya da engeller; kendi kuralını ekleyebilirsin | **Güvenlik duvarı değildir**; kılık değiştirmiş komut kaçabilir. Patchway kapalıysa soru Claude Code’a bırakılır; 10 dakika yanıtsız kalan işlem engellenir |
| **Hatayı ajana yolla** | Canlı önizlemedeki konsol hataları ve başarısız istekler seçilip rapor olarak ajana verilir | Adreslerin sorgu bölümü, istek gövdesi ve başlıklar gönderilmez |
| **Görsel fark** | Görevin başında ve sonunda seçtiğin yerel sayfaların görüntüsü alınır; kaydırarak, yan yana veya farkı işaretleyerek karşılaştırılır | Geliştirme sunucusu açık olmalı; yalnızca görünen alan alınır |
| **Kullanım** | Görev başına token sayısı (Karne → Kullanım) | Yalnızca Claude Code; oturum kaydının biçimi belgelenmediği için değişebilir. Para karşılığı gösterilmez |
| **Görev kuyruğu** | Görevler sırayla ajan terminaline yazılır; testten geçmeden sıradakine geçilmez | Uygulama açılışında duraklatılmış başlar. “Kendiliğinden gönder” kapalı gelir; açılırsa ajan sen bakmadan çalışır ve aboneliğini harcar |

> [!NOTE]
> Claude Code’u daha önce bağladığın projelerde bekçi, bekleme bilgisi ve token sayıları için **Bağlantıyı güncelle** düğmesine basıp ajanı yeniden başlatman gerekir.

## Güncel durum

Depoda iki ayrı uygulama vardır:

| | `desktop/` | `ui/` |
|---|---|---|
| Nedir? | Theia ve Electron üzerinde gerçek masaüstü uygulaması | Hedef tasarımın React ile tıklanabilir prototipi |
| Veriler | Gerçek dosyalar ve gerçek PowerShell | Tamamı örnek veri |
| Amaç | Teknik doğrulama (Aşama 0) | Arayüz ve etkileşim kararları |

### Masaüstü uygulamasında çalışanlar

- Klasör açma, dosya ağacı, editörde düzenleme ve kaydetme
- Türkçe karakterli ve boşluklu proje yolları, CRLF satır sonlarının korunması
- Varsayılan terminal olarak Windows PowerShell
- Sağda ajan terminali olan varsayılan yerleşim; koyu ve açık Patchway teması
- Onayınla projeye Claude Code bağlantısı kurma
- Ajan bitince bildirim ve durum çubuğunda karar bekleyen dosya sayısı
- **Git paneli**: depo başlatma; **GitHub ile giriş** (Git Credential Manager; parola veya anahtar Patchway’de saklanmaz), panelden gizli ya da herkese açık depo oluşturma veya var olanı bağlama; **Ajanla yaz** ile commit mesajını seçtiğin ajana yazdırma (kod farkı o ajanın sağlayıcısına gider, `.env` ve anahtar dosyaları gönderilmez); ajanın ve senin değişikliklerin ayrı gruplarda; görev başlığından commit mesajı, incelenmemiş dosya uyarısı, satır sayıları, fark, değişikliği atma, dal değiştirme, geçmiş ve onayla gönderme
- Ajan sekmeleri yeniden açılışta tek tıkla geri gelir
- Ajanın bir değişikliğine **Not yaz**: not, dosya ve satırıyla ajanın terminaline yazılır
- Dosya ağacında C, C++, C#, Python, Java, Go, Rust ve diğer diller için simgeler
- Sade terminal; editörde `Alt+A` veya sağ tık **Ajana gönder** ile dosya ve satır başvurusu; sekmede çalışıyor / durdu noktası (terminal çıktısından tahmin)
- Hook’u olmayan ajanlarda **Görevi başlat / Görevi bitir** ile aynı inceleme; görev sırasında senin yaptığın değişiklikler de listeye girer
- VS Code'un yerleşik dil eklentileriyle kod renklendirme; TypeScript/JavaScript için hata gösterme, tamamlama ve tanıma gitme
- Test komutunu bir kez tanımlayıp panelden çalıştırma veya iptal etme; görev kartında **önce / sonra** sonucu ve çıktısı
- Eski bir bağlantıyı onayınla güncelleme
- JetBrains'ten esinlenen proje paneli: sade dosya simgeleri, `Alt+Insert` ile tek **Yeni** penceresi (iç içe yol, türü addan anlama, React iskeleti), `Shift+F6` ile yeniden adlandırma
- Ajanın değiştirip karar bekleyen dosyaları ağaçta işaretleme
- Her görevin değiştirdiği, eklediği ve sildiği dosyaları listeleme; farkı editörde açma
- Dosya bazında veya **kod bölümü bazında** **Tut** ve **Geri al**; sonradan değiştirilmiş dosyada uyarı, geri almadan önce yedek

> [!NOTE]
> Görev akışının ilk sürümü gerçek bir Claude Code 2.1.332 oturumuyla denendi. İnceleme, test ve bu yeni düzen şimdilik hook olayları elle verilerek otomatik denendi.

### Bilinen sınırlar

- Yalnızca Windows hedeflenir; geliştirme ve denemeler Windows 11 üzerinde yapılmaktadır.
- Henüz yayımlanmış bir kurulum dosyası, otomatik güncelleme ve kod imzalama yoktur; paketi kaynak koddan üretirsin.
- Hata ayıklayıcı yoktur.
- Dil eklentileri Windows sertifika deposunu okumaz; özel kök sertifika kullanan kurumsal ağlarda eklentilerin ağ istekleri başarısız olabilir.
- Codex ve Antigravity görev başlangıcını ve bitişini kendisi bildirmez; **Görevi başlat / bitir** kullanılır.
- Hakem bulgularının satır numaraları sonraki düzenlemelerde kayar. Düello klasörlerinde commit edilmemiş değişiklikler ve kurulu paketler bulunmaz.
- Menüler ve Patchway panelleri seçilen dildedir; komut paletinde, gelişmiş ayarlarda ve Theia’nın kendi pencerelerinde İngilizce metinler kalır.
- Koddaki Geri al / Tut düğmeleri ekran okuyuculara görünmez; aynı işlemler Değişiklikler bölümünden yapılabilir.
- Kısa (8.3) Windows yoluyla açılan klasörde dosya değişiklikleri canlı yansımaz.
- Görev kaydı her değişiklikte baştan okunur.
- Yalnızca başarıyla biten araç kullanımları görünür; başarısız olan komutlar panelde yoktur.
- Dosyaların ilk kopyası bağlanınca arka planda hazırlanır. Hazırlık bitmeden verilen ilk görev büyük projede yavaş olabilir; görüntü 25 saniyeyi aşarsa o görev geri alınamaz ([ölçümler](docs/olcumler.md)).
- 5 MB üzerindeki dosyalar, `.env*` dosyaları, `node_modules` ve Git'in yok saydığı dosyalar izlenmez.
- Görev sürerken senin veya ikinci bir ajanın yaptığı değişiklikler o görevin listesine girer. Uyarı yalnızca ajanın düzenleme aracıyla yazdığı dosyalar için çıkabilir.
- Yaklaşık son 30 görevin görüntüsü saklanır; eskileri uygulama açılırken silinir. Kullanılmayan kopyalar ve eski geri alma yedekleri en az 7 gün durur.
- Bölüm bazında karar yalnızca değiştirilen, 1 MB altındaki UTF-8 metin dosyalarında vardır. Bölümün satırları veya yakın çevresi sonradan değiştiyse otomatik geri alınmaz.
- “Önce” sonucu, görevden önce senin son çalıştırdığın testtir; çalıştırmadıysan “Çalıştırılmadı” yazar. Arada elle yaptığın değişiklikler fark edilmez.
- Test komutu `cmd.exe` ile, `CI=1` ortam değişkeniyle çalışır ve 10 dakikada kesilir. Test sayıları node:test, Vitest, Jest ve pytest özetlerinden okunur.
- Geri alınan bir dosya veya bölüm panelden yeniden uygulanamaz; yedeği `.patchway/blobs` içindedir.

## Kurulum

### Gereksinimler

| Araç | Not |
|---|---|
| Windows 11 | Diğer sürümler denenmedi |
| [Node.js 24](https://nodejs.org/) | Derleme için; kurulu uygulamada yalnızca Claude Code bağlantısı Node.js ister |
| Python 3 | Yerel modüllerin derlenmesi için |
| [Visual Studio 2022 Build Tools](https://visualstudio.microsoft.com/downloads/) | “Desktop development with C++” iş yükü |
| Git | Depoyu indirmek için |
| Bir kodlama ajanı | İsteğe bağlı; görev paneli için şimdilik [Claude Code](https://code.claude.com/docs/en/overview) |

### Masaüstü uygulaması

```powershell
git clone https://github.com/fatihemreyuce/patchway.git
cd patchway\desktop

npm install
node node_modules\electron\install.js   # Electron programını indirir
npm run rebuild                         # yerel modülleri Electron için derler
npm run plugins                         # dil eklentilerini indirir (yaklaşık 40 MB)
npm run build
npm start -- "C:\yol\projen"            # klasör yolu isteğe bağlıdır
```

`npm install` sırasında bazı paketlerin kurulum betikleriyle ilgili uyarı görebilirsin. Kullandığın npm sürümü bu betikleri engellerse `npm approve-scripts --allow-scripts-pending` ile listeyi inceleyip onaylaman gerekir.

### Windows kurulum paketi

Yukarıdaki adımlardan sonra:

```powershell
npm run dist
```

Kurulum dosyası `desktop\dist-installer\Patchway-Kurulum-<sürüm>.exe` olarak üretilir. Kurulu uygulamayı kullanmak için derleme araçları gerekmez; Git ve kullanacağın ajan kurulu olmalıdır. Paket imzasız olduğu için Windows ilk açılışta bilinmeyen yayımcı uyarısı gösterir.

### Tasarım prototipi

Derleme araçları gerektirmez; yalnızca Node.js yeterlidir.

```powershell
cd patchway\ui
npm install
npm run dev
```

Ardından terminalde yazan adresi tarayıcıda aç.

## İlk deneme

`ornek/sepet`, **bilerek başarısız** bir testi olan küçük bir projedir.

1. `desktop` klasöründe projeyi aç:
   ```powershell
   npm start -- "$((Resolve-Path ..\ornek\sepet).Path)"
   ```
2. Sağdaki **Görevler** panelinde **Claude Code'u bağla** düğmesine bas ve onayla.
3. Alttaki PowerShell'de `npm test` çalıştır; testin başarısız olduğunu gör.
4. `claude` yaz, gerekiyorsa giriş yap ve klasöre güven.
5. Bir görev ver: `sepet testi kırılıyor, düzelt`
6. Görevin panelde **Çalışıyor** durumundan **İnceleme bekliyor** durumuna geçmesini izle.
7. `npm test` ile sonucu doğrula.

Ajanı kullanmak kendi aboneliğinden veya API hesabından harcama yapar.

## Gizlilik ve güvenlik

**Claude Code'u bağla** onaylanmadan projene hiçbir dosya yazılmaz. Onaylanınca:

| Dosya | İçerik |
|---|---|
| `.claude/settings.local.json` | Beş hook eklenir (istek, araç sonucu, bitiş, bildirim, araç öncesi); mevcut ayarların korunur. Dosya okunamıyorsa değiştirilmez |
| `.patchway/hook.mjs` | Olayları kaydeden, anlık görüntü alan ve komut bekçisini uygulayan betik |
| `.patchway/blobs`, `snapshots` | Her görevin başındaki ve sonundaki proje dosyalarının **kopyaları** |
| `.patchway/decisions.json` | Tut ve geri al kararların |
| `.patchway/tests.jsonl` | Son 40 test çalıştırmasının sonucu ve çıktısının sonu |
| `.patchway/.gitignore` | Klasörün tamamını Git dışında tutar |
| `.patchway/guard.json`, `guard/` | Bekçi kuralları, bekleyen sorular ve **sorulan komutların geçmişi** |
| `.patchway/rules.md`, `rules.json`, `queue.json` | Proje kuralları, yazılacak dosyalar ve görev kuyruğu |
| `.patchway/shots/`, `shots.json` | Son 20 görevin sayfa görüntüleri ve sayfa listesi |
| `.patchway/forbidden.json`, `agents.json`, `referee.json` | Yasak bölge kuralları, görevi yapan ajan, hakem bulguları |
| `.patchway/*.md`, `test-hatasi.txt` | Ajana verilen devir, plan, inceleme ve test raporları |
| `.patchway/events.jsonl` | İlk olayla oluşur: görev metinleri, dosya yolları, çalıştırılan komutlar (ilk 300 karakter) ve ajanın son yanıtı |

- Kayıtlar **bilgisayarında kalır**; Patchway bunları kendiliğinden bir yere göndermez.
- **Ajanla yaz**, **Hakeme incelet** ve **Ekip planı** onayınla çalışır: kod farkı veya görev metni ve dosya adları seçtiğin ajanın sağlayıcısına gider. `.env` ve anahtar dosyaları gönderilmez. Kendi yazdığın komutu seçersen ne yapacağını Patchway sınırlayamaz.
- Token sayıları için görev bitiminde Claude Code’un oturum kaydı okunur; yalnızca sayılar saklanır.
- Sayfa görüntülerinde ekranda görünen her şey bulunur; bilgisayarından çıkmaz.
- Olay kaydı (`events.jsonl`) **dosya içeriklerini ve komut çıktılarını içermez**; dosya kopyaları ayrı tutulur ve bilgisayarında kalır.
- `.env*` ve Git'in yok saydığı dosyalar kopyalanmaz.
- Görev metinlerinde veya komutlarda parola ya da anahtar geçerse bunlar da `events.jsonl` içinde kalır.
- Ajanın kendi sağlayıcısına gönderdiği veriler o ajanın koşullarına tabidir.

**Bağlantıyı kaldırmak için** `.claude/settings.local.json` içindeki `hook.mjs` geçen girdileri ve `.patchway` klasörünü sil, ardından ajanı yeniden başlat.

## Mimari

```text
patchway/
├── desktop/                    Masaüstü uygulaması
│   ├── electron-app/           Theia bileşimi ve Electron ayarları
│   ├── patchway-ext/           Patchway uzantısı
│   │   └── src/
│   │       ├── common/         İnceleme, test ve ajan kuralları (testli)
│   │       ├── node/           Git, düello, test ve arka plan ajanı servisleri
│   │       └── browser/        Paneller, ekranlar ve tema
│   └── e2e/                    Gerçek uygulamada Playwright denemesi
├── ui/                         React tasarım prototipi
│   └── src/
│       ├── state/              Görev ve dosya ağacı kuralları (testli)
│       └── components/         Arayüz parçaları
├── design/                     İlk HTML taslakları
├── ornek/sepet/                Deneme projesi
└── TDD.md                      Teknik tasarım dokümanı
```

| Katman | Teknoloji |
|---|---|
| Masaüstü | [Eclipse Theia](https://theia-ide.org/) 1.77, Electron 44, TypeScript |
| Prototip | React 19, Vite, Radix, cmdk, sonner, Lucide |
| Testler | Node.js test çalıştırıcısı, Vitest, Playwright |

Prototipteki dosya ağacı, editör, terminal ve komut paleti masaüstüne yeniden yazılmayacak; Theia'nın kendi parçaları bu görünüme göre temalandırılacaktır. Görevler paneli ve inceleme akışı Patchway'e özgü uzantı olarak geliştirilir.

## Geliştirme

| Klasör | Komut | Ne yapar? |
|---|---|---|
| `desktop` | `npm test` | Uzantı kurallarını derleyip dener |
| `desktop` | `npm run build` | Uzantıyı ve uygulamayı derler |
| `desktop` | `npm run e2e` | Uygulamayı açıp dosya, terminal, bağlantı ve görev akışını dener |
| `desktop` | `npm run olcum` | Açılış, büyük projede arama ve terminal akıcılığını [ölçer](docs/olcumler.md) |
| `ui` | `npm test` | Görev ve dosya ağacı kurallarını dener |
| `ui` | `npm run build` | Tür denetimi ve üretim derlemesi |

`npm run e2e` pencereyi gerçekten açar; çalışırken klavye ve fareye dokunma. Claude Code'u çalıştırmaz.

Kurallar için önce başarısız bir test yazılır, ardından uygulama gelir.

## Yol haritası

| Kapsam | Durum |
|---|---|
| Masaüstü kabuğu, editör, terminal, tema | ✅ Çalışıyor |
| İnceleme döngüsü, test karşılaştırması, Git paneli | ✅ Çalışıyor |
| Çoklu ajan: yasak bölge, hakem, devir, düello, ekip, karne | 🟡 Çalışıyor; gerçek ajanla doğrulama açık |
| Ajan denetimi: kurallar, bekleyenler, komut bekçisi, görsel fark, kullanım, kuyruk | 🟡 Çalışıyor; gerçek ajanla doğrulama açık |
| 11 arayüz dili | 🟡 Çalışıyor; çeviriler gözden geçirilmedi |
| Windows kurulum paketi | 🟡 Üretiliyor; temiz bilgisayarda denenmedi, yayımlanmadı |
| Hata ayıklama, WSL/SSH, diğer işletim sistemleri | ⚪ Planlanmadı |

Güncel tasarım [`TDD.md`](TDD.md) dosyasındadır.

## Katkı

Proje tek kişilik bir öğrenme ve merak projesi olarak başladı. Fikirler ve hata bildirimleri için [issue açabilirsin](https://github.com/fatihemreyuce/patchway/issues). Büyük bir değişiklik göndermeden önce konuyu bir issue'da konuşmak iyi olur.

## Lisans

Patchway'in kaynak kodu [Apache License 2.0](LICENSE) ile lisanslanmıştır. Eclipse Theia, Electron ve diğer bağımlılıklar kendi lisanslarına tabidir.

Patchway bağımsız bir projedir; Anthropic, OpenAI, Google veya JetBrains ile bağlantılı değildir ve onlar tarafından onaylanmamıştır. Ürün adları ve markalar sahiplerine aittir.

Ajan logoları ve marka notu: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
