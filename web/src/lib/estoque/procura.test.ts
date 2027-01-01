import { describe, expect, it } from "vitest";
import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { consultas, diaSP, lerProcura, nomeDaProcura, sinais, somarProcura, type Procura } from "./procura";

const item = { itemId: "calca", tamanho: "16", qty: 3 } as const;
const p: Procura = { dia: "2027-01-01", canal: "site", pessoa: "f".repeat(32), sku: "calca:16", qtd: 3, falta: 2 };

describe("procura por tamanho", () => {
  it("atravessa a meia-noite de Brasília e aceita as 60 variações", () => {
    expect(diaSP(new Date("2027-01-02T02:59:59Z"))).toBe("2027-01-01");
    expect(diaSP(new Date("2027-01-02T03:00:00Z"))).toBe("2027-01-02");
    for (const i of CATALOGO) for (const t of TAMANHOS) {
      const linha = { ...p, sku: i.id + ":" + t };
      expect(lerProcura(p.dia, nomeDaProcura(linha))).toEqual(linha);
    }
    expect(lerProcura(p.dia, "verificacao.json")).toBeNull();
  });
  it("ignora saldo, canal ou identidade inventados pelo navegador e quantidades inválidas", () => {
    for (const extra of [{ saldo: 0 }, { canal: "pdv" }, { pessoa: "alguém" }, { qty: 21 }, { qty: 0 },
      { qty: 3.1 }, { tamanho: "X" }, { itemId: "outro" }]) {
      expect(consultas.safeParse([{ ...item, ...extra }]).success).toBe(false);
    }
    expect(consultas.safeParse([item, item]).success).toBe(false);
    expect(consultas.safeParse([item]).success).toBe(true);
  });
  it("distingue sem leitura, sem saldo, parcial e completo", () => {
    expect([null, {} as Record<string, number>, { "calca:16": 0 }, { "calca:16": 1 }, { "calca:16": 4 }]
      .map(s => sinais([item], s)[0].falta)).toEqual([null, null, 3, 2, 0]);
  });
  it("agrupa por dia e variação, sem apagar faltas e sem repetir o canal identificado", () => {
    const eventos: Procura[] = [p, p, { ...p, falta: 0, canal: "whatsapp" },
      { ...p, qtd: 1, falta: 1, canal: "whatsapp" },
      { ...p, dia: "2027-01-02", falta: null }, { ...p, pessoa: "e".repeat(32), canal: "pdv" }];
    expect(somarProcura(eventos)).toEqual([{ sku: p.sku, consultas: 3, pecas: 9, faltaram: 4,
      parcial: 1, zerado: 1, desconhecido: 1 }]);
    expect(somarProcura(eventos, "site")[0]).toMatchObject({ consultas: 2, pecas: 6, faltaram: 2, zerado: 0, desconhecido: 1 });
    expect(somarProcura(eventos, "pdv")[0].consultas).toBe(1);
  });
});
