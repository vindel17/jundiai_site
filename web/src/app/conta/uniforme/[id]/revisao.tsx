"use client";

import Link from "next/link";
import { useState } from "react";
import { Retirada, Seletor } from "@/app/pontos/retirada";
import { ResumoPecas } from "@/components/pedido/resumo-pecas";
import { getWhatsAppUrl } from "@/lib/constants";
import { buildWhatsAppPedidoMessage } from "@/lib/pedido-state";
import type { Local, Saldos } from "@/lib/pontos/regras";
import type { ReservaLinha } from "@/lib/reserva/consultas";
import { kitCompleto, pecasDoKit, TAMANHOS_KIT, type TamanhoKit } from "@/lib/reserva/kit";
import { creditoDoKit, pedidoDaReserva, type Recebimento } from "@/lib/reserva/pedido";
import { COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

type Props = {
  reserva: Pick<ReservaLinha, "id" | "aluno" | "escola" | "tamanhos" | "kit" | "entrega">;
  direto: boolean;
  falhaEstoque: boolean;
  liberado: boolean;
  pontos: Local[];
  saldos: Saldos;
  venda: string;
};

export function Revisao({ reserva, direto, falhaEstoque, pontos, saldos, liberado, venda }: Props) {
  const { aluno, escola, kit } = reserva;
  const [tamanhos, definir] = useState(reserva.tamanhos);
  const [receber, escolher] = useState<Recebimento>(reserva.entrega ?? "casa");
  const [local, selecionar] = useState("");
  const [resumo, mostrar] = useState(false);
  const { pedido, frete } = pedidoDaReserva(aluno, escola, kit, tamanhos, receber);
  const ponto = pontos.find((p) => p.id === local);
  const destino = receber === "casa" ? "Entrega em casa" : receber === "loja" ? "Retirada na loja" : ponto?.nome;
  const whatsapp = liberado && resumo && receber !== "ponto"
    ? getWhatsAppUrl(buildWhatsAppPedidoMessage(pedido, frete) +
        "\nReserva " + reserva.id + (receber === "loja" ? "\nRetirada na loja." : ""))
    : "#";

  function mudarEtapa(final: boolean) {
    mostrar(final);
    document.getElementById("titulo-kit")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  return (
    <main className="pontos revisao-kit">
      <Link href="/conta">← Minha conta</Link>
      <small>Meu uniforme 2027 · {resumo ? "2 de 2" : "1 de 2"}</small>
      <h1 id="titulo-kit" tabIndex={-1}>{resumo ? "Confira seu pedido" : "Revise o kit"}</h1>
      <div>
        <strong>{aluno}</strong>
        <p>{escola}</p>
      </div>

      {!resumo ? (
        <>
          <section>
            <h2>Peças e tamanhos</h2>
            <p>As mudanças valem para este pedido. Sua reserva original fica como está.</p>
            {pecasDoKit(kit).map(({ chave, nome, quantidade }) => (
              <label className="kit-tamanho" key={chave}>
                <span>{quantidade} × {nome}</span>
                <select value={tamanhos[chave] ?? ""} onChange={(e) => {
                  const t = e.target.value as TamanhoKit | "";
                  definir({ ...tamanhos, [chave]: t || null });
                }}>
                  <option value="">Sem a peça</option>
                  {TAMANHOS_KIT.map((t) => <option key={t} value={t}>Tam. {t}</option>)}
                </select>
              </label>
            ))}
            <Link href="/guia-de-tamanhos" target="_blank">Consultar guia de tamanhos</Link>
          </section>
          <section>
            <h2>Como quer receber?</h2>
            <label>
              Forma de recebimento
              <select value={receber} onChange={(e) => escolher(e.target.value as Recebimento)}>
                <option value="casa">Receber em casa</option>
                <option value="loja">Retirar na loja</option>
                {!!pontos.length && <option value="ponto">Retirar em um ponto parceiro</option>}
              </select>
            </label>
            {receber === "casa" && <p>{kitCompleto(tamanhos)
              ? "Entrega grátis para o kit completo."
              : "Você verá o frete do kit incompleto no resumo."}</p>}
            {receber === "ponto" && <Seletor pontos={pontos} valor={local} onChange={selecionar} />}
          </section>
          {!pedido.lines.length && <p role="alert">Escolha ao menos uma peça para continuar.</p>}
          <button type="button" disabled={!pedido.lines.length || !destino} onClick={() => mudarEtapa(true)}>
            Ver resumo e valores
          </button>
        </>
      ) : (
        <>
          <section>
            <h2>{destino}</h2>
            {receber === "ponto" && <p>{ponto?.endereco} · {ponto?.horario}</p>}
            <ResumoPecas linhas={pedido.lines} frete={frete} />
            <p>Crédito da Prefeitura · <strong className="whitespace-nowrap">{creditoDoKit(kit)}</strong></p>
            {frete > 0 && <p>O frete está separado do valor das peças.</p>}
          </section>
          <button type="button" className="kit-voltar" onClick={() => mudarEtapa(false)}>
            Alterar peças ou entrega
          </button>
          {!liberado ? (
            <section>
              <h2>Prévia do pedido</h2>
              <p>As compras com o voucher começam em {COMPRAS_VOUCHER_LABEL}. Volte à sua conta nessa data para confirmar. Nenhum pedido foi enviado.</p>
            </section>
          ) : falhaEstoque ? (
            <p role="alert">Estoque indisponível. Atualize a página antes de confirmar.</p>
          ) : receber === "ponto" || direto ? (
            <Retirada canal={receber} reservaId={reserva.id} pedido={pedido} pontos={pontos} saldos={saldos} local={local}
              mudar={selecionar} venda={venda} logado revisado />
          ) : (
            <>
              <p>Envie o resumo para a equipe confirmar a disponibilidade e combinar o pagamento e a entrega.</p>
              {whatsapp === "#" ? <p>Atendimento indisponível no momento.</p> : (
                <a className="principal" href={whatsapp} target="_blank" rel="noreferrer">Continuar pelo WhatsApp</a>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
