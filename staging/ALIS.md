# Test ortamında malzeme alışı

Stok ekranından tek işlemde bir veya daha fazla satır girin. Aynı alış tarihi ve referans ikinci kez kaydedilemez. Referans yoksa benzersiz bir numara verin. Önceden giderlerden girilen fişler otomatik eşleştirilmez. Bu fişleri tekrar girmeyin.

Fotoğraf çek veya Galeriden seç ile fişi açın. Fotoğraf cihazda Tesseract.js ile işlenir. İlk tarama internet gerektirir. Ad ve satır toplamı öneridir. İndirim, çok satırlı açıklama, ürün kodu ve KDV nedeniyle hatalar olabilir. Adı, miktarı, birimi ve toplamı doğrulayın. Aynı ürünü hep aynı ad ve birimle kaydedin. Dondurma için eski ekranı kullanın.

Ödeme tarihi kayıt günüdür. Kart ve nakit ayrı etiketlenir, ikisi de stok alımları toplamına girer. Günlük net tutar hesaplanırken stok ödemeleri ve işletme giderleri birer kez düşülür. Stok değerinde hareketli ortalama kullanılır. Fire ve sayım ikinci gider oluşturmaz. Tüketimi elle girin.

## Uyumluluk ve geri dönüş

Test yayını öncesi test veritabanını özel bir konuma JSON olarak dışa aktarın. Eski expenses ve iceStock kayıtları taşınmaz. Yeni stockReceipts dalında alışlar, ödemeler ve miktar değişimleri tutulur. Yönetim özeti ödenen alışları ayrı gösterir. Eski giderler tarihçede kalır. Stok önerileri miktar oluşturmaz. Geri dönüş için önceki staging paketini yeniden yayınlayın. Önceki sürüm stok ödemelerini tekrar giderler içinde gösterir. Tekrar giriş yapmayın. Yeniden etkinleştirmeden önce test yedeğiyle fiş ve gider toplamlarını karşılaştırın. Canlıya geçiş ayrı onay ve yedek gerektirir.

## Reçete taslakları

Stok → Malzemeler → Reçeteler alanında başlangıç tahminleri düzenlenir. Test veritabanında yalnızca düzenlenen ürünler recipeDrafts/v1 altında ürün kimliği ve sürüm numarasıyla saklanır. Kayıt öncesinde test projesi doğrulanır. Kontrol işareti stok düşümünü etkinleştirmez. Mevcut siparişler ve dondurma hesabı korunur. Test verisi yedeği bu dalı da kapsamalıdır. Önceki pakete dönülürse taslaklar silinmez ancak görünmez. Aynı ürün adının değişmesi durumunda kaydı yeniden eşleştirmeden üzerine yazmayın.
