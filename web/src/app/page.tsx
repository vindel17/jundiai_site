import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { HomeHub } from "@/components/home/home-hub";
import { SITE } from "@/lib/constants";
import { lerContadorPublico } from "@/lib/reserva/contador-publico";
import { campanha } from "@/lib/voucher/campanha";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Uniforme escolar em Jundiaí 2027",
  description: `Confira os tamanhos, escolha as peças, consulte sua reserva e saiba como usar o voucher da rede municipal de ${SITE.city}.`,
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const etapa = campanha();
  const total = etapa.fase === "reservas" ? await lerContadorPublico() : 0;

  return (
    <AppShell>
      <HomeHub total={total} etapa={etapa} />
    </AppShell>
  );
}
