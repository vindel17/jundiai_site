import { escolhaDoLink } from "@/components/pedido/escolha";
import { rede } from "@/lib/pontos/dados";
import { comprasAbertas } from "@/lib/reserva/pedido";
import type { Metadata } from "next";
import { Suspense } from "react";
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
  description: `Monte o uniforme escolar da rede municipal de ${SITE.city}. Escolha as peças e os tamanhos, confira o valor e guarde sua lista.`,
  alternates: { canonical: "/comprar" },
};

async function AvaliacoesDoCatalogo() {
  const [avaliacoes, resumos] = await Promise.all([
    listarAvaliacoesPublicas(),
    listarResumosAvaliacao(),
  ]);
  const { media, total } = mediaGeral(resumos);
  if (!total && !avaliacoes.length) return null;
  return <ProvaSocial avaliacoes={avaliacoes} resumos={resumos} media={media} total={total} />;
}

export default async function ComprarPage({
  searchParams,
}: {
  searchParams: Promise<{ local?: string; itens?: string; peca?: string; receber?: string }>;
}) {
  const parametros = await searchParams;
  const aberta = comprasAbertas();
  const { pontos, saldos, direto, erro, agora } = aberta ? await rede("familia")
    : { pontos: [], saldos: {}, direto: false, erro: false, agora: null };
  const local = pontos.find((p) => p.id === parametros.local)?.id;
  const selecao = escolhaDoLink(parametros, local);
  return (
    <PedidoFunnel
      consultado={agora === null ? "" : new Date(agora).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}
      selecao={selecao}
      linkInvalido={!selecao && (parametros.itens !== undefined || parametros.peca !== undefined)}
      aberta={aberta}
      falhaEstoque={erro}
      direto={direto}
      saldos={direto || pontos.length ? saldos : {}}
      pontos={pontos}
      local={local}
      provaSocial={
        <Suspense fallback={null}>
          <AvaliacoesDoCatalogo />
        </Suspense>
      }
    />
  );
}
