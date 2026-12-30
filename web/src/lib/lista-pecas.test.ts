import { describe, expect, it } from "vitest";
import { TAMANHOS } from "@/data/catalogo";
import { codigoDaLista, kitSugerido, lerLista, tamanhosDaLista } from "./lista-pecas";
import { linhasDoRascunho } from "./pedido-rascunho";
import { calcTotalCents, splitLines } from "./pedido-state";
import { pedidoDaReserva } from "./reserva/pedido";

describe("Lista de peças sem dados da família", () => {
  it.each([
    ["masculino", "bermuda", 34819],
    ["feminino", "short-saia", 35769],
  ] as const)("abre o kit %s com quantidades e preços do catálogo", (kit, inferior, valor) => {
    for (const tamanho of TAMANHOS) {
      const draft = kitSugerido(kit, tamanho);
      const itens = linhasDoRascunho(draft);
      expect(draft[inferior].selected).toBe(true);
      expect(itens.reduce((soma, l) => soma + l.qty, 0)).toBe(6);
      expect(calcTotalCents(itens)).toBe(valor);
      const codigo = codigoDaLista(itens);
      expect(codigo).toBeTruthy();
      expect(lerLista(codigo!)).toEqual(draft);
    }
  });

  it("aguarda a escolha do tamanho, sem supor uma grade", () => {
    const draft = kitSugerido("feminino", "");
    expect(Object.values(draft).filter(d => d.selected)).toHaveLength(5);
    expect(linhasDoRascunho(draft)).toEqual([]);
  });

  it("recupera uma seleção parcial da conta sem identificar o aluno ou a reserva", () => {
    const { pedido } = pedidoDaReserva("Exemplo", "EMEB teste", "feminino", {
      curta: "10", longa: null, inferior: "8", calca: "12", blusa: "G",
    }, "loja");
    const codigo = codigoDaLista(pedido.lines);
    expect(codigo).toBe("UJ1-C10X2-S8-P12-AG");
    const lidas = linhasDoRascunho(lerLista(codigo!)!);
    expect(tamanhosDaLista("feminino", lerLista(codigo!)!)).toEqual({
      curta: "10", longa: null, inferior: "8", calca: "12", blusa: "G",
    });
    expect(lidas).toHaveLength(4);
    expect(calcTotalCents(lidas)).toBe(calcTotalCents(pedido.lines));
    const ordem = (linhas: typeof lidas) => splitLines(linhas).comprando.map(l => l.itemId);
    expect(ordem(lidas)).toEqual(ordem(pedido.lines));
    expect(codigoDaLista(pedido.lines)).toBe(codigo);
    expect(lidas.some(l => l.itemId === "camiseta-manga-longa")).toBe(false);
  });

  it.each(["UJ1-S10", "UJ1-A8-B8-S8", "UJ1-C8", "UJ1-C8X2-P16", "UJ1-A8X2"])(
    "preserva a revisão original se a lista %s não cabe no kit com bermuda", codigo => {
      const itens = lerLista(codigo)!;
      expect(itens).toBeDefined();
      expect(tamanhosDaLista("masculino", itens)).toBeUndefined();
      expect(itens).toEqual(lerLista(codigo));
    },
  );

  it("reabre o kit completo e rejeita a seleção sem medidas", () => {
    expect(tamanhosDaLista("masculino", kitSugerido("masculino", "P"))).toEqual({
      curta: "P", longa: "P", inferior: "P", calca: "P", blusa: "P",
    });
    expect(tamanhosDaLista("masculino", kitSugerido("masculino", ""))).toBeUndefined();
  });

  it("lê uma nova lista sem herdar peças da anterior nem tocar no carrinho", () => {
    const primeira = lerLista("UJ1-A8-B10-C8X2")!;
    const segunda = lerLista("UJ1-L12")!;
    expect(linhasDoRascunho(segunda)).toMatchObject([{ itemId: "camiseta-manga-longa", tamanho: "12", qty: 1 }]);
    expect(linhasDoRascunho(primeira)).toHaveLength(3);
  });

  it("preserva alterações, avulsos e tamanhos mistos sem enviar preço ou identificação", () => {
    const draft = kitSugerido("masculino", "8");
    draft.blusa.tamanho = "G";
    draft.bermuda = { selected: false, tamanho: "", qty: 1 };
    draft.calca.qty = 20;
    const itens = linhasDoRascunho(draft).map(l => ({ ...l, nome: "Exemplo", preco: 1 }));
    const codigo = codigoDaLista(itens);
    expect(codigo).toBe("UJ1-C8X2-L8-AG-P8X20");
    expect(lerLista(" uj1-c8x2-l8-ag-p8x20 ")).toEqual(draft);
  });

  it.each(["", "UJ1", "UJ1-", "UJ2-A8", "UJ1-A8X0", "UJ1-A8X21", "UJ1-A20",
    "UJ1-B8-B10", "UJ1-T8", "UJ1-A8-1.00", "UJ1-X8", "UJ1-B8-A8:", "https://example.org/"])(
    "recusa o código inteiro quando um trecho é inválido (%s)", (valor) => {
      expect(lerLista(valor)).toBeUndefined();
    },
  );

  it("não gera código parcial para lista impossível de reabrir", () => {
    const blusa = { itemId: "blusa", tamanho: "G", qty: 1 } as const;
    expect(codigoDaLista([])).toBeNull();
    expect(codigoDaLista([blusa, blusa])).toBeNull();
    expect(codigoDaLista([{ ...blusa, qty: 21 }])).toBeNull();
    expect(codigoDaLista([{ ...blusa, itemId: "outro" }])).toBeNull();
  });
});
