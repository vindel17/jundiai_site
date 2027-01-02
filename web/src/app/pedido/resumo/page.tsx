import { rede } from "@/lib/pontos/dados";
import type { Metadata } from "next";
import type { User } from "@supabase/supabase-js";
import { atalhosDaConta } from "./atalhos";
import { PedidoResumo } from "./pedido-resumo";
import { codigoDoCookie } from "@/app/conta/indicacao-acoes";
import { SITE } from "@/lib/constants";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Resumo do pedido",
  description: `Confira o resumo do seu pedido de uniforme escolar em ${SITE.city}.`,
  alternates: { canonical: "/pedido/resumo" },
  robots: { index: false, follow: false },
};

export default async function PedidoResumoPage() {
  const convite = Boolean(await codigoDoCookie());
  let conta: User | null = null;
  if (supabaseConfigurado) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    conta = user;
  }
  const antesDoVoucher = !comprasAbertas();
  const { pontos, saldos, direto, erro, fila } = antesDoVoucher
    ? { pontos: [], saldos: {}, direto: false, erro: false, fila: false }
    : await rede("familia");
  const logado = Boolean(conta);
  const atalhos = await atalhosDaConta(conta).catch(() => null);
  return (
    <PedidoResumo
      fila={fila}
      atalhos={atalhos}
      antesDoVoucher={antesDoVoucher}
      venda={crypto.randomUUID()}
      pontos={pontos}
      direto={direto}
      falhaEstoque={erro}
      saldos={direto || pontos.length ? saldos : {}}
      logado={logado}
      convite={convite && !logado}
    />
  );
}
