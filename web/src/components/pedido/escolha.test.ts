import { describe, expect, it } from "vitest";
import { formatBRL } from "@/data/catalogo";
import { lerLista } from "@/lib/lista-pecas";
import { linhasDoRascunho, pedidoDoRascunho, rascunhoVazio } from "@/lib/pedido-rascunho";
import { buildWhatsAppPedidoMessage, calcTotalCents } from "@/lib/pedido-state";
import { ajusteDeEstoque, escolhaDoLink } from "./escolha";

describe("Da conversa à escolha no site", () => {
  it("abre uma peça sem presumir tamanho, reserva ou identificação", () => {
    const nova = escolhaDoLink({ peca: "bermuda" })!;
    expect(nova.draft.bermuda).toEqual({ selected: true, tamanho: "", qty: 1 });
    expect(nova.delivery).toBe("loja");
    expect(rascunhoVazio().delivery).toBe("loja");
    expect(linhasDoRascunho(nova.draft)).toEqual([]);
  });

  it("retoma itens sem parceiro e envia uma lista legível sem dados do aluno", () => {
    const nova = escolhaDoLink({ itens: "bermuda:8:1,blusa:10:2" })!;
    expect(nova).toMatchObject({ alunoNome: "", escola: "", delivery: "loja" });
    const pedido = pedidoDoRascunho({ ...nova, alunoNome: "Aluno Exemplo", escola: "EMEB Teste" }, true);
    const msg = buildWhatsAppPedidoMessage(pedido);
    expect(msg).toContain("Recebimento: Retirada na loja");
    expect(msg).toContain(formatBRL(24670));
    expect(msg).not.toMatch(/Aluno|EMEB|Escola|Exemplo/);
    const codigo = msg.match(/Lista: (UJ1-\S+)/)?.[1];
    expect(lerLista(codigo!)).toEqual(nova.draft);
  });

  it("preserva a entrega explícita e o parceiro validado", () => {
    const itens = "blusa:16:1";
    expect(escolhaDoLink({ itens, receber: "casa" })?.delivery).toBe("entrega");
    expect(escolhaDoLink({ itens, local: "abc" }, "abc")).toMatchObject({ delivery: "retirada", ponto: "abc" });
    expect(escolhaDoLink({ itens, local: "inativo" })).toBeUndefined();
  });

  it.each([
    { peca: "desconhecida" }, { peca: "calca", itens: "calca:4:1" }, { itens: "blusa:10:21" },
    { itens: "bermuda:8:1,bermuda:10:1" }, { itens: "calca:17:2" }, { itens: "calca:8:1:100" },
  ])("recusa o link inteiro em caso de seleção inválida %o", parametros => {
    expect(escolhaDoLink(parametros)).toBeUndefined();
  });
});

describe("Prévia de ajuste ao estoque", () => {
  const { draft } = escolhaDoLink({ itens: "bermuda:8:2,blusa:10:2,calca:16:1" })!;
  it("sugere reduzir ou remover apenas o necessário sem alterar a escolha original", () => {
    const ajuste = ajusteDeEstoque(draft, { "bermuda:8": 1, "blusa:10": 0, "blusa:12": 5, "calca:16": 10 });
    expect(ajuste.quantidade).toBe(2);
    expect(ajuste.mudancas).toHaveLength(2);
    expect(ajuste.ajustado.bermuda.qty).toBe(1);
    expect(ajuste.ajustado.blusa.selected).toBe(false);
    expect(ajuste.ajustado.calca).toEqual(draft.calca);
    expect(calcTotalCents(linhasDoRascunho(ajuste.ajustado, true))).toBe(12420);
    expect(draft.bermuda.qty).toBe(2);
    expect(draft.blusa.selected).toBe(true);
  });

  it("distingue falta total de uma lista que cabe no saldo", () => {
    const incerta = ajusteDeEstoque(draft, {});
    expect(incerta.quantidade).toBe(0);
    expect(incerta.incerto).toBe(true);
    expect(incerta.ajustado).toEqual(draft);
    const todos = ajusteDeEstoque(draft, { "bermuda:8": 2, "blusa:10": 2, "calca:16": 1 });
    expect(todos.quantidade).toBe(5);
    expect(todos.mudancas).toHaveLength(0);
  });
});
