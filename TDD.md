# Patchway Teknik Tasarım Dokümanı

| Alan | Karar |
|---|---|
| Ürün adı | **Patchway** |
| Durum | Çalışan Windows uygulaması; yayımlanmış sürüm yok (28 Kasım 2026) |
| Dağıtım hedefi | Windows masaüstü uygulaması, NSIS kurulum paketi |
| Temel | Eclipse Theia 1.77, TypeScript, Electron |
| Lisans | Apache-2.0, açık kaynak |
| Amaç | Tek kişilik öğrenme projesi |

Bu belge başlangıç tasarımının yerini alır. İlk tasarımdaki panel içi AI sohbeti, sağlayıcı bağlantıları ve API anahtarı yönetimi **kapsamdan çıkarıldı**: kullanıcı kendi ajanını kendi hesabıyla terminalde kullanır.

## 1. Ürün hedefi

Patchway, terminalde çalışan yapay zekâ kodlama ajanlarının yaptığı işi görünür, incelenebilir ve geri alınabilir hale getiren bir IDE'dir.

Temel kullanım senaryosu: kullanıcı projesini açar, testi çalıştırır, sağdaki terminalde bir ajana görev verir. Ajan bitince değişen dosyaları ve bölümleri inceler, tutar veya geri alır, aynı testi yeniden çalıştırır. Test kırıldıysa çıktıyı tek tuşla ajana geri gönderir. Sonucu commit'leyip GitHub'a gönderir.

### İlkeler

- **Kimlik bilgisi saklanmaz.** Ajanlar kendi girişleriyle çalışır; GitHub girişi Git Credential Manager'dadır.
- **Enter kullanıcınındır.** Patchway ajanın terminaline istek yazar, göndermez.
- **Kanıt gerçek kayda dayanır.** Çalıştırılmayan veya sonucu belirsiz test “geçti” sayılmaz.
- **Kullanıcının işi sessizce silinmez.** Sonradan değişen dosyada sorulur, geri almadan önce yedek alınır.
- **Ajandan bağımsızlık.** İnceleme, hook'u olmayan ajanlarda da elle görev sınırıyla çalışır.
- **Yerel IDE önce gelir.** Editör, dosyalar ve terminal ajan olmadan da çalışır.

## 2. Çalışma alanı

| Bölge | İçerik |
|---|---|
| Üst | Menü, proje adı ve Git dalı, dosya araması; dil, sorunlar, bildirimler |
| Sol | Dosya ağacı; altında Değişiklikler (görevler, kararlar, test, hakem, yasak bölge) veya Git paneli |
| Orta | Editör, fark görünümü, satır içi Tut / Geri al; altında PowerShell ve sorunlar |
| Sağ | Ajan listesi ve ajan terminali sekmeleri; Düello, Ekip, Karne |
| Alt dock | Panel anahtarları, test komutu ve sonucu, tema, kısayollar, ayarlar |

Tasarım: renkli zemin üstünde yarı saydam (“cam”) paneller, açık ve koyu iki Patchway teması, Türkçe arayüz ve menüler. Terminal ve editör zeminleri okunurluk için düzdür.

## 3. Görev ve inceleme modeli

### Görev sınırı

| Yol | Nasıl |
|---|---|
| Claude Code hook'ları | Onayla `.claude/settings.local.json` yazılır; `UserPromptSubmit`, `PostToolUse` ve `Stop` olayları `.patchway/events.jsonl` dosyasına eklenir |
| Elle | “Görevi başlat” ve “Görevi bitir”; aynı betik `--manual` kipinde çalışır |

Her sınırda proje dosyalarının içerik özetli kopyası alınır (`.patchway/blobs`, `.patchway/snapshots`). Değişiklik listesi iki görüntünün farkıdır; bu yüzden görev sırasında kullanıcının yaptığı değişiklik de listeye girer. `.env*`, 5 MB üstü dosyalar, `node_modules` ve Git'in yok saydıkları kopyalanmaz.

### Karar

Dosya veya kod bölümü bazında **Tut** ve **Geri al**. Geri alma öncesi beklenen içerik doğrulanır; uyuşmuyorsa kullanıcıya sorulur. Kararlar `.patchway/decisions.json` dosyasındadır.

### Doğrulama

Test komutu proje başına bir kez tanımlanır; proje dosyalarından önerilir. Sonuçlar “geçti”, “başarısız”, “iptal edildi”, “çalıştırılamadı” ve “belirsiz” durumlarındadır. Görev kartı görevden önceki ve sonraki sonucu gösterir.

## 4. Birden çok ajan

| Özellik | Davranış | Sınır |
|---|---|---|
| **Not ve hata gönderme** | Dosya, satır, not veya test raporu ajanın terminaline yazılır | |
| **Yasak bölge** | İşaretli dosya ve klasör değişirse uyarı; tek tuşla geri alma | Tespittir, yazmayı engellemez. Kopyalanmayan dosyada yalnızca uyarı |
| **Hakem** | Başka bir ajan görevin farkını inceler; bulgular satırlara ve Sorunlar paneline işlenir | Satırlar sonraki düzenlemelerde kayar; bulgu doğrulanmış sayılmaz |
| **Devir teslim** | Görev, dosyalar, kararlar, test ve not `.patchway/devir.md` olur; yeni ajana verilir | Önceki ajanın sohbet geçmişi aktarılmaz |
| **Düello** | İki ajan son commit'ten açılan ayrı Git worktree'lerinde çalışır; seçilenin farkı ana projeye uygulanır | Git deposu gerekir; commit edilmemiş değişiklik ve kurulu paketler worktree'de yoktur |
| **Ekip** | Planlayan, yapan ve inceleyen ajan; her adımı kullanıcı başlatır | Kendi kendine döngü yoktur |
| **Karne** | Ajan başına görev, karar, test, ihlal, süre ve düello sayıları | Yalnızca saklanan görevler; elle görevde ad açık sekmeden tahmin edilir |

### Arka planda çalışan ajan

Commit mesajı, hakem ve plan için ajan terminalsiz, boş bir geçici klasörde ve desteklediği ölçüde yazma yetkisi olmadan bir kez çalışır (`claude`, `codex`, `agy`, `gemini`, `qwen` veya kullanıcının komutu). İlk kullanımda neyin hangi sağlayıcıya gideceği sorulur. `.env` ve anahtar dosyaları gönderilmez. Farkın ve görev metninin içindeki talimatlara uyulmaması istekte belirtilir; bu bir güvenlik sınırı değildir. Kullanıcının kendi komutu için hiçbir kısıtlama uygulanamaz.

## 5. Editör, terminal ve Git

- Theia editörü: VS Code'un yerleşik dil eklentileri; TypeScript/JavaScript için tanılama, tamamlama ve tanıma gitme.
- Terminal: gerçek PowerShell; sade istem, açık temada kontrast düzeltmesi.
- Git paneli: depo başlatma, GitHub ile giriş, depo oluşturma veya bağlama, ajanla commit mesajı, ajan ve kullanıcı değişikliklerinin ayrı gösterimi, dal, geçmiş, onayla push, yalnızca ileri sarma ile çekme.

## 6. Mimari

| Bileşen | Sorumluluk |
|---|---|
| `patchway-ext/src/common` | Saf kurallar (olaylar, inceleme, test, yasak bölge, hakem, karne); birim testli |
| `patchway-ext/src/node` | Git, düello worktree'leri, test çalıştırma, arka plan ajanı, görev betiği, GitHub |
| `patchway-ext/src/browser` | Paneller, ekranlar, tema ve yerleşim |
| `electron-app` | Theia bileşimi ve kurulum paketi |
| Proje içi `.patchway/` | Görev kaydı, görüntüler, kararlar, test geçmişi, kurallar, raporlar; Git'e girmez |
| Uygulama yerel depolaması | Ayarlar, süren düello ve ekip görevi, düello sayıları |

Arayüz arka uçla yalnızca tanımlı servisler üzerinden konuşur. Kurulu uygulama görev betiğini kendi Node'uyla çalıştırır; Claude Code hook'u bilgisayardaki `node` komutunu ister.

## 7. Test ve kabul ölçütleri

Kurallar için önce başarısız bir otomatik test yazılır. Uçtan uca deneme gerçek uygulamayı açar (`npm run e2e`), geliştirme ve paketlenmiş sürümde çalışabilir.

| Senaryo | Durum |
|---|---|
| Boşluk ve Türkçe karakterli proje yolu | Otomatik denenir |
| Gerçek PowerShell, etkileşimli istem, süreç durdurma | Otomatik denenir |
| Diff, bölüm bazında geri alma, elle yapılan değişikliğin korunması | Otomatik denenir |
| Test önce / sonra ve hatayı ajana gönderme | Otomatik denenir |
| Yasak bölge, hakem, devir, ekip, düello, karne | Sahte ajan komutlarıyla otomatik denenir |
| Gerçek ajanla inceleme döngüsü ve çoklu ajan özellikleri | **Açık** |
| Temiz Windows bilgisayarda kurulum | **Açık** |
| Gerçek GitHub'da depo oluşturma ve push | **Açık** |

Otomatik denemelerde gerçek ajan çalıştırılmaz. İlk ölçümler [docs/olcumler.md](docs/olcumler.md) dosyasındadır.

## 8. Açık konular ve sonraki adımlar

| Konu | Not |
|---|---|
| Yayımlama | GitHub sürümü, kod imzalama ve otomatik güncelleme kararlaştırılmadı |
| Hata ayıklayıcı | Eklenmedi; menü maddeleri gizli |
| Diğer ajanlar için hook | Codex ve Antigravity görev sınırını kendisi bildirmiyor |
| Arayüz dili | Türkçe; İngilizce seçeneği yok, komut paleti kısmen İngilizce |
| İlk tur ve canlı önizleme | Fikir aşamasında |
| Diğer ortamlar | WSL, SSH, macOS ve Linux kapsam dışı |
