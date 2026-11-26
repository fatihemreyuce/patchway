# Patchway arayüzü

Tasarımın React ve TypeScript ile yapılmış hali. **Bütün veriler örnektir:** gerçek dosya, terminal, ajan veya test çalışmaz.

```bash
npm install
npm run dev      # geliştirme sunucusu
npm test         # durum kuralları
npm run build    # tür denetimi ve derleme
```

`#ide` adresi açılış ekranını atlar, `#testler` Testler sekmesiyle açar.

## Yapı

| Klasör | İçerik |
|---|---|
| `src/state` | Görev ve dosya ağacı kuralları (testli), örnek veri |
| `src/components` | `shell`, `explorer`, `editor`, `bottom`, `tasks`, `overlays` |
| `src/styles` | Renk ve yazı tipi değişkenleri `base.css` içinde |

Kullanılan hazır parçalar: Radix (menü, pencere, sekme), cmdk (komut paleti), sonner (bildirim), Lucide ve react-icons (ikonlar).

## Theia'ya taşırken

Görev paneli, açılış ekranı ve bölüm kararları Patchway'e özgüdür. Dosya ağacı, editör, terminal ve komut paletinde Theia'nın kendi parçaları kullanılıp bu görünüme göre temalandırılacaktır.

## Görsel dil

Kesikli amber dikiş **bekliyor**, düz yeşil iplik **tutuldu**, yoldan ayrılan noktalı sapak **geri alındı** demektir.
