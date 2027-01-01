# Test ortamında malzeme alışı

Stok ekranından tek işlemde bir veya daha fazla satır girin. Aynı alış tarihi ve referans ikinci kez kaydedilemez. Referans yoksa benzersiz bir numara verin. Önceden giderlerden girilen fişler otomatik eşleştirilmez. Bu fişleri tekrar girmeyin.

Fotoğraf çek veya Galeriden seç ile fişi açın. Fotoğraf cihazda Tesseract.js ile işlenir. İlk tarama internet gerektirir. Ad ve satır toplamı öneridir. İndirim, çok satırlı açıklama, ürün kodu ve KDV nedeniyle hatalar olabilir. Adı, miktarı, birimi ve toplamı doğrulayın. Aynı ürünü hep aynı ad ve birimle kaydedin. Dondurma için eski ekranı kullanın.

Ödeme tarihi kayıt günüdür. Kart ve nakit ayrı etiketlenir, ikisi de stok alımları toplamına girer. Günlük net tutar hesaplanırken stok ödemeleri ve işletme giderleri birer kez düşülür. Stok değerinde hareketli ortalama kullanılır. Fire ve sayım ikinci gider oluşturmaz. Yalnızca otomatik düşmeyen tüketimi elle girin.

## Uyumluluk ve geri dönüş

Test yayını öncesi test veritabanını özel bir konuma JSON olarak dışa aktarın. Eski expenses ve iceStock kayıtları taşınmaz. Yeni stockReceipts dalında alışlar, ödemeler ve miktar değişimleri tutulur. Yönetim özeti ödenen alışları ayrı gösterir. Eski giderler tarihçede kalır. Stok önerileri miktar oluşturmaz. Geri dönüş için önceki staging paketini yeniden yayınlayın. Önceki sürüm stok ödemelerini tekrar giderler içinde gösterir. Tekrar giriş yapmayın. Yeniden etkinleştirmeden önce test yedeğiyle fiş ve gider toplamlarını karşılaştırın. Canlıya geçiş ayrı onay ve yedek gerektirir.

## Reçete taslakları

Stok → Reçeteler alanında başlangıç tahminleri düzenlenir. Test veritabanında yalnızca düzenlenen ürünler recipeDrafts/v1 altında ürün kimliği ve sürüm numarasıyla saklanır. Kayıt öncesinde test projesi doğrulanır. Kontrol işareti yeni ödeme kayıtlarında otomatik tüketimi etkinleştirir. Mevcut siparişler ve dondurma hesabı korunur. Test verisi yedeği bu dalı da kapsamalıdır. Önceki pakete dönülürse taslaklar silinmez ancak görünmez. Aynı ürün adının değişmesi durumunda kaydı yeniden eşleştirmeden üzerine yazmayın.

## Satıştan tüketim

Kasa ve yönetim panelinde ödenen satırların onaylı reçete miktarları sipariş veya parçalı ödeme belgesinde materialUsage alanına yazılır. Kontrol edilmemiş reçeteler, hazırlama suyu ve top satırları atlanır. Önceden kaydedilen ödemelerde bu alan yoksa eski stok değişmez. Çevrimdışı ödeme anında reçete yüklenmemişse ilk eşitlemedeki tarif kullanılır.

Stok ekranı mevcut satış geçmişi ile alış ve sayım belgelerini kronolojik işler. Aynı ödeme kimliği yalnızca bir kez hesaba katılır. Önce aynı kart kimliği ve birim, gerekirse kg/g veya L/ml kullanılır. Yetersiz kalan miktar stok özetinde gösterilir. Sonraki alışa borç devretmez. Satış silinirse tüketimi hesap dışı kalır. Yeni sayımlar o andaki fiziksel miktarı sabitler. Maliyetlerde hareketli ortalama uygulanır.

Test yedeğinde orders, recipeDrafts ve stockReceipts birlikte korunmalıdır. Geri almak için önceki staging paketine dönülebilir. O paket satış tüketimini göstermez. Sürümler arasında elle yeniden düşüm yapmayın. Canlıya geçiş öncesinde ayrıca mutabakat gerekir.

## Stok kartı bağlantıları

Stok girişinde fişteki adı koruyup ortak kartı seçin veya oluşturun. Son kaydedilen eşleştirme aynı ad için önerilir. Reçetede farklı yazılan malzemeyi kart listesinden seçip miktar ve birimi kontrol edin. Eski kayıtlarda kimlik normalleştirilmiş addan türetilir. Önceden ayrı açılan kartlar birleştirilmez.

Güncelleme öncesinde orders, stockReceipts ve recipeDrafts dallarını birlikte yedekleyin. Eski paket farklı adlara kurulan bağlantıları okuyamaz. Geri dönüşte satışları durdurun, önceki staging paketinde kart adlarıyla reçeteleri ve bakiyeleri karşılaştırın. Yeni satışların üzerine yedek yüklemeyin.

## Reçete kontrolü ve kârlılık

Stok → Reçeteler ekranında renkli sayaçlara dokunarak ürünleri süzün. Aynı ürün hem bekleyen hem eşleşmeyen olabilir. Hazır sayılması için reçete onaylı, maliyet biliniyor ve tek porsiyona yetecek stok bulunuyor olmalıdır. Eşleşmeyen ürünlerde kartı ve birimi kontrol edin.

Hesap, güncel menü fiyatını ve stok kartlarının hareketli ortalama maliyetini kullanır. Yetersiz miktar son bilinen birim maliyetiyle tahmin edilir. Hazırlama suyu hariçtir. Top maliyeti bilinmediğinde veya kart eksikse toplam gösterilmez. Brüt marj, porsiyon kârının menü fiyatına oranıdır. İndirim, işçilik ve genel giderler dahil değildir. Bu tahmin geçmiş satışları değiştirmez. Yeni kayıt alanı yoktur.

## Malzeme listesi

Stok → Malzemeler → Malzeme ekle ile kategori seçin veya yeni kategori yazın. Ad ve birim kaydı, tek başına alış veya gider oluşturmaz. Düzenle ile kategori değiştirilebilir. Hareketi olan malzemelerin birimi korunur. Önceki gider kataloğundan tanınan malzemeler ve eski stok kartları otomatik listelenir. Kategorisi belirlenemeyenleri Diğer altında bulabilirsiniz.

Stok girişi sırasında kategoriden malzeme seçin. Eksik malzemeyi fişi kapatmadan ekleyebilirsiniz. Markalı fişler için Elle yaz / marka seçeneğini kullanın. İlk açılışta önerilen örnek malzemeler stok miktarı taşımaz.

Yedeklere stockMaterials dalını da ekleyin. Bu dal, mevcut kart kimliğiyle ad, kategori ve birim saklar. Önceki pakete dönüldüğünde bağımsız tanımlar görünmez. Eski fiş ve hareketler korunur. Tanımları silmeyin veya eski fişleri yeniden girmeyin.

## Test verilerinin karşılaştırılması

Yalnızca doğrulanmış test hesabında transfer.html üzerinden çalışır. Özel dosya depoya eklenmez. Üretim adresine istek gönderilmez. Dosya özeti ve alan listesi doğrulanır. Telefonun test siparişleri ve ödemeleri eşitlenmeli, diğer test sekmeleri kapatılmalıdır. Aktarım çevrimiçi çalışır. Testteki mevcut işletme kayıtları comparisonBackup altında korunur. Tek koşullu yazımda sürüm çakışması olursa işlem durur. Panel kilidi ve test hesabı korunur. Yazımdan sonra kayıtlar yeniden okunur.

Geri dönüş için aynı aktarım ekranından önceki test kayıtlarına dönün. Kopya üzerindeki çalışmalar comparisonHistory altında saklanır. Cihazın yerel verileri ve tarayıcı oturumu aktarılmaz. İlk kullanımda test cihazına farklı bir ad verin. Stok tanımları, geçmiş harcamaları yeniden stok veya gider saymadan aktif katalogdan gelir.
