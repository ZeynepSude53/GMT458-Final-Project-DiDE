# DiDe'yi internette yayınlama (Render + Neon)

*Claude ile birlikte yazıldı.*

Uygulama [Render](https://render.com) üzerinde Docker konteyneri olarak, PostGIS veritabanı [Neon](https://neon.com) üzerinde çalışır. İki hizmetin de ücretsiz planı kart istemez.

## Kurulum

1. **Neon:** Yeni proje aç (PostgreSQL 17, bölge **Frankfurt**). *Connect* penceresindeki `postgresql://...` adresini kopyala. Bu adres şifre içerir, kimseyle paylaşma.
2. **Render:** *New > Blueprint* ile bu GitHub deposunu ve `render.yaml` dosyasının bulunduğu dalı seç.
3. Render üç gizli değer sorar:
   - `DATABASE_URL`: Neon'dan kopyalanan adres
   - `SUPERVISOR_PASSWORD`: `supervisor` hesabının şifresi
   - `TEST_USER_PASSWORD`: `test_user` hesabının şifresi

   Şifreler en az 8 karakter olmalı; bir küçük harf, bir büyük harf ve bir sembol içermeli.
4. *Apply* de. Tablolar, üç olay türü ve iki hesap ilk açılışta kendiliğinden oluşur.

## Bilinmesi gerekenler

- Site 15 dakika ziyaret almazsa uyur; sonraki ilk açılış yaklaşık bir dakika sürer.
- HTTPS sertifikasını Render verir ve yeniler. `http://` ile gelen ziyaretçi `https://` adresine yönlendirilir.
- Ücretsiz sunucunun diski kalıcı değildir. Bu yüzden yüklenen fotoğraf ve videolar veritabanına da yazılır (`upload_backup.js`). Neon'un ücretsiz sınırı 1 GB'tır.
- Şifre değiştirmek için Render'daki değeri değiştirmek yeterlidir; site yeniden başlarken hesaba uygular.
- `APP_SECRET` değiştirilirse kayıtlı e-postalar çözülemez.
- E-posta gönderimi kurulmadığı için siteden yeni üye kaydı tamamlanamaz. Deneyecek kişiler `test_user` hesabını kullanır.
- Rotalama (OSRM) yayında kapalıdır.
