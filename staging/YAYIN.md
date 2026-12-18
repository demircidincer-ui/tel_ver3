# Aşina TEST yayını

İlk kurulumda Google Cloud Shell'de asina-pos-test projesini seç. Depoda staging dalına geçip `bash yetki` çalıştır. Bu adım Google IAM, IAM Credentials ve STS servislerini etkinleştirir. Ücretli plana geçmez. asina-gh-test havuzu ve asina-hosting hesabı sadece bu iş için ayrılmalıdır. Başka kimlik sağlayıcıları ekleme.

GitHub, yalnızca bu deponun staging dalındaki asina-test.yml push çalışmasında kısa süreli Google kimliği alabilir. Bu hesaba sadece test projesinde Firebase Hosting yöneticisi rolü verilir. Anahtar dosyası oluşturulmaz. Yeni bir dal oluşturmak yayın başlatmaz.

Her geliştirmeyi ayrı dalda incele. Kontroller geçince seçilen değişikliği staging dalına aktar. staging dalına yazma yetkisi test sitesini değiştirme yetkisi verir. Otomatik testler başarılı olunca Hosting güncellenir. Firebase kuralları ve canlı yayın bu akışın dışındadır. Ana ekran uygulamasını tamamen kapatıp açarak güncellemeyi kontrol et.

Yayın sonrası doğrulama başarısız olursa sürüm yayınlanmış olabilir. Test projesinde Firebase Hosting sürüm geçmişinden önceki sürüme dön ve hatalı değişikliği ayrı bir geri alma commit'i ile düzelt. Acil durdurma için test projesinde `bash yetki kapat` çalıştır. Bu komut yayın rolünü kaldırır.
