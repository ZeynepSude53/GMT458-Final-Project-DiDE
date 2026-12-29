# DiDe: Haritada yalnızca görünen alanın olaylarını yüklemek

**GMT 458 Web GIS, final projesi** · Zeynep Sude · Hacettepe Üniversitesi · Ocak 2027

DiDe (Digital Detectives of Environment), harita üzerinden olay bildirimi yapılan katılımcı bir Web GIS uygulamasıdır (Node.js/Express, PostgreSQL/PostGIS, Leaflet). Bu çalışma, [banbar/GMT458-Final-Project-DiDE](https://github.com/banbar/GMT458-Final-Project-DiDE) reposunun geliştirilmiş bir kopyasıdır (fork).

| | |
|---|---|
| **Canlı site** | https://dide-gmt458-v7bt.onrender.com (15 dakika boş kalınca uyur, ilk açılış yaklaşık 1 dakika sürer) |
| **Docker ile deneme** | `docker compose -f docker-compose.demo.yml up --build`, ardından http://localhost:3002 |
| **Ana sonuç** | Ortalama yanıt süresi 719 ms'den 154 ms'ye, yanıt boyutu 266 KB'tan 53 KB'a indi |
| **DiDe kurulum kılavuzu** | [docs/DiDe_original_README.md](docs/DiDe_original_README.md) (orijinal README) |

Kod ve teknik açıklamalar Claude ile birlikte yazıldı. Problem tanımı, tasarım kararları ve sonuçların yorumu Zeynep Sude'ye aittir.

## İçindekiler

1. [Katkı: görünen alana göre olay yükleme](#1-katkı-görünen-alana-göre-olay-yükleme)
2. [JMeter ile performans ölçümü](#2-jmeter-ile-performans-ölçümü)
3. [Docker imajı](#3-docker-imajı)
4. [Yayın ve HTTPS](#4-yayın-ve-https)
5. [GitHub Actions ile CI/CD](#5-github-actions-ile-cicd)
6. [Yapay zekâ kullanımı](#6-yapay-zekâ-kullanımı)
7. [Pull request](#7-pull-request)
8. [Kaynaklar](#8-kaynaklar)

---

## 1. Katkı: görünen alana göre olay yükleme

### 1.1 Problem

Mevcut problem, `/api/events_all` endpoint'inin, kullanıcının haritada görüntülediği konumdan bağımsız olarak tüm aktif olayları getirmesidir. Örneğin kullanıcı Ankara'yı incelerken İstanbul, İzmir ve diğer şehirlerdeki olayların verileri de gereksiz yere sunucudan istemciye gönderiliyor.

Bu durum şunlara neden olabilir:

- gereksiz veri transferi,
- sunucu yükünün artması,
- haritanın daha geç yüklenmesi,
- istemci tarafında gereksiz kaynak kullanımı,
- veri miktarı arttıkça ölçeklenebilirlik problemleri.

### 1.2 Literatürdeki yeri

> ✍️ **YAZILACAK (Zeynep), Yang ve ark. (2005) [1]:** Makale Web GIS performansını neyin düşürdüğünü söylüyor? Bu, DiDe'deki hangi durumla aynı? (1-2 cümle)

> ✍️ **YAZILACAK (Zeynep), Giuliani ve ark. (2013) [2]:** Makaleye göre bir servisin performansı neden ölçülmeli? Sen bu nedenle ne yaptın? (1-2 cümle)

### 1.3 Tasarım kararları

| Karar | Gerekçe |
|---|---|
| bbox parametresi isteğe bağlıdır | ✍️ **YAZILACAK (Zeynep):** bbox zorunlu olsaydı supervisor'ın olay tablosunda ne eksik kalırdı? |
| İstek, harita hareketi sona erdiğinde gönderilir | ✍️ **YAZILACAK (Zeynep):** İstek hareket sırasında sürekli gönderilseydi ne olurdu? |
| Görünen alan her kenardan %25 geniş istenir | Küçük harita hareketlerinde tekrar API isteği gönderilmesini önler. Biraz daha fazla veri çekilir, ancak istek sıklığı azalır. Sorgulanan alan yaklaşık 2,25 katına çıktığı için %25 bir başlangıç değeridir. |

Başarı ölçüsü: yanıt süresinde ve yanıt boyutunda azalma, saniyedeki istek sayısında artış.

### 1.4 Nasıl çalışıyor?

1. Harita durunca Leaflet'in `moveend` olayı tetiklenir. Görünüm hâlâ yüklenmiş alanın içindeyse yeni istek gitmez ([public/app.js](public/app.js)).
2. Alan dışına çıkıldıysa istemci dört köşe değerini gönderir: `/api/events_all?bbox=batı,güney,doğu,kuzey` (WGS84, derece).
3. Sunucu değerleri doğrular, geçersizse `400` döner. Geçerliyse sorguya şu koşulu ekler ([index.js](index.js)):

```sql
AND o.geom && ST_MakeEnvelope($4, $5, $6, $7, 4326)
```

`ST_MakeEnvelope` dört sayıdan bir dikdörtgen üretir, `&&` ise sınır kutularının kesişip kesişmediğine bakar ve `event.geom` üzerindeki GiST mekânsal indeksini kullanabilir. bbox gönderilmezse yanıt eskisi gibi tüm olayları içerir.

**İndeks her zaman kullanılmıyor.** 10.000 olayla alınan `EXPLAIN (ANALYZE, BUFFERS)` çıktısı:

| Sorgulanan alan | Tarama türü | Gelen satır | Okunan sayfa | Süre |
|---|---|---|---|---|
| Ankara, %25 paylı | Sequential Scan | 2.036 | 534 | 2,362 ms |
| Küçük alan (0,05° × 0,05°) | Bitmap Index Scan (GiST) | 47 | 42 | 0,626 ms |

PostgreSQL'in sorgu planlayıcısı, verilerin %20'sine indeks üzerinden erişmenin maliyetini tüm tabloyu sıralı olarak taramaktan (Sequential Scan) daha yüksek hesaplamış olabilir. Bu durum indeksin çalışmadığı anlamına gelmez. Daha küçük bir BBox ile daha az olay sorgulandığında indeks kullanımının tercih edilme olasılığı artar.

### 1.5 Sınırlar

- BBox filtrelemesi, kullanıcı haritayı çok geniş bir ölçekte görüntülediğinde ve sorgulanan alan olayların büyük bir bölümünü kapsadığında daha az fayda sağlar. Çünkü işlenen ve gönderilen veri miktarı önemli ölçüde azalmaz.
- Giriş yapan uzman, olay tablosu nedeniyle girişte hâlâ tüm olayları indirir.

### 1.6 Ayrı hata düzeltmesi: kümeleme

Ana katkıdan ayrı olarak, haritadaki noktaların kümelenmemesine neden olan hata giderildi. Sayfa MarkerCluster eklentisini sürüm belirtmeden çağırıyor ve bu sayfada çalışmayan 2.0.0 sürümü geliyordu. Eklenti, çalışan 1.5.3 sürümüne sabitlendi ([public/index.html](public/index.html)).

---

## 2. JMeter ile performans ölçümü

### 2.1 Yöntem

- **Veri:** Türkiye'ye dağılmış 10.000 test olayı, 2.000'i Ankara'da ([JMeter/01_test_olaylari_ekle.sql](JMeter/01_test_olaylari_ekle.sql))
- **Yük:** 10 eşzamanlı kullanıcı, 5 saniyelik ramp-up, tarayıcılar gibi gzip'li istek ([JMeter/events_all.jmx](JMeter/events_all.jmx))
- **Karşılaştırma:** "Önce" bbox yok (750 istek), "sonra" %25 paylı Ankara bbox'ı (6.000 istek). Her biri üç geçerli ölçümle tekrarlandı ([JMeter/4-olcum-tekrarli.bat](JMeter/4-olcum-tekrarli.bat)).
- **Ortam:** JMeter 5.6.3, Intel i5-12450H, 15,7 GB RAM. JMeter, uygulama ve veritabanı aynı bilgisayarda çalıştı.

### 2.2 Sonuçlar

Değerler üç ölçümün medyanı, parantez içi en küçük ve en büyük değerdir.

| Ölçü | Önce (bbox yok) | Sonra (bbox, %25 pay) | Değişim |
|---|---|---|---|
| Gelen olay | 10.000 | 2.036 | 4,9 kat az |
| Ortalama yanıt süresi | 719 ms (708 – 1154) | 154 ms (152 – 248) | 4,7 kat kısa |
| P95 yanıt süresi | 896 ms (887 – 1365) | 195 ms (191 – 347) | 4,6 kat kısa |
| Saniyedeki istek | 12,77 (8,16 – 12,94) | 62,01 (39,18 – 62,65) | 4,9 kat fazla |
| Yanıt boyutu (gzip) | 266 KB | 53 KB | 5,0 kat küçük |
| Hatalı istek | 0 | 0 | |

**Önce:**

![JMeter Statistics tablosu, bbox olmadan: 750 istek, ortalama 719 ms, 12,77 istek/sn](images/ss/jmeter-uzun-once-statistics.png)

**Sonra:**

![JMeter Statistics tablosu, bbox ile: 6000 istek, ortalama 154 ms, 62,01 istek/sn](images/ss/jmeter-uzun-sonra-statistics.png)

### 2.3 Yorum

Optimizasyon sonrasında ortalama yanıt süresi 719 ms'den 154 ms'ye düşerken saniyede karşılanan istek sayısı 12,8'den 62'ye yükselmiştir. P95 değerinin 896 ms'den 195 ms'ye düşmesi, yavaş isteklerin de önemli ölçüde iyileştiğini ve sistemin yoğun yük altında daha hızlı yanıt verdiğini gösterir. P95 yanıt süresi yaklaşık %78 azalmıştır.

Olay sayısındaki azalma ile yanıt süresindeki iyileşmenin birbirine yakın olması, performans kazancının önemli bir bölümünün işlenen ve gönderilen veri miktarının azalmasından kaynaklandığını düşündürmektedir.

Testin tek bilgisayarda gerçekleştirilmesi ve işlemciyi yoğun olarak Node.js'in kullanması, darboğazın büyük olasılıkla Node.js katmanında olduğunu düşündürmektedir. Özellikle verilerin işlenmesi ve JSON formatına dönüştürülmesi işlemci yükünü artırmış olabilir. Ancak detaylı profil analizi yapılmadan kesin bir sonuca varılamaz.

### 2.4 Ölçümün sınırları

- Her şey tek bilgisayarda çalıştığı için internet gecikmesi sonuçlara dahil değildir.
- Bir "önce" ölçümünde bilgisayar uykuya geçti ve 10 istek hata verdi. Bu ölçüm sayılmadı, yerine yenisi alındı.
- Uykudan sonra alınan iki ölçüm yaklaşık 1,6 kat yavaştı, nedeni doğrulanmadı. Buna rağmen önce/sonra oranı üç çiftte de yaklaşık 4,7 kaldı.

---

## 3. Docker imajı

Yalnızca [Docker Desktop](https://www.docker.com/products/docker-desktop/) gerekir. Tek komut uygulamayı, PostGIS veritabanını ve örnek verileri başlatır:

```bash
git clone https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE.git
cd GMT458-Final-Project-DiDE
docker compose -f docker-compose.demo.yml up --build
```

Adres: http://localhost:3002 (ilk açılış denenen bilgisayarda 84 saniye sürdü)

| Hesap | Rol | Şifre |
|---|---|---|
| `demo_user` | Olay ekleyebilir | `DideDemo.2026` |
| `demo_supervisor` | Yönetim panelini açar | `DideDemo.2026` |

Şifreler herkese açık olduğundan site yalnızca çalıştığı bilgisayardan açılır.

![Docker ile çalışan DiDe: altı örnek olay Ankara'da tek küme olarak görünüyor](images/ss/docker-demo-harita.png)

- [Dockerfile](Dockerfile) yalnızca uygulamayı paketler (Node.js 24, 378 MB). PostGIS ayrı konteynerde çalışır.
- Uygulama root olmayan kullanıcıyla çalışır, sağlığı `/health` adresinden izlenir.
- İmajda şifre veya `.env` yoktur. Veritabanı şifresi ve anahtarlar ilk açılışta rastgele üretilir.
- Rotalama ve e-posta gönderimi bu denemede kapalıdır.

Durdurma, verileri silme ve port değiştirme: [docker/README.md](docker/README.md)

---

## 4. Yayın ve HTTPS

**Site:** https://dide-gmt458-v7bt.onrender.com

| Parça | Nerede çalışıyor? |
|---|---|
| Uygulama | Render, ücretsiz plan, Frankfurt ([render.yaml](render.yaml)) |
| PostGIS veritabanı | Neon, ücretsiz plan, Frankfurt |
| SSL sertifikası | Render otomatik alır ve yeniler, `http://` istekleri `https://` adresine yönlenir |

Render'ın kendi ücretsiz veritabanı 30 gün sonra kapandığı için veritabanı Neon'da tutuldu. Kurulum adımları: [render/README.md](render/README.md)

![Canlı site HTTPS üzerinden açık, test_user ile giriş yapılmış](images/ss/https-canli-site.png)

### 4.1 HTTPS neden gerekli?

Site HTTP üzerinden yayınlansaydı tarayıcı konum bilgime erişimi engelleyeceği için mevcut konumumu kullanarak olay ekleyemezdim. Bu nedenle DiDe'nin coğrafi veri toplama işlevi için HTTPS kullanılması gereklidir.

### 4.2 Sahada deneme ve konum doğruluğu

Canlı sitede konum izni verilip bulunulan yere "Yol hasarı" türünde bir test olayı eklendi. Mavi daire, tarayıcının bildirdiği doğruluk payını gösterir.

![HTTPS üzerinden alınan canlı konum ve doğruluk dairesi](images/ss/https-canli-konum.png)

![Konumla kaydedilen test olayı, Olay ID 1](images/ss/https-canli-olay.png)

Telefonlar GPS sayesinde genellikle daha hassas konum verdiği için saha çalışmasına daha uygundur. Konum doğruluğu, toplanan verinin kalitesini büyük ölçüde etkiler. Dizüstü bilgisayarla yaptığım denemede doğruluk dairesi hem parkı hem de 1. TBMM Caddesi'ni kapsadı, yani hasarın tam yeri yalnızca konumdan anlaşılmıyordu. Oysa hasar veya çevre kirliliği gibi müdahale gerektiren bir olayın yeri doğru gösterilirse sorun daha kolay giderilir.

### 4.3 Ücretsiz sunucunun sınırları

Ücretsiz sunucunun en çok zorlayacak sınırı, kullanılmadığı süre boyunca uyku moduna geçmesidir (cold start). Sahada veri toplamak isteyen kullanıcı, sunucunun yeniden aktifleşmesini beklemek zorunda kalabilir. Özellikle acil olayların bildirilmesinde ve internet bağlantısının zayıf olduğu bölgelerde bu gecikme, veri toplama sürecini olumsuz etkileyebilir.

Diğer sınırlar: siteden yeni üye kaydı tamamlanamaz (doğrulama e-postası kurulmadı), rotalama kapalıdır, veritabanı 1 GB ile sınırlıdır.

---

## 5. GitHub Actions ile CI/CD

```mermaid
flowchart LR
    A[git push] --> B[API testleri]
    A --> C[Docker imajı]
    B --> D{İkisi de geçti mi?}
    C --> D
    D -- Evet --> E[Render yeni sürümü yayınlar]
    D -- Hayır --> F[Site eski sürümle açık kalır]
```

**Sürekli entegrasyon (CI).** Her push'ta iki iş yan yana çalışır ([.github/workflows/ci.yml](.github/workflows/ci.yml)):

- **API testleri:** Uygulama gerçek bir PostGIS veritabanıyla başlatılır ve 11 test çalışır. Testler bbox filtresini, geçersiz bbox'ı, girişi, olay eklemeyi, Ankara sınırını ve fotoğraf yedeğini sınar ([test/api.test.js](test/api.test.js)).
- **Docker imajı:** İmaj sıfırdan kurulur, ana sayfa ve bbox sorgusu denenir.

**Sürekli yayın (CD).** `render.yaml` içindeki `autoDeployTrigger: checksPass` ayarı sayesinde Render, yayın dalına gönderilen sürümü yalnızca iki iş de başarılıysa yayınlar. Bu yüzden GitHub'da sunucu şifresi saklamak gerekmez.

| Deneme (29 Aralık 2026) | Testler | Yayın |
|---|---|---|
| [Normal push](https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE/actions/runs/52527518802) | ✅ 16:10:12'de bitti | 16:10:16'da başladı, 16:11:03'te tamamlandı |
| [Bir test bilerek bozuldu](https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE/actions/runs/52528329057) | ❌ API testleri başarısız | Başlamadı, site eski sürümle açık kaldı |

![Başarılı ilk GitHub Actions çalıştırması](images/ss/github-actions-ci.png)

![Bilerek bozulan test: API testleri başarısız, yayın yapılmadı](images/ss/github-actions-basarisiz-test.png)

> ✍️ **YAZILACAK (Zeynep):** Bu otomasyon olmasaydı, hatalı bir bbox sorgusu canlı siteye ulaştığında sahadaki kullanıcı ne yaşardı? (1-2 cümle)

---

## 6. Yapay zekâ kullanımı

> ✍️ **YAZILACAK (Zeynep), en fazla 1 sayfa.** Yazının burada mı, ayrı dosyada mı olacağı hocanın cevabına bağlı.
>
> - **Nasıl kullandım?** Claude hangi kodları yazdı, hangi kararları ben verdim?
> - **Ne öğrendim?** Bu projeden önce bilmediğim ve şimdi anlatabildiğim bir kavram hangisi?
> - **Hangi hatalarla karşılaştım, nasıl çözdüm?** Hatayı nasıl fark ettim, nedenini hangi kanıtla buldum?
> - **Promptlarım:** En çok işe yarayan promptlar

---

## 7. Pull request

> ✍️ **EKLENECEK:** Öğrenci numarasıyla başlayan dal ve pull request bağlantısı

---

## 8. Kaynaklar

1. Yang, C., Wong, D. W., Yang, R., Kafatos, M., & Li, Q. (2005). Performance-improving techniques in web-based GIS. *International Journal of Geographical Information Science, 19*(3), 319–342. https://doi.org/10.1080/13658810412331280202
2. Giuliani, G., Dubois, A., & Lacroix, P. (2013). Testing OGC Web Feature and Coverage Service performance: Towards efficient delivery of geospatial data. *Journal of Spatial Information Science, 7*, 1–23. https://doi.org/10.5311/JOSIS.2013.7.112

## Lisans

Orijinal projede olduğu gibi [GNU General Public License v3.0](LICENSE).
