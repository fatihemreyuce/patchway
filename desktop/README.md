# Patchway masaüstü uygulaması

Theia 1.77 ve Electron üzerinde masaüstü prototipi.

## Gereksinimler

Windows, Node.js 24, Python 3 ve Visual Studio 2022 Build Tools (“Desktop development with C++”).

## Komutlar

```powershell
npm install
node node_modules/electron/install.js   # Electron programını indirir
npm run rebuild                         # yerel modülleri Electron için derler
npm run plugins                         # yerleşik dil eklentilerini plugins/ klasörüne indirir
npm run build
npm start -- "C:\yol\proje"             # klasör yolu isteğe bağlı
npm test                                # uzantı kuralları
npm run e2e                             # gerçek uygulamada uçtan uca deneme
npm run olcum                           # açılış, arama ve terminal ölçümleri
npm run dist                            # Windows kurulum paketi (dist-installer/)
```

Paketlenmiş uygulamayı denemek için `PATCHWAY_EXE` değişkenine `dist-installerwin-unpackedPatchway.exe` yolunu verip `npm run e2e` çalıştır. `npm run dist` arayüzü üretim kipinde bıraktığı için geliştirmeye dönerken `npm run build` gerekir.

## Yapı

| Klasör | İçerik |
|---|---|
| `electron-app` | Theia bileşimi |
| `patchway-ext/src/common` | Hook olayları ve ayar birleştirme kuralları (testli) |
| `patchway-ext/src/browser` | Görevler paneli, tema, varsayılan yerleşim |
| `e2e` | Playwright ile uçtan uca deneme |

## Claude Code bağlantısı

“Claude Code'u bağla” onaylanınca açık projeye `.claude/settings.local.json` (var olan ayarlar korunur), `.patchway/hook.mjs` ve `.patchway/.gitignore` yazılır. Betik her görevin başında ve sonunda proje dosyalarını `.patchway` içine kopyalar. Betiğin kaynağı `patchway-ext/hook/hook.mjs` dosyasıdır; uygulama aynı betiği `--warm` ile çalıştırarak ilk kopyayı hazırlar ve eski görüntüleri temizler. Görev metinleri, dosya yolları, komutlar ve ajanın son yanıtı `.patchway/events.jsonl` içinde yerelde kalır; dosya içerikleri ve komut çıktıları kaydedilmez. Bağlantıyı kaldırmak için ayar dosyasındaki `hook.mjs` girdilerini ve `.patchway` klasörünü sil.

## Bilinen sınırlar

- Kısa (8.3) Windows yoluyla açılan klasörde dosya değişiklikleri canlı yansımaz.
- `npm run plugins` “fetch failed” verirse Node.js GitHub'a bağlanamıyordur; arşivi `electron-app/package.json` içindeki adresten tarayıcıyla indirip erişilebilen bir adresten sunman gerekir.
- `@vscode/windows-ca-certs` yerine `electron-app/scripts/windows-ca-certs.cjs` kullanılır; gerçek modül Visual Studio'nun “Spectre-mitigated libs” bileşenini ister.
- Görev kaydı her değişiklikte baştan okunur.
- Başarısız araç kullanımları panelde görünmez.
- Kurulum paketi ve diğer ajanlar henüz yok.
