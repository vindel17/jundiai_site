import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispararLoteVoucher, prepararFilaVoucher, recolocarRecusados } from "./acoes";

const simulacao = vi.hoisted(() => ({
  acesso: vi.fn(), configurado: vi.fn(), enviar: vi.fn(), preparar: vi.fn(), recolocar: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(url); },
}));
vi.mock("@/app/equipe/acesso", () => ({ acessoEquipe: simulacao.acesso }));
vi.mock("@/lib/reserva/aviso-voucher", () => ({
  envioVoucherConfigurado: simulacao.configurado,
  enviarLoteVoucher: simulacao.enviar,
  prepararAvisoVoucher: simulacao.preparar,
  recolocarAvisosRecusados: simulacao.recolocar,
}));

function formulario(limite?: string) {
  const dados = new FormData();
  dados.set("liberado", "sim");
  if (limite !== undefined) dados.set("limite", limite);
  return dados;
}
const fila = ["a", "b", "c", "d", "e"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-15T03:00:00Z"));
  simulacao.acesso.mockResolvedValue({ tipo: "ok", autor: "teste", perfis: ["admin"] });
  simulacao.configurado.mockReturnValue(true);
  simulacao.enviar.mockResolvedValue({ iniciados: 2, interrompido: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Aviso do voucher por lote, sem conexão com a operadora", () => {
  it("bloqueia as três ações antes da data local, mesmo com confirmação", async () => {
    vi.setSystemTime(new Date("2027-01-15T02:59:59.999Z"));
    await expect(prepararFilaVoucher(5, formulario())).rejects.toThrow("resultado=aguardar");
    await expect(dispararLoteVoucher(fila, formulario("2"))).rejects.toThrow("resultado=aguardar");
    await expect(recolocarRecusados(formulario())).rejects.toThrow("resultado=aguardar");
    expect(simulacao.enviar).not.toHaveBeenCalled();
    expect(simulacao.preparar).not.toHaveBeenCalled();
    expect(simulacao.recolocar).not.toHaveBeenCalled();
  });

  it("exige administração, configuração e confirmação oficial mesmo após a data", async () => {
    simulacao.acesso.mockResolvedValueOnce({ tipo: "ok", perfis: ["producao"] });
    await expect(dispararLoteVoucher(fila, formulario("2"))).rejects.toThrow(/^\/equipe\/avisos$/);
    simulacao.configurado.mockReturnValueOnce(false);
    await expect(dispararLoteVoucher(fila, formulario("2"))).rejects.toThrow("resultado=indisponivel");
    const dados = formulario("2");
    dados.delete("liberado");
    await expect(dispararLoteVoucher(fila, dados)).rejects.toThrow("resultado=confirmar");
    expect(simulacao.enviar).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "0", "-1", "1.5", "2e0", "6", "41"])(
    "não envia com quantidade ausente ou fora da fila (%s)", async valor => {
      await expect(dispararLoteVoucher(fila, formulario(valor))).rejects.toThrow("resultado=limite");
      expect(simulacao.enviar).not.toHaveBeenCalled();
    },
  );

  it("respeita o limite do lote sem substituir quem desistiu", async () => {
    await expect(dispararLoteVoucher(fila, formulario("2"))).rejects.toThrow("resultado=processado");
    expect(simulacao.enviar).toHaveBeenCalledWith("teste", ["a", "b"]);
    simulacao.enviar.mockResolvedValueOnce({ iniciados: 0, interrompido: false });
    await expect(dispararLoteVoucher(fila, formulario("1"))).rejects.toThrow("resultado=atualizar");
    expect(simulacao.enviar).toHaveBeenLastCalledWith("teste", ["a"]);
    expect(simulacao.enviar).toHaveBeenCalledTimes(2);
  });

  it("respeita o máximo de 40 e sinaliza uma interrupção sem disparar de novo", async () => {
    const muitos = Array.from({ length: 41 }, (_, i) => String(i));
    await expect(dispararLoteVoucher(muitos, formulario("41"))).rejects.toThrow("resultado=limite");
    simulacao.enviar.mockResolvedValueOnce({ iniciados: 8, interrompido: true });
    await expect(dispararLoteVoucher(muitos, formulario("40"))).rejects.toThrow("resultado=interrompido");
    expect(simulacao.enviar).toHaveBeenCalledTimes(1);
    expect(simulacao.enviar).toHaveBeenCalledWith("teste", muitos.slice(0, 40));
  });
});
