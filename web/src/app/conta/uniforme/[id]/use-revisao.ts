"use client";

import { useEffect, useRef, useState } from "react";
import { salvarKit } from "@/app/pontos/familia-acoes";
import type { Escolhas, RevisaoSalva } from "@/lib/operacao/familia";

// Só uma gravação por vez. Alterações feitas durante a requisição são agrupadas
// na próxima versão. A versão também protege contra outra aba ou outro celular.
export function useRevisao(id: string, inicial: RevisaoSalva, salvarNaConta: boolean) {
  const [escolhas, mostrar] = useState<Escolhas>(inicial);
  const [versao, atualizar] = useState(inicial.versao);
  const [pendente, aguardar] = useState(false);
  const [erro, falha] = useState("");
  const atual = useRef(inicial.versao);
  const ultimo = useRef<Escolhas>(inicial);
  const gravar = useRef<Escolhas | null>(null);
  const enviando = useRef(false);
  useEffect(() => {
    if (!pendente && !erro) return;
    function sair(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener("beforeunload", sair);
    return () => window.removeEventListener("beforeunload", sair);
  }, [pendente, erro]);

  async function salvar() {
    if (!salvarNaConta || enviando.current || !gravar.current) return;
    enviando.current = true;
    aguardar(true);
    falha("");
    while (gravar.current) {
      const enviadas: Escolhas = gravar.current;
      const resposta = await salvarKit({ ...enviadas, id, versao: atual.current })
        .catch(() => ({ erro: "Verifique sua conexão e tente novamente antes de sair." }));
      if ("erro" in resposta) {
        falha(resposta.erro);
        break;
      }
      atual.current = resposta.versao;
      atualizar(resposta.versao);
      if (gravar.current === enviadas) gravar.current = null;
    }
    enviando.current = false;
    aguardar(false);
  }

  function mudar(valores: Partial<Escolhas>) {
    const proximo = { ...ultimo.current, ...valores };
    if (proximo.canal !== "ponto") proximo.ponto = null;
    ultimo.current = proximo;
    mostrar(proximo);
    if (!salvarNaConta) return;
    gravar.current = proximo;
    aguardar(true);
    falha("");
    void salvar();
  }
  return { escolhas, versao, pendente, erro, mudar, salvar };
}
