import Link from "next/link";
import HavaGunu from "@/components/HavaGunu";
import TurkiyeNow from "@/components/TurkiyeNow";
import { ortanca } from "@/lib/karisim";
import { getKarisimGunu, getSnapshot, hazeOf, windVectors } from "@/lib/snapshot";

export const revalidate = 300;

/** Grafiğin anlamlı olması için gereken en az saatlik kayıt. */
const EN_AZ_SAAT = 12;

/**
 * Tanıtım sayfası: siteye ilk gelen kişi haritadan önce projenin ne
 * olduğunu ve TÜBİTAK 2209-A ile ilişkisini görür. Odak HAVA; trafik,
 * havayı etkileyen nedenlerden biri olarak anlatılır. Harita /harita'da.
 */
export default async function Home() {
  const [{ snapshot }, gun] = await Promise.all([getSnapshot(), getKarisimGunu()]);

  const weather = snapshot?.weather ?? [];
  const blh = weather.map((w) => w.boundary_layer_height).filter((v): v is number => v != null);
  const ts = snapshot?.updated?.weather ?? snapshot?.ts;
  const time = ts
    ? new Date(ts).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const caption =
    blh.length && time
      ? `${time}: illerin yarısında hava yerden en çok ${Math.round(ortanca(blh)).toLocaleString("tr-TR")} metreye ` +
        "kadar karışabiliyor. Bu tabaka alçaldıkça kirlilik yere yakın birikir. Çizgiler o anki rüzgâr. " +
        "Hava modeli: Open-Meteo."
      : "Türkiye'nin havası. Hava verisi şu an alınamadı.";

  return (
    <main className="tanitim">
      <section className="acilis" aria-labelledby="acilis-baslik">
        <div className="acilis-metin">
          <h1 id="acilis-baslik">Soluduğumuz havayı ne kirletiyor?</h1>
          <div>
            <p>
              SmartAirNet, Türkiye'nin 81 ilinde havanın neden kirlendiğini araştıran, TÜBİTAK 2209-A
              destekli bir öğrenci projesi. Rüzgârın, durgun havanın ve trafiğin payını birbirinden
              ayırmaya çalışıyoruz.
            </p>
            <div className="acilis-dugmeler">
              <Link href="/harita" className="button">Havayı haritada gör</Link>
              <a href="#proje" className="button button-clear">Projeyi tanıyın</a>
            </div>
          </div>
        </div>
        <TurkiyeNow
          weather={weather}
          winds={snapshot ? windVectors(snapshot) : []}
          haze={snapshot ? hazeOf(snapshot) : 0.3}
          caption={caption}
        />
      </section>

      <section id="proje" className="bolum" aria-labelledby="neden-baslik">
        <div className="bolum-ikili">
          <h2 id="neden-baslik">Aynı şehrin havası neden bir gün temiz, ertesi gün kirli?</h2>
          <div className="bolum-metin">
            <p>
              Çünkü havayı yalnızca ona karışan duman ve egzoz belirlemez; havanın bunları ne kadar
              dağıtabildiği de belirler. Rüzgârlı bir günde kirlilik dağılıp gider. Durgun ve soğuk
              bir günde ise yere yakın, ince bir tabakada sıkışır. Bu tabaka gün içinde de değişir:
              gece alçalır, güneş yeri ısıttıkça yükselir.
            </p>
            <p>
              Kirliliğin asıl nedenini bulmak için önce havanın kendi etkisini hesaba katmak gerekir.
              Bu projede yapmaya çalıştığımız şey bu.
            </p>
          </div>
        </div>

        {gun.length >= EN_AZ_SAAT && (
          <figure className="grafik">
            <figcaption>
              <strong>Kirli hava yerden kaç metreye kadar dağılabildi?</strong>
              <span>Son 24 saat, 81 ilin ortanca değeri. Hava modeli: Open-Meteo.</span>
            </figcaption>
            <HavaGunu data={gun} />
          </figure>
        )}
      </section>

      <section className="bolum" aria-labelledby="neye-baslik">
        <h2 id="neye-baslik">Neye bakıyoruz?</h2>
        <ul className="adimlar">
          <li>
            <h3>Havadaki kirlilik</h3>
            <p>
              İnce toz (PM10 ve PM2.5), azot dioksit, kükürt dioksit ve ozon. Bakanlık
              istasyonlarının doğrulanmış ölçümlerini kullanıyoruz.
            </p>
          </li>
          <li>
            <h3>Havanın hareketi</h3>
            <p>
              Rüzgâr, sıcaklık ve havanın karışabildiği yükseklik. 81 il için her saat kaydediyoruz;
              kirliliğin kalıp kalmayacağını çoğu zaman bunlar belirliyor.
            </p>
          </li>
          <li>
            <h3>Havayı kirletenler</h3>
            <p>
              İlk olarak trafiği inceliyoruz. 81 il merkezinde akışı saat başı ölçüyor, havanın kendi
              etkisini çıkardıktan sonra trafiğin payını arıyoruz.
            </p>
          </li>
        </ul>
      </section>

      <section className="bolum bolum-ikili" aria-labelledby="olcum-baslik">
        <div>
          <p className="buyuk-rakam">15,7 milyon</p>
          <p className="buyuk-rakam-ad">doğrulanmış saatlik hava ölçümü, 2024–2025</p>
        </div>
        <div className="bolum-metin">
          <h2 id="olcum-baslik">Kirlilikte yalnızca ölçüme güveniyoruz</h2>
          <p>
            Analiz için Türkiye'nin resmî izleme istasyonlarının iki yıllık ölçümlerini topladık.
            Hava kalitesi ölçümü olmayan bir şehri boş bırakıyoruz; tahminle doldurmuyoruz.
          </p>
          <p>
            Canlı resmî ölçümler henüz haritada yok. Bu veriye erişmek için Çevre, Şehircilik ve İklim
            Değişikliği Bakanlığı'na başvuru hazırlıyoruz.{" "}
            <Link href="/hakkinda">Veri ve yöntemin ayrıntıları</Link>
          </p>
        </div>
      </section>

      <section className="kusak" aria-labelledby="tubitak-baslik">
        <div className="bolum bolum-ikili">
          <div>
            <h2 id="tubitak-baslik">TÜBİTAK 2209-A projesi</h2>
            <p className="kusak-giris">
              SmartAirNet, TÜBİTAK'ın üniversite öğrencilerinin araştırmalarını destekleyen 2209-A
              programı tarafından destekleniyor ve Karadeniz Teknik Üniversitesi'nde yürütülüyor.
              Hedefimiz, bulguları bilimsel bir makaleye dönüştürmek.
            </p>
          </div>
          <dl className="kunye">
            <div>
              <dt>Proje</dt>
              <dd>SmartAirNet: Web Tabanlı Hava Kirliliği ve Trafik Yoğunluğu Bilgi Sistemi</dd>
            </div>
            <div>
              <dt>Program</dt>
              <dd>TÜBİTAK 2209-A Üniversite Öğrencileri Araştırma Projeleri Destekleme Programı</dd>
            </div>
            <div>
              <dt>Üniversite</dt>
              <dd>Karadeniz Teknik Üniversitesi</dd>
            </div>
            <div>
              <dt>Yürütücü</dt>
              <dd>Semih Tolun</dd>
            </div>
            <div>
              <dt>Ekip</dt>
              <dd>Emirhan Şahbudak, Furkan İşli</dd>
            </div>
            <div>
              <dt>Danışman</dt>
              <dd>Dr. Öğr. Üyesi Murat Kılınç</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="bolum kapanis" aria-labelledby="kapanis-baslik">
        <h2 id="kapanis-baslik">Şehrinizde hava şu an ne kadar hareketli?</h2>
        <Link href="/harita" className="button">Haritada bakın</Link>
        <p className="bolum-not">
          Sitedeki içerik proje ekibine aittir; TÜBİTAK'ın ya da üniversitenin resmî görüşü değildir.
        </p>
      </section>
    </main>
  );
}
