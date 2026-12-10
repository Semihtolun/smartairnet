import Link from "next/link";
import TurkiyeNow from "@/components/TurkiyeNow";
import { getSnapshot, hazeOf, windVectors } from "@/lib/snapshot";
import { locative } from "@/lib/tr";

export const revalidate = 300;

/**
 * Tanıtım sayfası: siteye ilk gelen kişi haritadan önce projenin ne
 * olduğunu, neden yapıldığını ve TÜBİTAK 2209-A ile ilişkisini görür.
 * Harita /harita adresindedir.
 */
export default async function Home() {
  const { snapshot } = await getSnapshot();

  const traffic = snapshot?.traffic ?? [];
  const busiest = traffic
    .filter((t) => t.idx != null && !t.low_conf)
    .sort((a, b) => b.idx! - a.idx!)[0];
  const time = snapshot?.ts
    ? new Date(snapshot.ts).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const caption =
    busiest && time
      ? `${time}: trafik en yoğun ${locative(busiest.name)}, serbest akıştan %${Math.round(busiest.idx! * 100)} yavaş. ` +
        "Her nokta bir il merkezi, çizgiler o anki rüzgâr."
      : "Her nokta bir il merkezi. Trafik verisi şu an alınamadı.";

  return (
    <main className="tanitim">
      <section className="acilis" aria-labelledby="acilis-baslik">
        <div className="acilis-metin">
          <h1 id="acilis-baslik">Trafik, soluduğumuz havayı ne kadar etkiliyor?</h1>
          <div>
            <p>
              SmartAirNet, bu sorunun yanıtını arayan, TÜBİTAK 2209-A destekli bir öğrenci araştırma
              projesi. 81 il merkezinde trafiği her saat ölçüyor, havayla ilişkisini inceliyor ve
              sonuçları herkese açık bir haritada gösteriyoruz.
            </p>
            <div className="acilis-dugmeler">
              <Link href="/harita" className="button">Haritayı aç</Link>
              <a href="#proje" className="button button-clear">Projeyi tanıyın</a>
            </div>
          </div>
        </div>
        <TurkiyeNow
          traffic={traffic}
          winds={snapshot ? windVectors(snapshot) : []}
          haze={snapshot ? hazeOf(snapshot) : 0.3}
          caption={caption}
        />
      </section>

      <section id="proje" className="bolum bolum-ikili" aria-labelledby="neden-baslik">
        <h2 id="neden-baslik">Neden bu projeyi yapıyoruz?</h2>
        <div className="bolum-metin">
          <p>
            Trafik yoğunluğu ile hava kirliliği çoğu zaman ayrı yerlerde, ayrı verilerle izleniyor.
            İkisini bir arada, kolay anlaşılır biçimde gösteren bir kaynak bulmak zor.
          </p>
          <p>
            Aradaki ilişkiyi ölçmek de göründüğü kadar basit değil. Rüzgârsız bir günde, trafik hiç
            değişmese bile hava kirlenir. İki sayıyı yan yana koymak bu yüzden yanıltır; önce
            rüzgârın ve havanın payını ayırmak gerekir. Bu projede yapmaya çalıştığımız şey bu.
          </p>
        </div>
      </section>

      <section className="bolum" aria-labelledby="nasil-baslik">
        <h2 id="nasil-baslik">Nasıl çalışıyor?</h2>
        <ol className="adimlar">
          <li>
            <h3>Topluyoruz</h3>
            <p>
              81 il merkezinde, şehir içinden geçen bir ana caddenin anlık hızını saatte bir
              kaydediyoruz. Aynı saatin rüzgârını, sıcaklığını ve karışım yüksekliğini de alıyoruz.
            </p>
          </li>
          <li>
            <h3>Ayırıyoruz</h3>
            <p>
              Rüzgârın, sıcaklığın ve karışım yüksekliğinin kirliliğe etkisini istatistikle
              çıkarıyoruz. Geriye trafik ile kirlilik arasındaki asıl ilişki kalıyor.
            </p>
          </li>
          <li>
            <h3>Gösteriyoruz</h3>
            <p>
              Harita anlık durumu, il grafikleri son günleri gösteriyor. Ölçümü olmayan yeri boş
              bırakıyoruz; tahminle doldurmuyoruz.
            </p>
          </li>
        </ol>
        <p className="bolum-not">
          Hava kalitesinin canlı resmî ölçümleri henüz haritada yok. Bu veriye erişmek için Çevre,
          Şehircilik ve İklim Değişikliği Bakanlığı'na başvuru hazırlıyoruz.{" "}
          <Link href="/hakkinda">Veri ve yöntemin ayrıntıları</Link>
        </p>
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
        <h2 id="kapanis-baslik">Şehrinizde trafik şu an nasıl?</h2>
        <Link href="/harita" className="button">Haritada bakın</Link>
        <p className="bolum-not">
          Sitedeki içerik proje ekibine aittir; TÜBİTAK'ın ya da üniversitenin resmî görüşü değildir.
        </p>
      </section>
    </main>
  );
}
