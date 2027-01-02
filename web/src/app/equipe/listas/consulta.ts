"use server";

import { rede } from "@/lib/pontos/dados";
import { pode } from "@/lib/reserva/equipe";
import { acessoEquipe } from "../acesso";
import { lerLista } from "@/lib/lista-pecas";
import { linhasDoRascunho } from "@/lib/pedido-rascunho";
import type { Saldos } from "@/lib/pontos/regras";

// Lista avulsa, sem venda vinculada. Quem já tem pedido usa o QR de atendimento.
export async function saldoDaLista(codigo: string): Promise<Saldos | null> {
  const conta = await acessoEquipe("/equipe/listas");
  if (conta.tipo !== "ok" || !pode(conta.perfis, "ver") || typeof codigo !== "string") return null;
  const draft = lerLista(codigo);
  if (!draft) return null;
  const { direto, erro, saldos } = await rede();
  if (!direto || erro) return null;
  const consulta: Saldos = {};
  for (const linha of linhasDoRascunho(draft)) {
    const sku = linha.itemId + ":" + linha.tamanho;
    if (saldos[sku] !== undefined) consulta[sku] = saldos[sku];
  }
  return consulta;
}
