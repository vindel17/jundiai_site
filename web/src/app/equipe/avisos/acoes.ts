"use server";

import { redirect } from "next/navigation";
import { acessoEquipe } from "@/app/equipe/acesso";
import { comprasAbertas } from "@/lib/reserva/pedido";
import {
  envioVoucherConfigurado,
  enviarLoteVoucher,
  prepararAvisoVoucher,
  recolocarAvisosRecusados,
} from "@/lib/reserva/aviso-voucher";

const PAGINA = "/equipe/avisos";

async function autorDoAviso(formData: FormData) {
  const acesso = await acessoEquipe(PAGINA);
  if (acesso.tipo !== "ok" || !acesso.perfis.includes("admin")) redirect(PAGINA);
  if (!envioVoucherConfigurado()) redirect(PAGINA + "?resultado=indisponivel");
  if (!comprasAbertas()) redirect(PAGINA + "?resultado=aguardar");
  if (formData.get("liberado") !== "sim") redirect(PAGINA + "?resultado=confirmar");
  return acesso.autor;
}

export async function prepararFilaVoucher(quantidade: number, formData: FormData) {
  const autor = await autorDoAviso(formData);
  if (!Number.isSafeInteger(quantidade) || quantidade < 1) redirect(PAGINA + "?resultado=atualizar");
  const preparadas = await prepararAvisoVoucher(autor, quantidade).catch((erro: unknown) => {
    console.error("Falha ao preparar a fila do voucher", erro);
    return null;
  });
  const resultado = preparadas === null ? "falha" : preparadas === quantidade ? "preparado" : "atualizar";
  redirect(PAGINA + "?resultado=" + resultado);
}

export async function dispararLoteVoucher(ids: string[], formData: FormData) {
  const autor = await autorDoAviso(formData);
  const informado = formData.get("limite");
  if (typeof informado !== "string" || !/^[1-9]\d?$/.test(informado) ||
      Number(informado) > Math.min(ids.length, 40)) redirect(PAGINA + "?resultado=limite");
  // Se uma família sair da fila, o banco a ignora. Não puxar outra sem confirmação.
  const lote = await enviarLoteVoucher(autor, ids.slice(0, Number(informado))).catch((erro: unknown) => {
    console.error("Falha no lote do aviso do voucher", erro);
    return null;
  });
  const resultado = !lote || lote.interrompido ? "interrompido" : lote.iniciados ? "processado" : "atualizar";
  redirect(PAGINA + "?resultado=" + resultado);
}

export async function recolocarRecusados(formData: FormData) {
  const autor = await autorDoAviso(formData);
  const recolocados = await recolocarAvisosRecusados(autor).catch((erro: unknown) => {
    console.error("Falha ao recolocar avisos recusados do voucher", erro);
    return null;
  });
  redirect(PAGINA + (recolocados === null ? "?resultado=falha" : "?resultado=recolocado"));
}
