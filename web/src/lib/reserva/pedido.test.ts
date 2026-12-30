import { describe, expect, it } from "vitest";
import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { buildWhatsAppPedidoMessage, calcTotalCents } from "@/lib/pedido-state";
import { operacoes } from "@/lib/pontos/regras";
import { comprasAbertas, creditoDoKit, pedidoDaReserva } from "./pedido";

const tamanhos = { curta: "P", longa: "M", blusa: "G", inferior: "4", calca: "14" } as const;

describe("Kit 2027", () => {
  it.each([
    ["feminino", "short-saia", 6190, 35769],
    ["masculino", "bermuda", 5240, 34819],
  ] as const)("confere preços e crédito do kit %s", (kit, inferior, preco, total) => {
    const { pedido, frete } = pedidoDaReserva("Ana", "EMEB", kit, tamanhos, "casa");
    expect(pedido.lines.map(l => getCatalogItem(l.itemId)?.priceCents))
      .toEqual([4083, 4518, preco, 7180, 9715]);
    expect(pedido.lines.find(l => l.itemId === inferior)?.tamanho).toBe("4");
    expect(pedido.lines[0].qty).toBe(2);
    expect(frete).toBe(0);
    expect(calcTotalCents(pedido.lines)).toBe(total);
    expect(formatBRL(total).replace(/\s/g, " ")).toBe(creditoDoKit(kit));
    const venda = operacoes.pedido.parse({
      aluno: pedido.alunoNome, escola: pedido.escola, itens: JSON.stringify(pedido.lines),
      venda: crypto.randomUUID(), ponto: crypto.randomUUID(),
    });
    expect(venda.total).toBe(total);
    expect(buildWhatsAppPedidoMessage(pedido)).toContain(formatBRL(total));
  });

  it("retira a peça omitida e separa o frete apenas na entrega em casa", () => {
    const parcial = { ...tamanhos, blusa: null, calca: null, inferior: null };
    for (const receber of ["loja", "casa", "ponto"] as const) {
      const { pedido, frete } = pedidoDaReserva("Bia", "EMEB", "feminino", parcial, receber);
      expect(pedido.lines.some(l => l.itemId === "blusa")).toBe(false);
      expect(frete).toBe(receber === "casa" ? 1000 : 0);
      const msg = buildWhatsAppPedidoMessage(pedido, frete);
      expect(msg).toContain(formatBRL(12684 + frete));
      expect(msg.includes("Frete:")).toBe(receber === "casa");
    }
  });

  it("libera a confirmação no início de 15 de janeiro em Jundiaí", () => {
    expect(comprasAbertas(new Date("2027-01-15T02:59:59.999Z"))).toBe(false);
    expect(comprasAbertas(new Date("2027-01-15T03:00:00Z"))).toBe(true);
  });
});
