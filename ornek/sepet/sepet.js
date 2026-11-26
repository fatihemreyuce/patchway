export function toplam(urunler, vergi = 0.2) {
  const ara = urunler.reduce((s, u) => s + u.fiyat, 0);
  return ara * (1 + vergi);
}
