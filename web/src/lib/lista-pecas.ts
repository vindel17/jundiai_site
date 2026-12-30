import { TAMANHOS, type Tamanho } from "@/data/catalogo";
import { draftVazio, QTD_MAX, type DraftMap } from "./pedido-rascunho";
import { eTamanhoKit, pecasDoKit, type KitGenero, type TamanhosKit } from "./reserva/kit";
import type { PedidoLine } from "./pedido-state";

/** As letras identificam apenas produtos. Não dependem da ordem da vitrine. */
const PRODUTOS = new Map([
  ["C", "camiseta-manga-curta"],
  ["L", "camiseta-manga-longa"],
  ["A", "blusa"],
  ["P", "calca"],
  ["B", "bermuda"],
  ["S", "short-saia"],
]);

export function kitSugerido(kit: KitGenero, tamanho: Tamanho | "") {
  const draft = draftVazio();
  for (const { catalogoId, quantidade } of pecasDoKit(kit)) {
    draft[catalogoId] = { selected: true, tamanho, qty: quantidade };
  }
  return draft;
}

/** Reabre apenas o que a revisão da reserva consegue representar, sem descartar peças. */
export function tamanhosDaLista(kit: KitGenero, itens: DraftMap): TamanhosKit | undefined {
  const permitidas = pecasDoKit(kit);
  const selecao = Object.entries(itens).filter(([, linha]) => linha.selected);
  if (!selecao.length) return;
  const tamanhos: TamanhosKit = { curta: null, longa: null, inferior: null, calca: null, blusa: null };
  for (const [id, linha] of selecao) {
    const peca = permitidas.find(p => p.catalogoId === id);
    if (!peca || linha.qty !== peca.quantidade || !eTamanhoKit(linha.tamanho)) return;
    tamanhos[peca.chave] = linha.tamanho;
  }
  return tamanhos;
}

/** Lista portátil, sem identidade, valores, reserva, autorização ou informação de estoque. */
export function codigoDaLista(linhas: PedidoLine[]) {
  if (!linhas.length) return null;
  const partes = ["UJ1"];
  const usadas = new Set<string>();
  for (const { itemId, tamanho, qty } of linhas) {
    const letra = Array.from(PRODUTOS).find(([, id]) => id === itemId)?.[0];
    if (!letra || usadas.has(letra) || !TAMANHOS.includes(tamanho) ||
        !Number.isInteger(qty) || qty < 1 || qty > QTD_MAX) return null;
    usadas.add(letra);
    partes.push(letra + tamanho + (qty > 1 ? "X" + qty : ""));
  }
  return partes.join("-");
}

/** A conferência usa os dados atuais do catálogo, mesmo em listas antigas. */
export function lerLista(valor: string): DraftMap | undefined {
  if (valor.length > 64) return;
  const [versao, ...itens] = valor.trim().toUpperCase().split("-");
  if (versao !== "UJ1" || !itens.length || itens.length > PRODUTOS.size) return;
  const draft = draftVazio();
  for (const item of itens) {
    const partes = /^([A-Z])([0-9]{1,2}|[A-Z])(?:X([1-9][0-9]?))?$/.exec(item);
    if (!partes) return;
    const id = PRODUTOS.get(partes[1]);
    const tamanho = TAMANHOS.find(t => t === partes[2]);
    const qty = Number(partes[3] ?? 1);
    if (!id || !draft[id] || draft[id].selected || !tamanho || qty > QTD_MAX) return;
    draft[id] = { selected: true, tamanho, qty };
  }
  return draft;
}
