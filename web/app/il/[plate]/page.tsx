import { notFound } from "next/navigation";
import HistoryCharts from "@/components/HistoryCharts";
import provinces from "@/data/provinces.json";

type Province = { plate: number; name: string };

export default async function ProvincePage({
  params,
}: {
  params: Promise<{ plate: string }>;
}) {
  const { plate } = await params;
  const n = Number(plate);
  const list = (provinces as Province[])
    .map((p) => ({ plate: p.plate, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const current = list.find((p) => p.plate === n);
  if (!current) notFound();

  return (
    <main className="page">
      <header className="page-head">
        <h1>İl grafikleri</h1>
        <p>
          Bir ilin trafik yoğunluğunu ve hava kalitesini aynı zaman ekseninde izleyin. Hava kalitesi
          grafiği yalnızca resmî istasyon ölçümlerini gösterir.
        </p>
      </header>
      <HistoryCharts provinces={list} initialPlate={n} />
    </main>
  );
}
