import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { KitsSeparados } from "@/app/reserva/reserva-separados";
import { situacaoDoPedido } from "./situacao";
import Pedidos from "./page";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
  neq: vi.fn(), order: vi.fn().mockReturnThis(), throwOnError: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/pontos/dados", () => ({
  usuario: async () => ({ id: "familia" }), rede: async () => ({ pontos: [], erro: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  adminConfigurado: () => true,
  createSupabaseAdminClient: () => db,
}));
vi.mock("@/app/reserva/excluir-reserva", () => ({ ExcluirReserva: () => null }));
vi.mock("@/app/pontos/controles", () => ({ Formulario: () => null, QR: () => null }));
vi.mock("@/app/pontos/retirada", () => ({ Seletor: () => null }));
vi.mock("./atualizar", () => ({ AtualizarPedidos: () => null }));
vi.mock("./andamento", () => ({ Andamento: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPERACAO_PEDIDOS", "0");
  db.neq.mockResolvedValue({ data: [{ id: "p1", reserva_id: "r1", estado: "pagamento" }] });
  db.throwOnError.mockResolvedValue({ data: [] });
});
afterEach(() => vi.unstubAllEnvs());

const kits = () => KitsSeparados({
  familia: "familia", link: "",
  linhas: [{
    id: "r1", aluno: "Teste", escola: "EMEB", kit: "masculino", entrega: "loja",
    telefone: "", origemCanal: "direto", origemCodigo: "", status: "recebida", criadoEm: "",
    tamanhos: { curta: "8", longa: null, inferior: null, calca: null, blusa: null },
  }],
});

it("mantém o acompanhamento na 0023 sem campos da bancada nem consultas à revisão", async () => {
  const html = renderToStaticMarkup(await kits());
  expect(html).toContain("Aguardando pagamento");
  expect(html).toContain("/conta/pedidos#pedido-p1");
  expect(db.from.mock.calls).toEqual([["venda_ponto"]]);
  expect(db.select.mock.calls).toEqual([["id,reserva_id,estado"]]);
});

it("abre Meus pedidos na 0023 sem acessar a agenda", async () => {
  expect(renderToStaticMarkup(await Pedidos())).toContain("ainda não tem pedidos");
  expect(db.from.mock.calls).toEqual([["venda_ponto"], ["troca_ponto"]]);
});

it("distingue a sacola em fila dos pedidos pagos na conta", async () => {
  vi.stubEnv("OPERACAO_PEDIDOS", "1");
  db.neq.mockResolvedValue({ data: [{
    id: "p1", reserva_id: "r1", estado: "pagamento", etapa: "fila", pagar_na_retirada: true,
  }] });
  const html = renderToStaticMarkup(await kits());
  expect(html).toContain("Pedido recebido");
  expect(html).not.toContain("Pagamento confirmado");
  expect(situacaoDoPedido({ estado: "rota", etapa: "fila" })).toBe("Pagamento confirmado");
  expect(situacaoDoPedido({ estado: "pagamento", etapa: "pronto", pagar_na_retirada: true }))
    .toBe("Sacola pronta para pagar e retirar");
});
