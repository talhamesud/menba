import { APP_CONFIG } from '../config/appConfig';
import type { Folder, Note, Reminder, WorkspaceData } from '../types/models';
import { buildExcerpt, htmlToPlainText } from '../utils/formatters';

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysFromNowDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function makeNote(params: {
  id: string;
  title: string;
  folderId: string | null;
  tags: string[];
  isFavorite: boolean;
  contentHtml: string;
  createdHoursAgo: number;
  updatedHoursAgo: number;
}): Note {
  const plainText = htmlToPlainText(params.contentHtml);
  return {
    id: params.id,
    title: params.title,
    folderId: params.folderId,
    tags: params.tags,
    isFavorite: params.isFavorite,
    contentHtml: params.contentHtml,
    plainText,
    excerpt: buildExcerpt(plainText),
    createdAt: hoursAgo(params.createdHoursAgo),
    updatedAt: hoursAgo(params.updatedHoursAgo),
  };
}

export function createSeedWorkspaceData(): WorkspaceData {
  const baseCreated = hoursAgo(240);

  const folders: Folder[] = [
    { id: 'fld_saglik', name: 'Sağlık', parentId: null, order: 0, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_beslenme', name: 'Beslenme', parentId: 'fld_saglik', order: 0, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_fitoterapi', name: 'Fitoterapi', parentId: 'fld_saglik', order: 1, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_arastirmalar', name: 'Araştırmalar', parentId: 'fld_saglik', order: 2, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_tasarim', name: 'Tasarım', parentId: null, order: 1, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_grafik', name: 'Grafik Tasarım', parentId: 'fld_tasarim', order: 0, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_uiux', name: 'UI / UX', parentId: 'fld_tasarim', order: 1, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_kisisel', name: 'Kişisel', parentId: null, order: 2, createdAt: baseCreated, updatedAt: baseCreated },
    { id: 'fld_okuma', name: 'Okuma Listesi', parentId: null, order: 3, createdAt: baseCreated, updatedAt: baseCreated },
  ];

  const notes: Note[] = [
    makeNote({
      id: 'note_akdeniz',
      title: 'Akdeniz Beslenmesi ve Anti-Enflamatuar İlkeler',
      folderId: 'fld_beslenme',
      tags: ['beslenme', 'uzun-yaşam', 'günlük-pratik'],
      isFavorite: true,
      createdHoursAgo: 180,
      updatedHoursAgo: 2,
      contentHtml: `
        <p>Uzun dönemli gözlemsel çalışmalarda Akdeniz tipi beslenmenin temel gücü tek bir mucize besinden değil, <strong>polifenol zenginliği</strong>, sağlıklı yağ asitleri ve düşük glisemik yükün birleşiminden geliyor.</p>
        <h2>Haftalık Temel Denge</h2>
        <ul>
          <li><strong>Soğuk sıkım zeytinyağı:</strong> Ana yağ kaynağı olarak günlük 2–3 yemek kaşığı, çiğ veya düşük ısıda kullanım.</li>
          <li><strong>Fermente gıdalar:</strong> Ev yoğurdu, kefir ve mevsim turşuları ile mikrobiyota çeşitliliğini desteklemek.</li>
          <li><strong>Koyu yeşil yapraklılar:</strong> Roka, ıspanak, semizotu ve taze otların her ana öğünde yer alması.</li>
          <li><strong>Omega-3 kaynakları:</strong> Haftada en az iki kez küçük yağlı balıklar (sardalya, hamsi, uskumru).</li>
        </ul>
        <h2>Haftalık Alışveriş Kontrolü</h2>
        <ul class="atlas-checklist">
          <li data-checked="true"><input type="checkbox" checked /><span class="atlas-check-text">Erken hasat zeytinyağı ve çiğ ceviz stoğunu yenile</span></li>
          <li data-checked="true"><input type="checkbox" checked /><span class="atlas-check-text">Kuru baklagilleri (yeşil mercimek, nohut) önceden ıslat</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Mevsim yeşillikleri ve taze zerdeçal al</span></li>
        </ul>
        <blockquote>“Beslenme bir kısıtlama listesi değil, sürdürülebilir bir ritim kurma pratiğidir.”</blockquote>
      `,
    }),
    makeNote({
      id: 'note_ui_token',
      title: 'Tasarım Sistemlerinde Renk Token Mimarisi',
      folderId: 'fld_uiux',
      tags: ['ui-ux', 'tasarım-sistemi', 'erişilebilirlik'],
      isFavorite: true,
      createdHoursAgo: 150,
      updatedHoursAgo: 5,
      contentHtml: `
        <p>Ölçeklenebilir bir arayüz mimarisinde renkleri ham hex değerleri yerine <strong>anlamsal katmanlar</strong> üzerinden tanımlamak, hem açık/koyu tema geçişini hem de marka güncellemelerini zahmetsiz hale getirir.</p>
        <h2>Üç Katmanlı Token Yapısı</h2>
        <ol>
          <li><strong>İlkel (Primitive) Tokenlar:</strong> Ham palet basamakları ve nötr ton ölçeği.</li>
          <li><strong>Anlamsal (Semantic) Tokenlar:</strong> Yüzey, kenarlık, ana metin, ikincil metin ve vurgu rolleri.</li>
          <li><strong>Bileşen Tokenları:</strong> Yalnızca gerçekten farklılaşan düğme veya giriş alanları için özel eşlemeler.</li>
        </ol>
        <h2>Kontrast ve Okunabilirlik Notları</h2>
        <ul>
          <li>Gövde metinlerinde en az <strong>4.5:1 WCAG AA</strong> kontrast oranını koru.</li>
          <li>Koyu temada saf siyah (#000) yerine hafif sıcak veya soğuk koyu nötr yüzeyler kullan.</li>
          <li>Kart derinliğini ağır gölgeler yerine ince kenarlıklar ve yüzey tonu farkıyla kur.</li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_adaptojen',
      title: 'Adaptojen Bitkiler: Rhodiola ve Melisa Karşılaştırması',
      folderId: 'fld_fitoterapi',
      tags: ['fitoterapi', 'stres-yönetimi', 'araştırma'],
      isFavorite: false,
      createdHoursAgo: 140,
      updatedHoursAgo: 14,
      contentHtml: `
        <p>Bitkisel destekleri değerlendirirken etki mekanizması, standart ekstrakt oranı ve kullanım zamanlaması birlikte ele alınmalıdır.</p>
        <h2>Öne Çıkan Farklar</h2>
        <ul>
          <li><strong>Rhodiola rosea:</strong> Zihinsel yorgunluk ve odaklanma desteği için genellikle sabah saatlerinde tercih edilir; rosavin ve salidrosid oranları önemlidir.</li>
          <li><strong>Melissa officinalis (Oğulotu):</strong> Akşam saatlerinde sakinleşme ve uyku kalitesini desteklemek amacıyla demleme veya ekstrakt formunda kullanılır.</li>
        </ul>
        <h2>Dikkat Edilecek Noktalar</h2>
        <p>Herhangi bir bitkisel takviye protokolü oluşturmadan önce mevcut ilaç etkileşimleri ve kişisel sağlık geçmişi mutlaka uzman görüşüyle doğrulanmalıdır. Güncel monografiler için <a href="https://www.ema.europa.eu" target="_blank" rel="noopener noreferrer">EMA Bitkisel Monografi Arşivi</a> incelenebilir.</p>
      `,
    }),
    makeNote({
      id: 'note_sirkadiyen',
      title: 'Sirkadiyen Ritim ve Sabah Işığı Üzerine Literatür Özeti',
      folderId: 'fld_arastirmalar',
      tags: ['araştırma', 'uyku', 'nörobilim'],
      isFavorite: true,
      createdHoursAgo: 120,
      updatedHoursAgo: 22,
      contentHtml: `
        <p>Sabah uyanmayı takip eden ilk 30–45 dakika içinde doğal gün ışığına maruz kalmak, suprakiazmatik çekirdek üzerinden kortizol uyanış tepkisini dengeler ve akşam melatonin salınımının zamanlamasını belirginleştirir.</p>
        <h2>Özet Bulgular</h2>
        <ul>
          <li>Bulutlu havalarda dahi dış mekan ışık şiddeti (2.000–10.000 lüks), iç mekan aydınlatmasından çok daha etkilidir.</li>
          <li>Akşam 21.00 sonrası parlak tavan ışıklarını kısarak sıcak tonlu düşük aydınlatmaya geçmek uykuya dalma süresini kısaltır.</li>
          <li>Kafein alımını uyku saatinden en az 8–10 saat önce sonlandırmak derin uyku oranını korur.</li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_tipografi',
      title: 'Tipografide Görsel Hiyerarşi ve Oran Sistemleri',
      folderId: 'fld_grafik',
      tags: ['tipografi', 'grafik-tasarım', 'editorial'],
      isFavorite: false,
      createdHoursAgo: 110,
      updatedHoursAgo: 38,
      contentHtml: `
        <p>İyi bir tipografik sistem okuyucuya nereden başlayacağını, nerede duraksayacağını ve hangi bilginin ikincil olduğunu sessizce anlatır.</p>
        <h2>Uygulama Prensipleri</h2>
        <ul>
          <li><strong>Satır uzunluğu:</strong> Uzun okuma metinlerinde 60–75 karakter aralığı göz yorgunluğunu azaltır.</li>
          <li><strong>Yazı tipi eşleştirmesi:</strong> Karakterli bir serif başlık ile sade bir sans-serif gövde dengeli bir editöryal his üretir.</li>
          <li><strong>Tablo rakamları:</strong> Tarih, saat ve istatistiklerde <em>tabular-nums</em> kullanımı dikey hizalamayı temiz tutar.</li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_derin_calisma',
      title: 'Okuma Notları: Derin Çalışma — Cal Newport',
      folderId: 'fld_okuma',
      tags: ['kitap-notları', 'üretkenlik', 'odak'],
      isFavorite: true,
      createdHoursAgo: 95,
      updatedHoursAgo: 46,
      contentHtml: `
        <p>Bilişsel kapasitenin sınırlarını zorlayan, bölünmeden sürdürülen çalışma blokları günümüzde hem daha nadir hem de daha değerli hale geliyor.</p>
        <h2>Kitaptan Çıkarılan Temel Kurallar</h2>
        <ol>
          <li><strong>Ritmik derin çalışma:</strong> Her gün aynı saatte 90 dakikalık kesintisiz üretim bloğu ayır.</li>
          <li><strong>Sığ işleri sınırla:</strong> E-posta, mesaj ve rutin düzenlemeleri belirli saat pencerelerinde topla.</li>
          <li><strong>Kapanış ritüeli:</strong> Günü bitirirken yarının ilk üç adımını yaz ve zihnini işten tamamen ayır.</li>
        </ol>
        <ul class="atlas-checklist">
          <li data-checked="true"><input type="checkbox" checked /><span class="atlas-check-text">Sabah ilk 90 dakikada bildirimleri kapat</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Haftalık sığ iş süresini ölç ve %25 azalt</span></li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_yillik_odak',
      title: 'Kişisel Odak Planı ve Çeyrek Değerlendirmesi',
      folderId: 'fld_kisisel',
      tags: ['planlama', 'kişisel-gelişim', 'üretkenlik'],
      isFavorite: false,
      createdHoursAgo: 80,
      updatedHoursAgo: 62,
      contentHtml: `
        <p>Bu çeyrekte daha fazla proje başlatmak yerine, mevcut üç ana alana derinleşerek istikrarlı ilerleme sağlamayı hedefliyorum.</p>
        <h2>Öncelikli Üç Alan</h2>
        <ul>
          <li><strong>Bilgi arşivi düzeni:</strong> Dağınık notları haftalık gözden geçirmeyle kalıcı özetlere dönüştürmek.</li>
          <li><strong>Fiziksel dayanıklılık:</strong> Haftada üç gün kuvvet antrenmanı ve günlük 8.000 adım.</li>
          <li><strong>Seçici okuma:</strong> Her ay bir derin araştırma kitabı okuyup kendi cümlelerimle özetlemek.</li>
        </ul>
        <h2>Aylık Kontrol Listesi</h2>
        <ul class="atlas-checklist">
          <li data-checked="true"><input type="checkbox" checked /><span class="atlas-check-text">Kütüphane klasör yapısını sadeleştir</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Okuma listesindeki iki kitabı tamamla</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Çalışma alanı yedeğini JSON olarak arşivle</span></li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_okuma_kuyrugu',
      title: '2026 Sonbahar-Kış Okuma Kuyruğu',
      folderId: 'fld_okuma',
      tags: ['kitap-notları', 'planlama'],
      isFavorite: false,
      createdHoursAgo: 70,
      updatedHoursAgo: 90,
      contentHtml: `
        <p>Tasarım felsefesi, bilişsel psikoloji ve doğal sağlık alanlarında sıraya alınan kitaplar:</p>
        <ul class="atlas-checklist">
          <li data-checked="true"><input type="checkbox" checked /><span class="atlas-check-text">Gündelik Şeylerin Tasarımı — Don Norman</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Düşünme Sistemleri — Donella H. Meadows</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Niçin Uyuruz? — Matthew Walker</span></li>
          <li data-checked="false"><input type="checkbox" /><span class="atlas-check-text">Tipografinin Öğeleri — Robert Bringhurst</span></li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_biberiye',
      title: 'Biberiye ve Adaçayı Ekstraktlarının Bilişsel Etkileri',
      folderId: 'fld_fitoterapi',
      tags: ['fitoterapi', 'araştırma'],
      isFavorite: false,
      createdHoursAgo: 60,
      updatedHoursAgo: 120,
      contentHtml: `
        <p>Lamiaceae ailesinden biberiye (<em>Rosmarinus officinalis</em>) ve tıbbi adaçayı (<em>Salvia officinalis</em>), içeriklerindeki rosmarinik asit ve 1,8-sineol bileşenleriyle dikkat ve bellek süreçlerine yönelik küçük ölçekli klinik çalışmalarda incelenmektedir.</p>
        <h2>Not Alınacak Başlıklar</h2>
        <ul>
          <li>Uçucu yağ inhalasyonu ile oral ekstrakt arasındaki etki süresi farkı.</li>
          <li>Demleme sıcaklığının uçucu bileşen kaybına etkisi (kapalı kapta 7–8 dakika).</li>
        </ul>
      `,
    }),
    makeNote({
      id: 'note_bosluk_ritim',
      title: 'Minimalist Arayüzlerde Boşluk ve Ritim Kullanımı',
      folderId: 'fld_uiux',
      tags: ['ui-ux', 'grafik-tasarım'],
      isFavorite: false,
      createdHoursAgo: 50,
      updatedHoursAgo: 145,
      contentHtml: `
        <p>Boşluk eksik bilgi değil, bilginin nefes almasını sağlayan aktif bir tasarım öğesidir. Karmaşık bir bilgi yönetimi aracında kullanıcıyı yormamanın en güvenilir yolu, aynı ekranda yalnızca bir ana odak noktası tutmaktır.</p>
        <h2>Kontrol Kriterleri</h2>
        <ul>
          <li>Dış kapsayıcı boşluğu her zaman iç öğe aralığından büyük veya eşit olmalıdır.</li>
          <li>Kart içinde kart yerleştirmek yerine ince ayırıcı çizgiler ve tipografik ağırlık farkı tercih edilmelidir.</li>
          <li>Meta veriler (tarih, etiket, klasör) kutulara sıkıştırılmak yerine sakin düz metin olarak sunulmalıdır.</li>
        </ul>
      `,
    }),
  ];

  const reminders: Reminder[] = [
    {
      id: 'rem_1',
      title: 'Haftalık not arşivi gözden geçirmesi',
      description: 'Yeni eklenen araştırma notlarını etiketle ve ilgili klasörlere taşı.',
      dueDate: daysFromNowDate(0),
      dueTime: '18:30',
      noteId: 'note_yillik_odak',
      isCompleted: false,
      createdAt: hoursAgo(48),
      updatedAt: hoursAgo(12),
    },
    {
      id: 'rem_2',
      title: 'Tasarım sistemi kontrast kontrolü',
      description: 'Koyu tema kart ve kenarlık oranlarını WCAG AA tablosuyla karşılaştır.',
      dueDate: daysFromNowDate(1),
      dueTime: '10:30',
      noteId: 'note_ui_token',
      isCompleted: false,
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(10),
    },
    {
      id: 'rem_3',
      title: 'Sirkadiyen ritim makale özetini tamamla',
      description: 'Akşam ışığı bölümüne iki yeni kaynak bağlantısı ekle.',
      dueDate: daysFromNowDate(3),
      dueTime: '15:00',
      noteId: 'note_sirkadiyen',
      isCompleted: false,
      createdAt: hoursAgo(24),
      updatedAt: hoursAgo(6),
    },
    {
      id: 'rem_4',
      title: 'Haftalık beslenme alışveriş listesini güncelle',
      description: 'Mevsim yeşillikleri ve zeytinyağı kontrolü.',
      dueDate: daysFromNowDate(-1),
      dueTime: '11:00',
      noteId: 'note_akdeniz',
      isCompleted: true,
      createdAt: hoursAgo(96),
      updatedAt: hoursAgo(20),
    },
  ];

  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    folders,
    notes,
    reminders,
  };
}
