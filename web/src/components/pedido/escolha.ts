import { getCatalogItem } from "@/data/catalogo";
import { draftVazio, type DraftMap, type Rascunho } from "@/lib/pedido-rascunho";
import { lerSelecao } from "@/lib/pontos/carrinho";
import type { Saldos } from "@/lib/pontos/regras";

type Parametros = { local?: string; itens?: string; peca?: string; receber?: string };

/** Um link nunca escolhe aluno, confirma compra, bloqueia estoque ou fixa preço. */
export function escolhaDoLink({ itens, peca, local, receber }: Parametros, pontoAtivo?: string) {
  if (local !== undefined && (!pontoAtivo || local !== pontoAtivo)) return;
  if (itens !== undefined && peca !== undefined) return;
  const draft = itens !== undefined ? lerSelecao(itens) : draftVazio();
  if (!draft) return;
  if (peca !== undefined) {
    if (!getCatalogItem(peca)) return;
    draft[peca].selected = true;
  }
  if (!itens && !peca) return;
  const delivery: Rascunho["delivery"] = pontoAtivo ? "retirada" : receber === "casa" ? "entrega" : "loja";
  return { draft, delivery, ponto: pontoAtivo, alunoNome: "", escola: "" };
}

/** Prévia de uma compra parcial. Aplicar ao rascunho só após escolha da família. */
export function ajusteDeEstoque(draft: DraftMap, saldos: Saldos) {
  const ajustado = { ...draft };
  const mudancas: string[] = [];
  let quantidade = 0;
  let incerto = false;
  for (const [id, linha] of Object.entries(draft)) {
    if (!linha.selected || !linha.tamanho) continue;
    const saldo = saldos[id + ":" + linha.tamanho];
    if (saldo === undefined) {
      incerto = true;
      continue;
    }
    quantidade += Math.min(linha.qty, saldo);
    if (saldo >= linha.qty) continue;
    const nome = getCatalogItem(id)?.name;
    mudancas.push(`${nome} · tam. ${linha.tamanho} · ${saldo ? `de ${linha.qty} para ${saldo}` : "retirar da lista"}`);
    ajustado[id] = saldo > 0
      ? { ...linha, qty: saldo }
      : { selected: false, qty: 1, tamanho: "" };
  }
  return { ajustado, mudancas, quantidade, incerto };
}
