import { describe, expect, it } from "vitest";
import { campanha } from "./campanha";

describe("Caminho para quem chega sem reserva no horário de Jundiaí", () => {
  it.each([
    ["2027-01-01T02:59:59.999Z", "reservas", "/reserva"],
    ["2027-01-01T03:00:00.000Z", "preparacao", "/comprar"],
    ["2027-01-15T02:59:59.999Z", "preparacao", "/comprar"],
    ["2027-01-15T03:00:00.000Z", "compras", "/comprar"],
  ])("em %s mostra %s", (data, fase, href) => {
    expect(campanha(new Date(data))).toMatchObject({ fase, href });
  });

  it("diferencia a lista da autorização de compra pelo aplicativo", () => {
    expect(campanha(new Date("2027-01-05")).acao).toBe("Montar minha lista");
    const compras = campanha(new Date("2027-01-16"));
    expect(compras.orientacao).toContain("CIJUN Benefícios");
    expect(compras.orientacao).toContain("loja credenciada");
  });
});
