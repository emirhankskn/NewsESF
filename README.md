# NewsESF arşiv dalı

Haber arşivi burada birikir; bu dal siteye yayınlanmaz. Yazan: `toplayici/arsiv.py` (main dalı). Ayrıntılar
main dalındaki README.md dosyasının "Kalıcı arşiv" bölümünde.

- `haberler/YYYY-MM-DD.jsonl`: haberin ilk görüldüğü gün (UTC); yalnızca ekleme, grup kimliği yok
- `degisiklik/YYYY-MM-DD.jsonl`: başlık değişiklikleri
- `saglik/YYYY-MM.jsonl`: her toplama çalışmasının kaynak durumları
- `baslangic/`: yayındaki sitenin `haberler.json` dosyasından alınmış iki yedek (`haberler/` altına aktarıldı)
