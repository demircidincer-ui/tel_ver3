# Aşina POS proje talimatları

## Proje hedefleri

- Aşina isimli kafe işletmesinin sipariş, ödeme, stok, gider ve işletme yönetimini sağlamak.
- Gelecekte Pavo ve gerektiğinde diğer POS cihazlarıyla entegre olabilmek.
- Küçük işletme ölçeğine uygun, düşük maliyetli, sade ve sürdürülebilir bir yazılım oluşturmak.
- İşletme sahibinin telefonundan sesli veya yazılı talimatlarla yazılımı geliştirebilmesini sağlamak.

## Genel çalışma kuralları

1. Mevcut çalışan özellikleri koru.
2. Açıkça talep edilmedikçe mevcut görsel tasarımı değiştirme.
3. Gereksiz teknoloji, bağımlılık ve ücretli hizmet ekleme.
4. Büyük çaplı değişiklikler yerine küçük, kontrollü ve geri alınabilir güncellemeler yap.
5. Her değişiklikten önce ilgili kodları ve bağımlılıkları incele.
6. Değişikliklerin mevcut özellikleri bozmadığını otomatik testlerle doğrula.
7. Test sonuçlarını ve yapılan değişiklikleri Türkçe olarak açıkla.
8. Test edemediğin konuları açıkça belirt.
9. Her görev sonunda varsa yeni riskleri ve işletme sahibinin yapması gereken işlemleri bildir.

## GitHub çalışma kuralları

10. GitHub deposu Public olarak kalacaktır.
11. Mevcut GitHub Pages yayın altyapısı korunacaktır.
12. Canlı main dalına doğrudan kod gönderme.
13. Her geliştirme için ayrı bir çalışma dalı kullan.
14. Geliştirmeleri anlamlı commit mesajlarıyla kaydet.
15. Değişiklikleri inceleme ve onay için Pull Request olarak hazırla.
16. İşletme sahibinin açık onayı olmadan canlı sürüme birleştirme veya yayınlama yapma.
17. Her güncellemenin geri alınabilir olmasını sağla.

## Veri güvenliği

18. Canlı Firebase veritabanını test amacıyla kullanma.
19. Canlı işletme verilerini izinsiz değiştirme veya silme.
20. API anahtarlarını, özel erişim bilgilerini ve şifreleri kaynak koduna yazma.
21. Test ve canlı veritabanlarının birbirinden bağımsız olmasını sağla.
22. Veri yapısını değiştiren işlemlerde yedekleme, veri uyumluluğu ve geri dönüş planı hazırla.

## Pavo entegrasyon kuralları

23. POS entegrasyonunu ana uygulamadan bağımsız, modüler bir yapı olarak tasarla.
24. Pavo’ya özel kodları ayrı bir adaptör içerisinde tut.
25. Gelecekte farklı POS markalarının eklenebilmesini mümkün kıl.
26. Fiziksel cihaz olmadan test yapılabilmesi için simülasyon altyapısı oluştur.
27. Çift tahsilat, hatalı ödeme ve bağlantı kesintisi senaryolarını öncelikli olarak değerlendir.
28. Resmi Pavo dokümantasyonu doğrulanmadan API komutları veya protokoller hakkında varsayım yapma.
