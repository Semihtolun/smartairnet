import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Veri ve yöntem — SmartAirNet",
};

export default function About() {
  return (
    <main className="page">
      <header className="page-head">
        <h1>Veri ve yöntem</h1>
        <p>
          SmartAirNet, Türkiye'de trafik yoğunluğu ile hava kirliliği arasındaki ilişkiyi inceleyen
          bir öğrenci araştırma projesidir. Bu sayfa verilerin nereden geldiğini, nasıl işlendiğini
          ve neyi göstermediğini anlatır.
        </p>
      </header>

      <div className="prose">
        <h2>Veri kaynakları</h2>
        <table className="source-table">
          <thead>
            <tr>
              <th>Veri</th>
              <th>Kaynak</th>
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Trafik yoğunluğu</td>
              <td>
                TomTom Traffic API. 81 il merkezinde şehir içinden geçen bir ana cadde, saatte
                bir.
              </td>
              <td><span className="state ok">Güncel</span></td>
            </tr>
            <tr>
              <td>Hava kalitesi, İstanbul</td>
              <td>
                İstanbul Büyükşehir Belediyesi Açık Veri Portalı. Sabit istasyonların resmî saatlik
                ölçümleri (PM10, NO₂, SO₂, O₃, CO).
              </td>
              <td><span className="state ok">Güncel</span></td>
            </tr>
            <tr>
              <td>Hava kalitesi, diğer iller</td>
              <td>
                Çevre, Şehircilik ve İklim Değişikliği Bakanlığı Ulusal Hava Kalitesi İzleme Ağı.
                Canlı ölçümler açık bir veri servisiyle yayınlanmıyor; bu illerde canlı hava değeri
                gösterilmiyor.
              </td>
              <td><span className="state">Canlı yok</span></td>
            </tr>
            <tr>
              <td>Hava kalitesi, geçmiş</td>
              <td>
                Aynı ağın ülke tarafından doğrulanıp Avrupa Çevre Ajansı'na (EEA) raporlanan saatlik
                ölçümleri, 2024–2025.
              </td>
              <td><span className="state ok">Analizde</span></td>
            </tr>
            <tr>
              <td>Meteoroloji</td>
              <td>Open-Meteo. Rüzgâr, sıcaklık, nem, sınır tabakası yüksekliği.</td>
              <td><span className="state partial">Model verisi</span></td>
            </tr>
          </tbody>
        </table>

        <h2>Haritada ne gösteriliyor</h2>
        <p>
          <strong>Hava kalitesi.</strong> Her il için o ildeki resmî izleme istasyonlarının
          medyanı alınır; tek bir arızalı istasyon ilin değerini bozmasın diye ortalama yerine medyan
          kullanılır. Kategori, ulusal Hava Kalitesi İndeksi'nin kesme noktalarına göre en kötü
          durumdaki kirleticiden belirlenir (PM10, NO₂, SO₂, O₃, CO). Güncel ölçümü olmayan iller
          boş halka olarak gösterilir; boşluk model tahminiyle doldurulmaz.
        </p>
        <p>
          <strong>Trafik.</strong> İl merkezindeki ölçüm noktasında anlık hızın, yolun serbest akış
          hızına göre ne kadar düştüğü gösterilir. %0 akıcı trafik, %100 durmuş trafik demektir.
          Haritadaki renkli yol çizgileri ise TomTom'un trafik katmanıdır: her yol, kendi serbest
          akış hızına göre yeşilden (akıcı) kırmızıya (tıkalı) renklenir.
        </p>
        <p>
          <strong>Bir ildeki en yoğun yer.</strong> Seçilen ilin sınırları içindeki ana yolların
          anlık akışı taranır; boş hâlinden belirgin biçimde yavaşlamış yolların en çok toplandığı
          yer işaretlenir. Yalnızca haritada yer göstermek içindir; kaydedilmez ve analize girmez.
        </p>
        <p>
          <strong>Meteoroloji.</strong> Her il merkezinde karışım yüksekliği (kirleticilerin dikey
          olarak dağılabildiği hava katmanı) ve rüzgâr gösterilir. Karışım yüksekliği düşükken
          kirleticiler yere yakın birikir. Haritada tek renkle gösterilir: nokta ne kadar koyuysa
          karışım yüksekliği o kadar düşüktür. Bu bir iyi/kötü kademesi değil, model verisidir ve
          analizde kontrol değişkeni olarak kullanılır.
        </p>
        <p>
          <strong>Rüzgâr izleri.</strong> Haritanın arkasında ve tanıtım sayfasında akan çizgiler
          süsleme değildir: 81 il merkezindeki anlık rüzgâr yönü ve hızından çizilir. Resmî ölçümü olan illerde hava
          kötüleştikçe izler puslu bir tona döner.
        </p>

        <h2>Analiz nasıl yapılıyor</h2>
        <p>
          Kirlilik, trafikten çok rüzgâr ve atmosferin karışma yüksekliğinden etkilenir. Rüzgârsız
          bir günde trafik aynı kalsa da kirlilik yükselir. Bu yüzden trafik ile kirlilik arasındaki
          ham korelasyon yanıltıcı olabilir. Analizde rüzgâr hızı, sıcaklık ve sınır tabakası
          yüksekliğinin etkisi çıkarılarak kısmi korelasyon hesaplanır ve iki sonuç birlikte
          raporlanır.
        </p>

        <h2>Sınırlamalar</h2>
        <ul>
          <li>İzleme istasyonları illere eşit dağılmamıştır; büyükşehirlerde onlarca, bazı illerde bir istasyon vardır.</li>
          <li>Trafik verisi il merkezindeki tek bir noktadan alınır ve ilin tamamını temsil etmez.</li>
          <li>Güvenilirliği düşük trafik ölçümleri haritada gösterilir ama analize katılmaz.</li>
          <li>İstasyonlar illere konumlarına göre eşlenir; il sınırına çok yakın birkaç istasyon komşu ile karışmış olabilir.</li>
          <li>Meteoroloji verisi ölçüm değil, model çıktısıdır ve yalnızca kontrol değişkeni olarak kullanılır.</li>
          <li>Bu site resmî bir uyarı ya da sağlık tavsiyesi kaynağı değildir.</li>
        </ul>

        <h2>Proje</h2>
        <p>
          TÜBİTAK 2209-A Üniversite Öğrencileri Araştırma Projeleri Destekleme Programı kapsamında,
          Karadeniz Teknik Üniversitesi'nde Dr. Öğr. Üyesi Murat Kılınç danışmanlığında
          yürütülmektedir.
        </p>

        <h2>Atıf</h2>
        <p>
          Hava kalitesi: İstanbul Büyükşehir Belediyesi Açık Veri Portalı (
          <a href="https://data.ibb.gov.tr" target="_blank" rel="noopener noreferrer">data.ibb.gov.tr</a>,{" "}
          <a href="https://data.ibb.gov.tr/license" target="_blank" rel="noopener noreferrer">
            İBB Açık Veri Lisansı
          </a>
          ; İBB bu projeyi onaylamış ya da desteklemiş değildir); T.C. Çevre, Şehircilik ve İklim
          Değişikliği Bakanlığı; European Environment Agency. Trafik: TomTom. Meteoroloji: Open-Meteo.
          Harita: OpenFreeMap, © OpenStreetMap katkıcıları; ülke ve il sınırları: Natural Earth.
        </p>
      </div>
    </main>
  );
}
