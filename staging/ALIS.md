# Test ortamında malzeme alışı

Stok ekranından tek işlemde bir veya daha fazla satır girin. Aynı tedarikçi, alış tarihi ve referans ikinci kez kaydedilemez. Referans yoksa benzersiz bir numara verin. Önceden giderlerden girilen fişler otomatik eşleştirilmez. Bu fişleri tekrar girmeyin.

Fotoğraf cihazda Tesseract.js ile işlenir. İlk tarama internet gerektirir. Ad ve satır toplamı öneridir. İndirim, çok satırlı açıklama, ürün kodu ve KDV nedeniyle hatalar olabilir. Adı, miktarı, birimi ve toplamı doğrulayın. Aynı ürünü hep aynı ad ve birimle kaydedin. Dondurma için eski ekranı kullanın.

Ödeme tarihi kayıt günüdür. Kart ve nakit ayrı etiketlenir, ikisi de mevcut gider toplamına girer. Vadeli ödeme tek seferde kapatılır. Stok değerinde hareketli ortalama kullanılır. Fire ve sayım ikinci gider oluşturmaz. Tüketimi elle girin.

## Uyumluluk ve geri dönüş

Test yayını öncesi test veritabanını özel bir konuma JSON olarak dışa aktarın. Eski expenses ve iceStock kayıtları taşınmaz. Yeni stockReceipts dalında alışlar, ödemeler ve miktar değişimleri tutulur. Gider görünümü ödenen alışları buradan okur. Geri dönüş için önceki staging paketini yeniden yayınlayın. Yeni kayıtlar saklanır ancak eski ekranlarda görünmez. Tekrar giriş yapmayın. Yeniden etkinleştirmeden önce test yedeğiyle fiş ve gider toplamlarını karşılaştırın. Canlıya geçiş ayrı onay ve yedek gerektirir.
