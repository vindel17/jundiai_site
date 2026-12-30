import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { acessoEquipe } from "../acesso";
import ListasPage from "./page";

vi.mock("../acesso", () => ({ acessoEquipe: vi.fn() }));

describe("Conferência de lista no balcão", () => {
  it.each(["fora", "sem-lista"] as const)("não abre o leitor para %s", async tipo => {
    vi.mocked(acessoEquipe).mockResolvedValueOnce({ tipo });
    const texto = renderToStaticMarkup(await ListasPage());
    expect(texto).toContain("exclusivo da equipe");
    expect(texto).not.toContain("Ler QR da lista");
  });

  it.each(["balcao", "producao", "admin"] as const)("recebe %s sem carregar reserva ou venda", async perfil => {
    vi.mocked(acessoEquipe).mockResolvedValueOnce({ tipo: "ok", uid: "teste", perfis: [perfil], autor: "teste" });
    const texto = renderToStaticMarkup(await ListasPage());
    expect(acessoEquipe).toHaveBeenCalledWith("/equipe/listas");
    expect(texto).toContain("Ler QR da lista");
    expect(texto.includes("/equipe/metricas")).toBe(perfil === "admin");
    expect(texto).not.toContain("Confirmar pagamento");
  });
});
