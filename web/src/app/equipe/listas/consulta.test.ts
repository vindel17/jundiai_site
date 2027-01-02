import { beforeEach, expect, it, vi } from "vitest";
import { saldoDaLista } from "./consulta";

const mocks = vi.hoisted(() => ({ acesso: vi.fn(), rede: vi.fn() }));
vi.mock("../acesso", () => ({ acessoEquipe: mocks.acesso }));
vi.mock("@/lib/pontos/dados", () => ({ rede: mocks.rede }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.acesso.mockResolvedValue({ tipo: "ok", perfis: ["balcao"] });
  mocks.rede.mockResolvedValue({ direto: true, saldos: { "bermuda:8": 2, "blusa:10": 11 } });
});

it("confere apenas os tamanhos da lista, sem inventar zero para a grade ausente", async () => {
  expect(await saldoDaLista("UJ1-B8-A6")).toEqual({ "bermuda:8": 2 });
  mocks.rede.mockResolvedValueOnce({ direto: true, saldos: { "blusa:6": 0 } });
  expect(await saldoDaLista("UJ1-A6")).toEqual({ "blusa:6": 0 });
  mocks.rede.mockResolvedValueOnce({ direto: false });
  expect(await saldoDaLista("UJ1-B8")).toBeNull();
});
it("não consulta o estoque para visitantes ou códigos que não são de lista", async () => {
  mocks.acesso.mockResolvedValueOnce({ tipo: "fora" });
  expect(await saldoDaLista("UJ1-B8")).toBeNull();
  expect(await saldoDaLista("UJ-PEDIDO-" + crypto.randomUUID())).toBeNull();
  expect(mocks.rede).not.toHaveBeenCalled();
});
