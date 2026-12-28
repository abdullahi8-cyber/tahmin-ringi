# Tahmin Ringi
Telefondan, 10 kişiye kadar oynanan spor sayıları tahmin oyunu. Oynamak için gereken tek dosya `index.html`.

## Yayına alma
`index.html` dosyasını herhangi bir statik barındırmaya (GitHub Pages, Netlify, Cloudflare Pages) koy ve adresi arkadaşlarınla paylaş. Sunucu kurmak gerekmez.

## Nasıl çalışır
- Odayı kuranın telefonu oyunu yönetir. Bağlantısı koparsa başka bir oyuncu yönetimi devralabilir.
- Telefonlar herkese açık ücretsiz MQTT sunucuları (EMQX, HiveMQ, Mosquitto) üzerinden haberleşir. Buradan sadece takma ad ve tahminler geçer; gizli değildir, takma ad kullanın.
- Soru eklemek için `src/questions.js` dosyasını düzenle, sonra `node build.mjs` çalıştır.
