"use client";

import { useState, useTransition } from "react";
import { codigoDaLista } from "@/lib/lista-pecas";
import type { Saldos } from "@/lib/pontos/regras";
import { saldoDaLista } from "./consulta";
import { LeitorLista } from "@/components/pedido/leitor-lista";
import { ResumoPecas } from "@/components/pedido/resumo-pecas";
import { linhasDoRascunho } from "@/lib/pedido-rascunho";
import type { PedidoLine } from "@/lib/pedido-state";

/** Só leitura. A lista da família nunca entra no carrinho do funcionário. */
export function ConferirLista() {
  const [linhas, mostrar] = useState<PedidoLine[]>([]);
  const [saldos, definir] = useState<Saldos | null>(null);
  const [consultando, consultar] = useTransition();
  function conferir(lista: PedidoLine[]) {
    mostrar(lista);
    definir(null);
    const codigo = codigoDaLista(lista);
    if (codigo) consultar(async () => definir(await saldoDaLista(codigo).catch(() => null)));
  }
  const quantidade = linhas.reduce((soma, linha) => soma + linha.qty, 0);
  const completa = saldos && linhas.every(l => (saldos[l.itemId + ":" + l.tamanho] ?? 0) >= l.qty);
  return (
    <section className="equipe-contador" aria-label="Conferência no balcão">
      {linhas.length === 0 ? (
        <>
          <h2>Lista da família</h2>
          <p>Use apenas o código UJ1 do site. Leia o QR de pagamento somente no sistema da operadora.</p>
          <LeitorLista usar={draft => {
            conferir(linhasDoRascunho(draft));
            return true;
          }} />
        </>
      ) : (
        <>
          <h2 role="status">{quantidade} {quantidade === 1 ? "peça" : "peças"} · valor do catálogo</h2>
          <p>Confira as peças e os tamanhos com a família. Se já houver um pedido, confira o número no caixa.</p>
          <p role="status">{consultando ? "Consultando o estoque geral…" :
            saldos === null ? "Saldo indisponível. Confira com a central." : completa ?
              "Há saldo livre para toda a lista neste momento." : "Confira as peças com saldo insuficiente ou em conferência."}</p>
          <ResumoPecas linhas={linhas} saldos={saldos ?? undefined} />
          <p>Esta consulta não registra venda, pagamento ou retirada e não altera o estoque.</p>
          <button type="button" className="btn-secondary" disabled={consultando} onClick={() => conferir(linhas)}>Atualizar estoque</button>
          <button type="button" className="btn-primary" disabled={consultando} onClick={() => mostrar([])}>
            Limpar e atender a próxima família
          </button>
        </>
      )}
    </section>
  );
}
