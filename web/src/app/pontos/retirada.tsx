"use client";
import Link from "next/link";
import { useState } from "react";
import type { Local, Saldos } from "@/lib/pontos/regras";
import type { PedidoState } from "@/lib/pedido-state";
import { validatePedido } from "@/lib/pedido-state";
import { getCatalogItem } from "@/data/catalogo";
import { Formulario } from "./controles";

export function Seletor({
  pontos,
  valor,
  onChange,
}: {
  pontos: Local[];
  valor?: string;
  onChange?: (id: string) => void;
}) {
  const [escolha, selecionar] = useState(valor ?? "");
  const p = pontos.find((p) => p.id === (onChange ? valor : escolha));
  return (
    <>
      <label>
        Ponto parceiro
        <select
          name="ponto"
          required
          value={onChange ? (valor ?? "") : escolha}
          onChange={(e) => (onChange ?? selecionar)(e.target.value)}
        >
          <option value="">Selecione o endereço</option>
          {pontos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.bairro} · {p.nome} · {p.endereco}
            </option>
          ))}
        </select>
      </label>
      {p && (
        <p>
          {p.endereco} · {p.horario}
        </p>
      )}
    </>
  );
}

export function Retirada({
  pedido,
  pontos,
  saldos,
  local,
  mudar,
  logado,
  revisado = false,
  canal,
  reservaId,
  venda,
}: {
  pedido: PedidoState;
  pontos: Local[];
  saldos: Saldos;
  local?: string;
  mudar: (id: string) => void;
  logado: boolean;
  revisado?: boolean;
  canal: "casa" | "loja" | "ponto";
  reservaId?: string;
  venda: string;
}) {
  const [mostrarErro, setMostrarErro] = useState(false);
  const erro = validatePedido(pedido);
  const noPonto = canal === "ponto";
  if (noPonto && !pontos.length)
    return (
      <p>
        Não há pontos disponíveis agora.{" "}
        <Link href="/comprar">Alterar a entrega</Link>
      </p>
    );
  const faltas = pedido.lines.filter(
    (l) => (saldos[l.itemId + ":" + l.tamanho] ?? 0) < l.qty,
  );
  return (
    <div className="pontos">
      <section>
        <h2>{noPonto ? "Retirada no ponto" : "Reserva das peças"}</h2>
        {noPonto && !revisado && <Seletor pontos={pontos} valor={local} onChange={mudar} />}
        {noPonto && <p>
          Previsão de 1 dia útil após o pagamento. Avisaremos pelo WhatsApp
          quando tudo chegar.
        </p>}
        {faltas.map((l) => {
          const saldo = saldos[l.itemId + ":" + l.tamanho] ?? 0;
          return (
            <div key={l.itemId}>
              <p>
                {getCatalogItem(l.itemId)?.name} · Tam. {l.tamanho} ·{" "}
                {saldo ? saldo + (saldo === 1 ? " disponível" : " disponíveis") : "Sem estoque"}
              </p>
              {!saldo && logado && (
                <Formulario
                  acao="aviso"
                  campos={{ itemId: l.itemId, tamanho: l.tamanho }}
                  rotulo="Avise-me quando chegar"
                  sucesso="Você receberá um aviso pelo WhatsApp."
                />
              )}
            </div>
          );
        })}
        {faltas.length > 0 && (
          <p>Ajuste os itens sem saldo antes de confirmar.</p>
        )}
        {!logado ? (
          <Link href="/entrar?proximo=/pedido/resumo">
            Entrar com WhatsApp para pedir ou receber avisos
          </Link>
        ) : (
          !faltas.length &&
          (!noPonto || pontos.some((p) => p.id === local)) && (
            <>
              <p>
                Ao confirmar, as peças ficam reservadas por <strong>30 minutos</strong>.
                Fale com a equipe pelo WhatsApp para combinar o pagamento dentro do prazo.
              </p>
              {erro ? (
                <button onClick={() => setMostrarErro(true)}>
                  Confirmar e reservar por 30 min
                </button>
              ) : (
                <Formulario
                  acao="pedido"
                  rotulo="Confirmar e reservar por 30 min"
                  campos={{
                    canal,
                    ...(noPonto ? { ponto: local! } : {}),
                    ...(reservaId ? { reservaId } : {}),
                    venda,
                    aluno: pedido.alunoNome,
                    escola: pedido.escola,
                    itens: JSON.stringify(pedido.lines),
                  }}
                />
              )}
              {mostrarErro && erro && <p role="alert">{erro}</p>}
            </>
          )
        )}
        {!revisado && <Link href="/comprar">Voltar e alterar</Link>}
      </section>
    </div>
  );
}
