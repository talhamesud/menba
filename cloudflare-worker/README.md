# Menba — Pixabay Cloudflare Worker Kurulum Rehberi

Bu Worker, Menba'nın GitHub Pages üzerinde çalışan statik arayüzünden **Pixabay API anahtarını tarayıcıya hiç açmadan** güvenli şekilde görsel araması yapmasını ve seçilen görsellerin Menba içine kalıcı olarak indirilmesini sağlar.

---

## 1. Cloudflare Hesabında Worker Oluşturma

1. [Cloudflare Dashboard](https://dash.cloudflare.com/) hesabınıza giriş yapın (ücretsiz hesap yeterlidir; kredi kartı gerekmez).
2. Sol menüden **Workers & Pages** (veya **Compute (Workers) → Workers & Pages**) bölümüne tıklayın.
3. **Create** → **Create Worker** düğmesine basın.
4. Worker için bir ad verin (örneğin `menba-pixabay-proxy`) ve **Deploy** düğmesine basın.
5. Açılan ekranda **Edit code** (veya **Quick Edit**) düğmesine basın.

---

## 2. Worker'ı Ücretsiz Planda Yayımlama

1. Editördeki örnek kodu tamamen silin.
2. Bu klasördeki `cloudflare-worker/src/index.js` dosyasının tüm içeriğini kopyalayıp editöre yapıştırın.
3. Sağ üstten **Deploy** (veya **Save and deploy**) düğmesine tıklayın.
4. Ekranda size özel Worker adresi görünecektir, örneğin:
   `https://menba-pixabay-proxy.<kullanici-alt-alani>.workers.dev`
   Bu adresi not edin.

*(İsteğe bağlı CLI yöntemi: Wrangler kullanıyorsanız `cd cloudflare-worker` ardından `npx wrangler deploy` ve `npx wrangler secret put PIXABAY_API_KEY` çalıştırabilirsiniz.)*

---

## 3. `PIXABAY_API_KEY` Secret Değerini Tanımlama

> **Önemli güvenlik kuralı:** Pixabay API anahtarınızı **asla** GitHub deposuna, `.env` dosyalarına, `wrangler.toml` içine veya istemci koduna yazmayın. Yalnızca Cloudflare'ın **Secret** alanına girin.

1. Worker sayfanızda **Settings** sekmesine geçin.
2. **Variables and Secrets** bölümünü açın ve **Add** düğmesine basın.
3. **Type** olarak mutlaka **Secret** seçin (Plaintext seçmeyin).
4. **Variable name** alanına tam olarak şunu yazın:
   `PIXABAY_API_KEY`
5. **Value** alanına [Pixabay API](https://pixabay.com/api/docs/) hesabınızdan aldığınız API anahtarını yapıştırın ve **Deploy / Save** ile kaydedin.

*(İsteğe bağlı: Farklı bir alan adı kullanacaksanız `ALLOWED_ORIGINS` değişkenine ekleyebilirsiniz; varsayılan olarak `https://talhamesud.github.io` ve geliştirme için `localhost` adresleri izinlidir.)*

---

## 4. Worker Adresini Menba Uygulamasına Tanımlama

1. GitHub'da **`talhamesud/menba`** deponuzu açın.
2. **Settings → Secrets and variables → Actions → Variables** sekmesine girin.
3. **New repository variable** düğmesine basın.
4. **Name** alanına şunu yazın:
   `VITE_PIXABAY_WORKER_URL`
5. **Value** alanına 2. adımda aldığınız Worker adresini sonuna `/` koymadan yapıştırın (örnek: `https://menba-pixabay-proxy.ornek.workers.dev`) ve **Add variable** ile kaydedin.
6. **Actions** sekmesinden **Deploy Menba to GitHub Pages** iş akışını yeniden çalıştırın (veya `main` dalına yeni bir commit gönderin).

---

## 5. GitHub Pages Üzerinden Bağlantıyı Test Etme

1. Tarayıcıda doğrudan `https://<worker-adresiniz>.workers.dev/api/stock-images/status` adresini açın.
   `"pixabay": true` görüyorsanız Worker yayında ve `PIXABAY_API_KEY` Secret tanımlıdır.
2. `https://talhamesud.github.io/menba/` adresinden Menba'yı açın.
3. Bir not içinde **Görsel Ekle → Ücretsiz Görsel Ara → Pixabay** sekmesine geçin.
4. Üstte **“Pixabay etkin”** bilgisini göreceksiniz. Bir anahtar kelime arayıp görsel seçtiğinizde görsel Menba'nın yerel IndexedDB deposuna indirilir ve çevrimdışıyken de korunur.

---

## Ücretsiz Plan Sınırları

- **Cloudflare Workers Free Plan**: Günde 100.000 ücretsiz istek, istek başına 10 ms CPU süresi (arama ve görsel aktarımı için fazlasıyla yeterlidir; ücretli plan veya abonelik gerekmez).
- **Pixabay API**: Varsayılan olarak 60 saniyede 100 istek sınırı vardır ve aynı sorguların 24 saat önbelleğe alınması gerekir. Worker bu kurallara otomatik uyar.
- **Not**: Özel alan adı olmadan `*.workers.dev` alt alan adı kullanıldığında Cloudflare'ın kenar önbelleği (`caches.default`) bölge bazlı sınırlı çalışabilir; Worker içindeki sıcak bellek önbelleği yine de aynı sorguları 24 saate kadar tekrarlamayı önler.
