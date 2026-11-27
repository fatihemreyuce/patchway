# Ölçümler

[TDD](../TDD.md) 9. bölümde istenen ilk ölçümler. `desktop` klasöründe `npm run olcum` ile tekrarlanır.

## Referans sistem ve proje

| | |
|---|---|
| Tarih | 26 Kasım 2026 |
| İşlemci | AMD Ryzen 5 7640HS (12 iş parçacığı) |
| Bellek | 15 GB |
| İşletim sistemi | Windows 11 (10.0.26200) |
| Uygulama | Geliştirme derlemesi, Theia 1.77, Electron 44 |
| Büyük proje | Betiğin ürettiği 200 klasörde 20.001 küçük TypeScript dosyası |

## Sonuçlar

| Ölçüm | Sonuç | Önerilen üst sınır |
|---|---|---|
| Açılış, ilk | 2,42 sn | 5 sn |
| Açılış, sonraki üçün ortancası | 2,50 sn | 4 sn |
| Büyük projeyi açıp ağacı gösterme | 4,21 sn (3 sn sabit bekleme dahil) | 6 sn |
| Dosya adına göre arama, yazma dahil | 0,26 sn | 1 sn |
| Proje içinde metin arama, yazma dahil | 1,91 sn | 3 sn |
| 20.000 satır terminal çıktısı | 4,32 sn | |
| Çıktı sırasında en uzun kare aralığı | 9 ms | 50 ms |

Üst sınırlar öneridir; henüz karara bağlanmadı.

## Sınırlar

- Her ölçüm tek bir bilgisayarda, tek oturumda alındı.
- “İlk açılış” boş bir kullanıcı klasörüyle yapıldı; işletim sistemi dosya önbelleği boşaltılmadı. Uygulama penceresinin arayüzü hazır olana kadar geçen süredir.
- Sentetik proje küçük dosyalardan oluşur; gerçek bir projede `node_modules` ve büyük dosyalar sonucu değiştirir.
- Kare aralığı arayüzün akıcılığını gösterir, tuşa basma gecikmesini ölçmez.
- Üretim derlemesi ve kurulum paketi ölçülmedi.

## Anlık görüntü süresi

Ajan, her görevin başında ve sonunda bu süre kadar bekler. 27 Kasım 2026, aynı sistem, küçük dosyalardan oluşan sentetik projeler; süre Node.js'in açılışını içerir.

| Dosya sayısı | İlk görüntü | Sonrakiler |
|---|---|---|
| 1.000 (Git) | 1,5 sn | 0,2 sn |
| 5.000 (Git) | 7,7 sn | 0,7 sn |
| 5.000 (Git'siz) | 10,4 sn | 0,8 sn |
| 20.000 (Git) | 25 sn'de vazgeçildi | ikinci 8,1 sn, sonra 2,5 sn |

Bağlanınca yapılan ön hazırlıktan sonra 20.000 dosyalık projede (Git) hazırlık arka planda 31,6 sn sürdü; ardından ilk ve ikinci görevde görüntü 3,4 sn'de alındı.
