import Link from "next/link";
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
    <main>
      <header className="site-header">
        <div>
          <h1>{current.name}</h1>
          <p className="tagline">Trafik yoğunluğu ve hava kalitesinin zaman içindeki değişimi</p>
        </div>
        <Link href="/" className="back-link">
          ← Haritaya dön
        </Link>
      </header>
      <HistoryCharts provinces={list} initialPlate={n} />
    </main>
  );
}
