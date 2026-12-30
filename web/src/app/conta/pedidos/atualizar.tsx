"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useTransition } from "react";

export function AtualizarPedidos({ acompanhar, noCaixa = false }: { acompanhar: boolean; noCaixa?: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const atualizar = useCallback(() => iniciar(() => router.refresh()), [router]);
  useEffect(() => {
    if (!acompanhar) return;
    let ultima = Date.now();
    function verificar() {
      if (document.visibilityState !== "visible" || Date.now() - ultima < (noCaixa ? 4000 : 15000) ||
        document.activeElement?.matches("input,select,textarea") || document.querySelector("main form button:disabled")) return;
      ultima = Date.now();
      atualizar();
    }
    const intervalo = window.setInterval(verificar, noCaixa ? 5000 : 90000);
    document.addEventListener("visibilitychange", verificar);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", verificar);
    };
  }, [acompanhar, atualizar, noCaixa]);
  return <button type="button" className="secundario" disabled={pendente} onClick={atualizar}>
    {pendente ? "Consultando…" : "Atualizar pedidos"}
  </button>;
}
