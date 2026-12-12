"use client";
import { useState } from "react";
import { CATALOGO, TAMANHOS, formatBRL } from "@/data/catalogo";
import { QR } from "../pontos/controles";
import type { Saldos } from "@/lib/pontos/regras";
export function Carrinho({ link, saldos }: { link: string; saldos: Saldos }) {
  const [selecao, definir] = useState("");
  const [erro, avisar] = useState("");
  return (
    <details>
      <summary>Montar pedido para uma família</summary>
      <p>
        A família revisa e confirma no próprio celular. Não há reserva de
        estoque nesta etapa.
      </p>
      <form
        onChange={() => {
          definir("");
          avisar("");
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          const itens = [];
          for (const item of CATALOGO) {
            const tamanho = dados.get(item.id);
            if (!tamanho) continue;
            const qtd = Number(dados.get(item.id + "-qtd"));
            const sku = item.id + ":" + tamanho;
            if (!qtd || qtd > (saldos[sku] ?? 0)) {
              avisar("Confira a quantidade de " + item.name);
              return;
            }
            itens.push(sku + ":" + qtd);
          }
          if (!itens.length) {
            avisar("Escolha pelo menos um tamanho.");
            return;
          }
          definir(itens.join(","));
        }}
      >
        {CATALOGO.map((i) => (
          <div key={i.id} className="uj-par-dupla">
            <label>
              {i.name} · {formatBRL(i.priceCents)}
              <select name={i.id}>
                <option value="">Não incluir</option>
                {TAMANHOS.map((t) => (
                  <option key={t} disabled={!saldos[i.id + ":" + t]}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade
              <input
                type="number"
                name={i.id + "-qtd"}
                min={1}
                max={20}
                defaultValue={1}
              />
            </label>
          </div>
        ))}
        <button>Gerar QR do carrinho</button>
        {erro && <p role="alert">{erro}</p>}
      </form>
      {selecao && (
        <QR valor={link + "?itens=" + encodeURIComponent(selecao)} link />
      )}
    </details>
  );
}
