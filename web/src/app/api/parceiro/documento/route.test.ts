import { it, expect, vi, beforeEach } from "vitest";
import { GET, POST } from "./route";
const m = vi.hoisted(() => ({
  uid: "dono",
  estado: "rascunho",
  download: vi.fn(),
  upload: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/pontos/dados", () => ({
  usuarioOpcional: async () => ({
    id: m.uid,
    phone_confirmed_at: "agora",
    phone: "5511999999999",
  }),
}));
vi.mock("@/lib/reserva/equipe", () => ({
  perfisDoUsuario: () => (m.uid === "gestor" ? ["admin"] : []),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      insert: m.insert,
      maybeSingle() {
        return {
          data:
            table === "ponto"
              ? { dono: "dono", estado: m.estado, corrigir: "fachada" }
              : { arquivo: "antes" },
        };
      },
    }),
    storage: { from: () => m },
    rpc: m.rpc,
  }),
}));
const url =
  "https://exemplo.test/api/parceiro/documento?ponto=" +
  crypto.randomUUID() +
  "&tipo=";
function enviar(tipo: string, body = "%PDF-1.7") {
  return POST(
    new Request(url + tipo, {
      method: "POST",
      body,
      headers: {
        "x-uj-envio": "documento",
        "content-length": String(body.length),
        "content-type": "application/pdf",
      },
    }),
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  m.uid = "dono";
  m.estado = "rascunho";
  m.download.mockResolvedValue({
    data: new Blob(["teste"], { type: "image/png" }),
  });
  m.upload.mockResolvedValue({});
  m.insert.mockResolvedValue({});
  m.rpc.mockResolvedValue({});
});
it("bloqueia leitura e envio de terceiros antes de acessar os arquivos", async () => {
  m.uid = "atendente";
  expect((await GET(new Request(url + "cnpj"))).status).toBe(404);
  expect((await enviar("cnpj")).status).toBe(403);
  expect(m.download).not.toHaveBeenCalled();
  expect(m.upload).not.toHaveBeenCalled();
});
it("registra consulta da gestão e impede que substitua o documento do titular", async () => {
  m.uid = "gestor";
  const r = await GET(new Request(url + "cnpj"));
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(m.insert).toHaveBeenCalledOnce();
  expect((await enviar("cnpj")).status).toBe(403);
});
it("confere formato, fase, tipo de correção e remoção do arquivo anterior", async () => {
  expect((await enviar("cnpj", "<html>")).status).toBe(400);
  expect((await enviar("fachada")).status).toBe(400);
  expect((await enviar("cnpj")).status).toBe(200);
  expect(m.remove).toHaveBeenCalledWith(["antes"]);
  m.estado = "cadastro";
  expect((await enviar("cnpj")).status).toBe(403);
  m.estado = "correcao";
  expect((await enviar("cnpj")).status).toBe(403);
});
