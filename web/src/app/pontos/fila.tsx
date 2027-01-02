"use client";

import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { atualizarEspera } from "./fila-acoes";

export function AcaoFila({ campos, rotulo, sucesso, children }: {
  campos: Record<string, string | number>; rotulo: string; sucesso: string; children?: ReactNode;
}) {
  const [resultado, enviar, pendente] = useActionState(atualizarEspera, "");
  return <form action={enviar}>
    {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    {resultado !== "ok" && <>
      {children}
      <button disabled={pendente}>{pendente ? "Aguarde…" : rotulo}</button>
    </>}
    {resultado && <p role="status" className={resultado === "ok" ? "salvo" : "alerta"}>
      {resultado === "ok" ? <>{sucesso} <Link href="/conta/pedidos">Ver meus pedidos</Link></> : resultado}
    </p>}
  </form>;
}

export function EntrarNaFila({ sku, qtd }: { sku: string; qtd: number }) {
  return <details>
    <summary>Quero reservar quando chegar, sem pagar agora</summary>
    <p>Quando houver peças e vaga, você terá duas horas de loja aberta para aceitar a oferta.
      A entrada na fila não garante a peça. Acompanhe em Meus pedidos.</p>
    <AcaoFila campos={{ acao: "entrar", sku, qtd }} rotulo="Entrar na fila" sucesso="Solicitação registrada. Confira a quantidade e as opções da sua fila.">
      {qtd > 1 && <label><input type="checkbox" name="parcial" value="sim" /> Aceito receber uma oferta parcial e esperar o restante.</label>}
      <label><input type="checkbox" name="aceito" value="sim" required /> Quero {qtd} {qtd === 1 ? "unidade" : "unidades"} para retirada e autorizo o aviso pelo WhatsApp.</label>
    </AcaoFila>
  </details>;
}
