import { lerSelecao } from "@/lib/pontos/carrinho";
import { rede } from "@/lib/pontos/dados";
import type { Metadata } from "next";
import { PedidoFunnel } from "@/components/pedido/pedido-funnel";
import { ProvaSocial } from "@/components/prova-social/prova-social";
import {
  listarAvaliacoesPublicas,
  listarResumosAvaliacao,
  mediaGeral,
} from "@/lib/avaliacoes";
import { SITE } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Comprar uniforme",
  description: `Monte o pedido do uniforme escolar da rede municipal de ${SITE.city}: escolha as peças, o tamanho e receba em casa.`,
  alternates: { canonical: "/comprar" },
};

export default async function ComprarPage({
  searchParams,
}: {
  searchParams: Promise<{ local?: string; itens?: string }>;
}) {
  const { local, itens } = await searchParams;
  const { pontos, saldos, direto } = await rede();
  const [avaliacoes, resumos] = await Promise.all([
    listarAvaliacoesPublicas(),
    listarResumosAvaliacao(),
  ]);
  const { media, total } = mediaGeral(resumos);

  return (
    <PedidoFunnel
      selecao={lerSelecao(itens)}
      direto={direto}
      saldos={saldos}
      pontos={pontos}
      local={pontos.find((p) => p.id === local)?.id}
      provaSocial={
        <ProvaSocial
          avaliacoes={avaliacoes}
          resumos={resumos}
          media={media}
          total={total}
        />
      }
    />
  );
}
