<div align="center">

<img src="docs/images/logo.png" width="112" alt="Patchway logosu">

# Patchway

**Ajan yazar, neyin kalacağına sen karar verirsin.**

Terminaldeki yapay zekâ kodlama ajanlarının işini **görünür, incelenebilir ve geri alınabilir** yapan açık kaynak IDE. Windows için geliştirildi; Linux ve macOS desteği yeni.

![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-2864dc)
[![Derleme](https://github.com/fatihemreyuce/patchway/actions/workflows/derle.yml/badge.svg?branch=main)](https://github.com/fatihemreyuce/patchway/actions/workflows/derle.yml)
![Lisans](https://img.shields.io/badge/lisans-Apache--2.0-0a877c)
![Durum](https://img.shields.io/badge/durum-erken%20geli%C5%9Ftirme-b7791f)
![Dil](https://img.shields.io/badge/aray%C3%BCz-11%20dil-6b5bd6)

[İndir](#indir) · [Özellikler](#özellikler) · [Kurulum](#kurulum) · [İlk deneme](#ilk-deneme) · [Gizlilik](#gizlilik-ve-güvenlik) · [Sınırlar](#bilinen-sınırlar) · [Geliştirme](#geliştirme)

<br>

![Ajanın değişiklikleri editörde bölüm bölüm Tut ve Geri al düğmeleriyle görünüyor](docs/images/inceleme.png)

</div>

> [!IMPORTANT]
> Patchway **erken geliştirme aşamasındadır**; ilk sürümü deneme amaçlıdır. Özelliklerin çoğu ajan olayları taklit edilerek otomatik denendi, **gerçek ajanla doğrulaması henüz tamamlanmadı**.

## İndir

| Sistem | Dosya |
|---|---|
| Windows 11 (x64) | [**Patchway-Setup-windows-x64.exe**](https://github.com/fatihemreyuce/patchway/releases/latest/download/Patchway-Setup-windows-x64.exe) |
| macOS, Apple Silicon | [**Patchway-mac-arm64.dmg**](https://github.com/fatihemreyuce/patchway/releases/latest/download/Patchway-mac-arm64.dmg) |
| macOS, Intel | [**Patchway-mac-x64.dmg**](https://github.com/fatihemreyuce/patchway/releases/latest/download/Patchway-mac-x64.dmg) |
| Linux (Debian, Ubuntu) | [**Patchway-linux-amd64.deb**](https://github.com/fatihemreyuce/patchway/releases/latest/download/Patchway-linux-amd64.deb) |
| Linux (diğer) | [**Patchway-linux-x86_64.AppImage**](https://github.com/fatihemreyuce/patchway/releases/latest/download/Patchway-linux-x86_64.AppImage) |

Paketler **imzasızdır**; ilk açılışta sistem bir kez uyarır:

- **Windows:** SmartScreen penceresinde **Ek bilgi → Yine de çalıştır**.
- **macOS:** uygulamayı bir kez açmayı dene, sonra **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç**.
- **Linux:** AppImage için önce `chmod +x`; `libfuse2` gerekebilir. Yeni Ubuntu sürümlerinde `.deb` paketini kullan.

Claude Code bağlantısı bilgisayarında `node`, Git özellikleri `git` ister. Uygulama yeni sürümü bildirir; Windows ve AppImage paketleri içeriden güncellenir, macOS ve `.deb` için indirme sayfası açılır (0.1.x kullanıyorsan yeni sürümü bir kez elle kur). Bütün sürümler: [Releases](https://github.com/fatihemreyuce/patchway/releases).

## Neden Patchway?

Terminaldeki bir ajana “testi düzelt” dediğinde iş birkaç dosyaya yayılır. Neyin değiştiğini, neyi tutacağını ve düzeltmenin işe yarayıp yaramadığını takip etmek sana kalır. Patchway bu döngüyü tek yerde toplar:

| 1. Görev ver | 2. İncele | 3. Doğrula |
|---|---|---|
| Her zamanki gibi ajanın terminaline yaz | Değişiklikleri bölüm bölüm gör; tut veya geri al | Testi görevden önce ve sonra çalıştırıp karşılaştır |

- **Ajan senin.** Claude Code, Codex, Antigravity, Gemini CLI veya kendi komutun; kendi hesabınla çalışır. Patchway ayrı abonelik, sohbet paneli veya API anahtarı istemez.
- **Enter senin.** Patchway ajanın terminaline istek yazar, göndermez.
- **Kanıt gerçek kayda dayanır.** Çalıştırılmayan test “geçti” sayılmaz.
- **İşin sessizce silinmez.** Sonradan değiştirdiğin dosyada sorulur, geri almadan önce yedek alınır.

## Özellikler

### İncele ve geri al

<table>
<tr>
<td width="50%"><img src="docs/images/geri-donus.png" alt="Görevden öncesine dönme penceresi"></td>
<td width="50%"><img src="docs/images/gorsel-fark.png" alt="Görev öncesi ve sonrası sayfanın kaydırarak karşılaştırılması"></td>
</tr>
<tr>
<td valign="top"><b>Görevden öncesine dön</b><br>Projeyi bir görevin başındaki hâle döndür. Hangi dosyaya ne olacağını önce görürsün; dönüş de geri alınabilir.</td>
<td valign="top"><b>Görsel fark</b><br>Görevin başında ve sonunda yerel sayfalarının görüntüsü alınır; kaydırarak, yan yana veya farkı işaretleyerek bak.</td>
</tr>
</table>

- **Tut / Geri al:** dosya veya kod bölümü bazında; editörde kodun üstünden de.
- **Görev özeti:** satır sayıları, dağılım ve önce bakman gereken dosyalar.
- **Zaman şeridi:** bir dosyanın görev görev nasıl değiştiği ve her satırı kimin eklediği.
- **Test karşılaştırması:** önce / sonra sonucu; kırılan testi tek tuşla ajana gönder.
- **Not yaz:** değişikliğe yazdığın not dosya ve satırıyla ajana gider.

### Ajanı denetle

<table>
<tr>
<td width="50%"><img src="docs/images/komut-bekcisi.png" alt="Komut bekçisi riskli bir komut için soruyor"></td>
<td width="50%"><img src="docs/images/proje-kurallari.png" alt="Tek kural metni ve yazılacak ajan dosyaları"></td>
</tr>
<tr>
<td valign="top"><b>Komut bekçisi</b><br>Zorla push, klasör silme veya proje dışına yazma gibi işlemlerden önce sorar ya da engeller. Kendi kuralını ekleyebilirsin. <i>Güvenlik duvarı değildir.</i></td>
<td valign="top"><b>Proje kuralları</b><br>Kuralları bir kez yaz; farkı onayladıktan sonra <code>CLAUDE.md</code>, <code>AGENTS.md</code> ve <code>GEMINI.md</code> dosyalarına yazılır.</td>
</tr>
</table>

- **Bekleyenler:** onay veya cevap bekleyen ajanlar üst çubukta; istersen sistem bildirimi ve ses.
- **Yasak bölge:** dokunulmasını istemediğin dosya değişirse uyarır ve geri aldırır.
- **Sır taraması:** commit’ten önce yeni satırlarda anahtar ve parola arar; değerleri gizleyerek gösterir. Her sırrı bulamayabilir.
- **Kullanım:** Claude Code görevlerinde harcanan token sayısı.

### Birden çok ajan

<table>
<tr>
<td width="50%"><img src="docs/images/gorev-kuyrugu.png" alt="Sıraya konmuş görevler"></td>
<td width="50%"><img src="docs/images/kullanim.png" alt="Görev başına token kullanımı"></td>
</tr>
<tr>
<td valign="top"><b>Görev kuyruğu</b><br>Görevleri sıraya koy; biri testten geçmeden sıradaki hazırlanmaz. Kendiliğinden gönderme kapalı gelir.</td>
<td valign="top"><b>Karne ve kullanım</b><br>Ajan başına görev, tutulan ve geri alınan dosya, test sonucu, süre ve token.</td>
</tr>
</table>

| Özellik | Ne yapar? |
|---|---|
| **Düello** | İki ajan aynı görevi ayrı Git klasörlerinde yapar; seçtiğinin değişiklikleri projene uygulanır |
| **Ekip** | Biri planlar, biri yapar, biri inceler; her adımı sen başlatırsın |
| **Hakeme incelet** | Başka bir ajan görevin farkını inceler; bulgular satırlara işlenir |
| **Başka ajana devret** | Görevi, değişen dosyaları ve test sonucunu rapor yapıp yeni ajana verir |

### Günlük iş

| Özellik | Ne yapar? |
|---|---|
| **Sunucular** | Proje betiklerini başlatır ve durdurur, çıktıyı gösterir, siteyi önizlemede açar, hatayı ajana gönderir |
| **İstem kütüphanesi** | Sık görevleri `{boşluklu}` kaydeder; proje istemleri `patchway.prompts.json` ile paylaşılır |
| **Yan yana görünüm** | İki dosya ya da iki veya dört ajan terminali aynı anda |
| **12 tema** | Koyu, Açık, Kâğıt, Bakır, Ebru, Çini, Mavi Kopya, Karatahta, Kehribar, Riso Baskı, Gece Yarısı, Yüksek karşıtlık; vurgu rengi ve doku ayarı |

### Editör, önizleme ve diller

<table>
<tr>
<td width="50%"><img src="docs/images/canli-onizleme.png" alt="Canlı önizleme ve sayfadaki hatalar"></td>
<td width="50%"><img src="docs/images/diller.png" alt="Bayraklı ve önizlemeli dil seçimi"></td>
</tr>
<tr>
<td valign="top"><b>Canlı önizleme</b><br>Yerel sayfanı içeride aç; beğenmediğin öğeyi işaretle, konsol hatalarını ve başarısız istekleri ajana yolla.</td>
<td valign="top"><b>11 arayüz dili</b><br>Türkçe, English, 日本語, 한국어, 简体中文, Deutsch, Español, Français, Italiano, Português (BR), Русский.</td>
</tr>
</table>

- VS Code'un yerleşik dil eklentileri; TypeScript ve JavaScript için hata gösterme, tamamlama, tanıma gitme.
- Gerçek terminal (Windows'ta PowerShell, Linux ve macOS'ta kendi kabuğun); sağda ajan sekmeleri.
- Git paneli: GitHub ile giriş, depo oluşturma, ajanla commit mesajı, ajanın ve senin değişikliklerin ayrı gruplarda.
- Tek ayar ekranı, ilk açılışta kısa tanıtım turu, güncellemeden sonra yenilikler ekranı.

<sub>Görüntüler gerçek uygulamadan, örnek bir projeyle alındı; ajan olayları elle verildi.</sub>

## Nasıl çalışır?

Claude Code belirli anlarda dışarıya haber veren bir [hook mekanizmasına](https://code.claude.com/docs/en/hooks) sahiptir. Patchway terminal yazısını okuyup tahmin etmez; bu olayları dinler.

```mermaid
flowchart LR
    A[Terminalde ajan] -- görev, dosya, bitiş, bildirim --> B[.patchway/hook.mjs]
    B -- kayıt ve dosya kopyaları --> C[.patchway/]
    C -- dosya izleyici --> D[Patchway panelleri]
    D -- bekçi kararı --> B
```

Hook'u olmayan ajanlarda aynı inceleme **Görevi başlat / Görevi bitir** düğmeleriyle çalışır.

| Yetenek | Claude Code | Diğer ajanlar |
|---|:---:|:---:|
| İnceleme, geri alma, test, görsel fark, kuyruk | ✅ | ✅ görev sınırı elle |
| Görevin kendiliğinden başlayıp bitmesi | ✅ | — |
| Komut bekçisi ve token sayıları | ✅ | — |
| Bekleyenler | ✅ kesin | 🟡 terminal sessizliğinden tahmin |

## Kurulum

### Gereksinimler

| Sistem | Durum |
|---|---|
| Windows 11 | Günlük geliştirme ve tam uçtan uca deneme burada yapılır |
| Linux (x64) | GitHub'ın Ubuntu 22.04 makinesinde derlenip kısa denemeden geçer; gerçek bilgisayarda elle denenmedi |
| macOS (Apple Silicon ve Intel) | GitHub'ın macOS makinelerinde derlenip kısa denemeden geçer; gerçek bilgisayarda elle denenmedi |

Kaynaktan derlemek için:

| Araç | Not |
|---|---|
| [Node.js 24](https://nodejs.org/) | Derleme için; kurulu uygulamada yalnızca Claude Code bağlantısı Node.js ister |
| Python 3 | Yerel modüllerin derlenmesi için |
| Windows: [Visual Studio 2022 Build Tools](https://visualstudio.microsoft.com/downloads/) | “Desktop development with C++” iş yükü |
| Linux | `clang` ve `libx11-dev libxkbfile-dev libsecret-1-dev libkrb5-dev` (Ubuntu adlarıyla) |
| macOS | Xcode komut satırı araçları |
| Git | Depoyu indirmek için |
| Bir kodlama ajanı | İsteğe bağlı |

### Kaynaktan çalıştırma

```bash
git clone https://github.com/fatihemreyuce/patchway.git
cd patchway/desktop

npm install
node node_modules/electron/install.js   # Electron programını indirir
npm run rebuild                         # yerel modülleri Electron için derler
npm run plugins                         # dil eklentilerini indirir (yaklaşık 40 MB)
npm run build
npm start -- "/yol/projen"               # klasör yolu isteğe bağlıdır
```

`npm install` sırasında kurulum betikleri engellenirse `npm approve-scripts --allow-scripts-pending` ile listeyi inceleyip onayla.

### Kurulum paketleri

```powershell
npm run dist
```

Hazır paketler için [İndir](#indir) bölümüne bak. Kendin üretirsen çalıştığın sistemin paketi `desktop/dist-installer` içine yazılır:

| Sistem | Dosya | İlk açılış |
|---|---|---|
| Windows | `Patchway-Setup-windows-x64.exe` | İmzasız olduğu için bilinmeyen yayımcı uyarısı çıkar |
| Linux | `.AppImage` ve `.deb` | AppImage için `chmod +x` verip çalıştır; bazı dağıtımlarda `libfuse2` gerekir |
| macOS | `.dmg` | Apple imzası yoktur; **Sistem Ayarları → Gizlilik ve Güvenlik** üzerinden izin vermen gerekir |

Yeni sürüm, `docs/surum-notlari/vX.Y.Z.md` yazılıp `vX.Y.Z` etiketi gönderilerek hazırlanır; [derleme akışı](https://github.com/fatihemreyuce/patchway/actions/workflows/derle.yml) paketleri taslak sürüme koyar. Claude Code bağlantısı her sistemde bilgisayardaki `node` komutunu kullanır.

## İlk deneme

`ornek/sepet`, **bilerek başarısız** bir testi olan küçük bir projedir.

1. `desktop` klasöründe projeyi aç:
   ```powershell
   npm start -- "$((Resolve-Path ..\ornek\sepet).Path)"
   ```
2. **Değişiklikler** panelinde **Claude Code'u bağla** düğmesine bas ve onayla.
3. Alttaki dock'ta **Test bağla** ile `npm test` komutunu tanımla ve çalıştır; testin başarısız olduğunu gör.
4. Sağdaki panelden **Claude Code**'u başlat; gerekiyorsa giriş yap ve klasöre güven.
5. Bir görev ver: `sepet testi kırılıyor, düzelt`
6. Görev **İnceleme bekliyor** olunca değişikliklere bak, tut veya geri al.
7. Testi yeniden çalıştır ve önce / sonra sonucunu karşılaştır.

Ajanı kullanmak kendi aboneliğinden veya API hesabından harcama yapar.

> [!TIP]
> Claude Code'u daha önce bağladığın bir projede panelde **Bağlantıyı güncelle** çıkarsa bas ve ajanı yeniden başlat; komut bekçisi, bekleme bilgisi ve token sayıları buna bağlıdır.

## Klavye kısayolları

`Alt+Shift+Y` uygulamada listeyi açar. Tek `Alt` harfli kısayollar yalnızca editörde çalışır.

<details>
<summary>Bütün kısayollar</summary>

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

</details>

## Gizlilik ve güvenlik

- Kayıtlar **bilgisayarında kalır**; Patchway bunları kendiliğinden bir yere göndermez.
- **Ajanla yaz**, **Hakeme incelet** ve **Ekip planı** onayınla çalışır: kod farkı veya görev metni ve dosya adları seçtiğin ajanın sağlayıcısına gider. `.env` ve anahtar dosyaları gönderilmez. Kendi komutunu seçersen ne yapacağını Patchway sınırlayamaz.
- Komut bekçisi **güvenlik sınırı değildir**: desen eşleştirir, kılık değiştirmiş komut kaçabilir. Patchway kapalıysa soru Claude Code'a bırakılır; 10 dakika yanıtsız kalan işlem engellenir.
- Ajanın kendi sağlayıcısına gönderdiği veriler o ajanın koşullarına tabidir.

**Claude Code'u bağla** onaylanmadan Claude Code ayarına dokunulmaz. Projeye yazılan dosyalar:

<details>
<summary>Dosya listesi</summary>

| Dosya | İçerik |
|---|---|
| `.claude/settings.local.json` | Beş hook eklenir (istek, araç öncesi, araç sonucu, bitiş, bildirim); mevcut ayarların korunur. Dosya okunamıyorsa değiştirilmez |
| `.patchway/hook.mjs` | Olayları kaydeden, anlık görüntü alan ve komut bekçisini uygulayan betik |
| `.patchway/.gitignore` | Klasörün tamamını Git dışında tutar |
| `.patchway/blobs`, `snapshots` | Her görevin başındaki ve sonundaki proje dosyalarının **kopyaları** |
| `.patchway/events.jsonl` | Görev metinleri, dosya yolları, komutlar (ilk 300 karakter), bildirimler, token sayıları ve ajanın son yanıtı |
| `.patchway/decisions.json` | Tut ve geri al kararların |
| `.patchway/sunucu-hatasi.md` | Ajana gönderilen sunucu çıktısı |
| `.patchway/tests.jsonl` | Son 40 test çalıştırmasının sonucu ve çıktısının sonu |
| `.patchway/guard.json`, `guard/` | Bekçi kuralları, bekleyen sorular ve **sorulan işlemlerin geçmişi** |
| `.patchway/rules.md`, `rules.json`, `queue.json` | Proje kuralları, yazılacak dosyalar ve görev kuyruğu |
| `.patchway/shots/`, `shots.json` | Son 20 görevin sayfa görüntüleri ve sayfa listesi |
| `.patchway/forbidden.json`, `agents.json`, `referee.json` | Yasak bölge kuralları, görevi yapan ajan, hakem bulguları |
| `.patchway/*.md`, `test-hatasi.txt` | Ajana verilen devir, plan, inceleme, önizleme ve test raporları |
| `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md` | Yalnızca **Proje kuralları**'nda onaylarsan, iki işaret satırı arasına |

- Dosya kopyaları `.env*`, 5 MB üstü dosyalar, `node_modules` ve Git'in yok saydıklarını içermez.
- Token sayıları için görev bitiminde Claude Code'un oturum kaydı okunur; yalnızca sayılar saklanır.
- Sayfa görüntülerinde ekranda görünen her şey bulunur.
- Görev metinlerinde veya komutlarda parola ya da anahtar geçerse bunlar da kayıtlarda kalır.

</details>

**Bağlantıyı kaldırmak için** `.claude/settings.local.json` içindeki `hook.mjs` geçen girdileri ve `.patchway` klasörünü sil, ardından ajanı yeniden başlat.

## Bilinen sınırlar

- Linux ve macOS desteği yenidir: yalnızca otomatik kısa denemeden geçer (uygulama, terminal, inceleme, bekçi, dil). Gerçek bilgisayarda elle deneyen olmadı.
- macOS paketleri Apple tarafından onaylanmamıştır. Mac'te bazı `Option` kısayolları klavye düzenine göre çalışmayabilir.
- Linux ve macOS'ta kısa terminal istemi yoktur; PowerShell betiğiyle kurulan ajanların kurulum komutu önerilmez.
- Kod imzalama ve hata ayıklayıcı yoktur. Uygulama içi güncelleme yenidir; paket özeti aynı sürümden alındığı için bozuk indirmeye karşı korur, ele geçirilmiş bir sürüme karşı korumaz.
- Çeviriler anadili konuşanlarca gözden geçirilmedi; komut paleti, gelişmiş ayarlar ve Theia'nın kendi pencerelerinde İngilizce metinler kalır.
- Codex ve Antigravity görev başlangıcını ve bitişini kendisi bildirmez.

<details>
<summary>Ayrıntılı sınırlar</summary>

- Görev sürerken senin veya ikinci bir ajanın yaptığı değişiklikler o görevin listesine girer.
- Yalnızca başarıyla biten araç kullanımları görünür.
- Büyük projede görüntü 25 saniyeyi aşarsa o görev geri alınamaz ([ölçümler](docs/olcumler.md)).
- Yaklaşık son 30 görevin görüntüsü saklanır.
- Bölüm bazında karar yalnızca değiştirilen, 1 MB altındaki UTF-8 metin dosyalarında vardır.
- “Önce” sonucu görevden önce senin son çalıştırdığın testtir.
- Test komutu sistemin kabuğuyla (Windows’ta `cmd.exe`), `CI=1` değişkeniyle çalışır ve 10 dakikada kesilir.
- Hakem bulgularının satır numaraları sonraki düzenlemelerde kayar.
- Düello klasörlerinde commit edilmemiş değişiklikler ve kurulu paketler bulunmaz.
- Birden çok Claude sekmesinde bekleme bildirimi yanlış sekmeye bağlanabilir.
- Görsel fark için geliştirme sunucusu açık olmalı; yalnızca görünen alan alınır.
- Token sayıları Claude Code'un belgelenmemiş oturum kaydından okunur; bir güncellemede bozulabilir.
- Windows’ta dil eklentileri sistemin sertifika deposunu okumaz.
- Koddaki Tut / Geri al düğmeleri ekran okuyuculara görünmez; aynı işlemler Değişiklikler panelinden yapılabilir.
- Kısa (8.3) Windows yoluyla açılan klasörde dosya değişiklikleri canlı yansımaz.

</details>

## Geliştirme

| Klasör | Komut | Ne yapar? |
|---|---|---|
| `desktop` | `npm test` | Uzantı kurallarını derleyip dener |
| `desktop` | `npm run build` | Uzantıyı ve uygulamayı derler |
| `desktop` | `npm run e2e` | Uygulamayı açıp uçtan uca dener (Windows); Claude Code'u çalıştırmaz |
| `desktop` | `npm run duman` | Üç sistemde çalışan kısa deneme |
| `desktop` | `npm run olcum` | Açılış, arama ve terminal akıcılığını [ölçer](docs/olcumler.md) |
| `ui` | `npm test`, `npm run build` | Eski React tasarım prototipi |

```text
patchway/
├── desktop/                    Masaüstü uygulaması (Theia 1.77, Electron, TypeScript)
│   ├── electron-app/           Theia bileşimi ve kurulum paketi
│   ├── patchway-ext/src/
│   │   ├── common/             Saf kurallar ve çeviriler (testli)
│   │   ├── node/               Git, düello, test ve arka plan ajanı servisleri
│   │   └── browser/            Paneller, ekranlar ve tema
│   └── e2e/                    Gerçek uygulamada Playwright denemesi
├── ui/                         İlk tasarım prototipi
├── design/                     HTML taslakları
├── ornek/sepet/                Deneme projesi
└── TDD.md                      Teknik tasarım dokümanı
```

Kurallar için önce başarısız bir test yazılır, ardından uygulama gelir. Yeni bir arayüz metni eklersen `tr('…')` ile yaz ve bütün dil tablolarına ekle; bir test eksikleri yakalar.

## Yol haritası

| Kapsam | Durum |
|---|---|
| Masaüstü kabuğu, editör, terminal, tema | ✅ Çalışıyor |
| İnceleme döngüsü, test karşılaştırması, Git paneli | ✅ Çalışıyor |
| Çoklu ajan ve ajan denetimi | 🟡 Çalışıyor; gerçek ajanla doğrulama açık |
| 11 arayüz dili | 🟡 Çalışıyor; çeviriler gözden geçirilmedi |
| Windows, Linux ve macOS paketleri | 🟡 Yayımlandı (0.2.0); imzasız, temiz bilgisayarda denenmedi |
| Hata ayıklama, WSL / SSH | ⚪ Planlanmadı |

Güncel tasarım [`TDD.md`](TDD.md) dosyasındadır.

## Katkı

Tek kişilik bir öğrenme ve merak projesi olarak başladı. Fikirler ve hata bildirimleri için [issue açabilirsin](https://github.com/fatihemreyuce/patchway/issues). Büyük bir değişiklikten önce konuyu bir issue'da konuşmak iyi olur.

## Lisans

Kaynak kod [Apache License 2.0](LICENSE) ile lisanslanmıştır. Eclipse Theia, Electron ve diğer bağımlılıklar kendi lisanslarına tabidir. Patchway bağımsız bir projedir; Anthropic, OpenAI, Google veya JetBrains ile bağlantılı değildir ve onlar tarafından onaylanmamıştır. Ürün adları ve markalar sahiplerine aittir. Ajan logoları ve marka notu: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
