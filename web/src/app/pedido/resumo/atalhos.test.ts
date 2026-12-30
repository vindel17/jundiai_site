import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import { atalhosDaConta } from "./atalhos";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  neq: vi.fn(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ adminConfigurado: () => true, createSupabaseAdminClient: () => db }));
const usuario = { id: "conta", phone: "5500900000001", phone_confirmed_at: "teste" } as User;
beforeEach(() => {
  vi.clearAllMocks();
  db.neq.mockReset().mockReturnValueOnce(db);
  db.order.mockResolvedValue({ data: [{ id: "a", aluno_nome: "Aluno" }, { id: "b", aluno_nome: "Aluno" }] });
});

describe("Atalhos no resumo de uma lista avulsa", () => {
  it("não lê cadastros para visitante ou conta sem telefone verificado", async () => {
    expect(await atalhosDaConta(null)).toEqual([]);
    expect(await atalhosDaConta({ ...usuario, phone_confirmed_at: undefined })).toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });
  it("mantém dois alunos com o mesmo nome separados e usa a venda vinculada à conta", async () => {
    db.neq.mockResolvedValueOnce({ data: [{ reserva_id: "b", id: "ja-criado" }] });
    expect(await atalhosDaConta(usuario)).toEqual([
      { aluno: "Aluno", reserva: "a", pedido: null },
      { aluno: "Aluno", reserva: "b", pedido: "ja-criado" },
    ]);
    expect(db.in).toHaveBeenNthCalledWith(1, "telefone", expect.arrayContaining([usuario.phone, "550000000001"]));
    expect(db.in).toHaveBeenNthCalledWith(2, "reserva_id", ["a", "b"]);
    expect(db.eq).toHaveBeenCalledWith("familia", "conta");
    expect(db.neq.mock.calls).toEqual([["status", "cancelada"], ["estado", "cancelado"]]);
  });
  it("não sugere outro pedido quando a conferência falha", async () => {
    db.neq.mockResolvedValueOnce({ error: { message: "erro interno" } });
    expect(await atalhosDaConta(usuario)).toBeNull();
  });
});
