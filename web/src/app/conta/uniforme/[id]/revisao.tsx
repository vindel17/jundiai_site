"use client";

import Link from "next/link";
import { useState } from "react";
import { Retirada, Seletor } from "@/app/pontos/retirada";
import { usePedidoRascunho } from "@/components/pedido/use-pedido-rascunho";
import { ResumoPecas } from "@/components/pedido/resumo-pecas";
import { GuardarLista } from "@/components/pedido/guardar-lista";
import { LeitorLista } from "@/components/pedido/leitor-lista";
import { procurar } from "@/lib/estoque/cliente";
import { tamanhosDaLista } from "@/lib/lista-pecas";
import { SITE, getWhatsAppUrl } from "@/lib/constants";
import { buildWhatsAppPedidoMessage } from "@/lib/pedido-state";
import type { Local, Saldos } from "@/lib/pontos/regras";
import type { ReservaLinha } from "@/lib/reserva/consultas";
import { regraDoFrete } from "@/lib/reserva/entrega";
import { pecasDoKit, TAMANHOS_KIT, type TamanhoKit } from "@/lib/reserva/kit";
import { creditoDoKit, pedidoDaReserva, type Recebimento } from "@/lib/reserva/pedido";
import { APLICATIVO_VOUCHER, COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

import type { RevisaoSalva } from "@/lib/operacao/familia";
import { useRevisao } from "./use-revisao";

type Props = {
  operacao: boolean;
  fila: boolean;
  comLista: boolean;
  rascunho: RevisaoSalva | null;
  falhaRevisao: boolean;
  reserva: Pick<ReservaLinha, "id" | "aluno" | "escola" | "tamanhos" | "kit" | "entrega">;
  direto: boolean;
  falhaEstoque: boolean;
  liberado: boolean;
  pontos: Local[];
  saldos: Saldos;
  venda: string;
};

export function Revisao({ fila, operacao, comLista, reserva, rascunho, falhaRevisao, direto, falhaEstoque, pontos, saldos, liberado, venda }: Props) {
  const { aluno, escola, kit } = reserva;
  const { rascunho: avulso, hidratado } = usePedidoRascunho();
  const [listaOculta, ocultarLista] = useState(false);
  const oferecer = comLista && hidratado && !listaOculta && Object.values(avulso.draft).some(i => i.selected);
  const sugeridos = oferecer ? tamanhosDaLista(kit, avulso.draft) : undefined;
  const { escolhas, mudar, versao, pendente, erro, salvar } = useRevisao(reserva.id, rascunho ?? {
    tamanhos: reserva.tamanhos, versao: 0, canal: reserva.entrega ?? "casa", ponto: null,
  }, operacao);
  const { tamanhos, canal: receber } = escolhas;
  const local = escolhas.ponto ?? "";
  const selecionar = (id: string) => mudar({ ponto: id || null });
  const definir = (valores: typeof tamanhos) => {
    procurar(pecasDoKit(kit).flatMap(p => {
      const t = valores[p.chave];
      return t && t !== tamanhos[p.chave] ? [{ itemId: p.catalogoId, tamanho: t, qty: p.quantidade }] : [];
    }));
    mudar({ tamanhos: valores });
  };
  const [leitor, abrirLeitor] = useState(false);
  const [aviso, avisar] = useState("");
  const [resumo, mostrar] = useState(false);
  const { pedido, frete } = pedidoDaReserva(aluno, escola, kit, tamanhos, receber);
  const ponto = pontos.find((p) => p.id === local);
  const destino = receber === "casa" ? "Entrega em casa" : receber === "loja" ? "Retirada na loja" : ponto?.nome;
  const whatsapp = (liberado || !operacao) && resumo && receber !== "ponto"
    ? getWhatsAppUrl(buildWhatsAppPedidoMessage(pedido, frete))
    : "#";

  function mudarEtapa(final: boolean) {
    abrirLeitor(false);
    avisar("");
    if (final) procurar(pedido.lines);
    mostrar(final);
    document.getElementById("titulo-kit")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  return (
    <main className="pontos revisao-kit">
      <Link href="/conta">← Minha conta</Link>
      <div className="uj-revisao-cabecalho">
        <small>Meu uniforme 2027 · {resumo ? "2 de 2" : "1 de 2"}</small>
        <h1 id="titulo-kit" tabIndex={-1}>{resumo ? (operacao ? "Confira seu pedido" : "Confira sua lista") : "Revise o kit"}</h1>
        <p><strong>{aluno}</strong> · {escola}</p>
        <div className="uj-etapas" aria-hidden="true"><i /><i data-ativo={resumo} /></div>
      </div>
      {!operacao ? (
        <p className="uj-salvamento">Sua reserva original continua igual. Para guardar as mudanças, copie o código da lista no resumo.</p>
      ) : falhaRevisao ? (
        <p role="alert">Não foi possível recuperar seu rascunho. <a href={"/conta/uniforme/" + reserva.id}>Tentar novamente</a></p>
      ) : erro ? (
        <div className="uj-horarios">
          <p role="alert" className="alerta">{erro}</p>
          <button type="button" onClick={() => void salvar()}>Tentar salvar</button>
          <a href={"/conta/uniforme/" + reserva.id}>Reabrir a versão da conta</a>
        </div>
      ) : (
        <p className="uj-salvamento" role="status">
          {pendente ? "Salvando alterações…" : versao > 0 ? "✓ Rascunho salvo na sua conta" : "Carregamos a reserva original."}
        </p>
      )}

      {!resumo ? (
        <>
          {oferecer && <section className="uj-horarios">
            <h2>Lista avulsa deste aparelho</h2>
            {sugeridos ? <>
              <p>Quer substituir as peças desta revisão pelas da sua lista? A escolha de entrega será mantida.</p>
              <ul>{pecasDoKit(kit).map(p => sugeridos[p.chave] ?
                <li key={p.chave}>{p.quantidade} × {p.nome} · Tam. {sugeridos[p.chave]}</li> : null)}</ul>
              <button type="button" disabled={pendente || falhaRevisao || !!erro} onClick={() => {
                definir(sugeridos);
                ocultarLista(true);
                avisar("Peças da lista aplicadas. Confira os tamanhos e o recebimento.");
              }}>Usar essas peças para {aluno}</button>
            </> : <p>Esta lista contém peças, quantidades ou tamanhos diferentes dos aceitos no kit. Mantivemos sua revisão.</p>}
            <button type="button" className="kit-voltar" onClick={() => ocultarLista(true)}>Manter as peças da reserva</button>
          </section>}
          <section>
            <h2>Peças e tamanhos</h2>
            {operacao
              ? <p>Salvamos as mudanças por aluno. A reserva original continua igual. O rascunho não bloqueia estoque.</p>
              : <p>Escolha os tamanhos para consultar os valores. A lista não reserva peças no estoque.</p>}
            <details open={leitor} onToggle={e => abrirLeitor(e.currentTarget.open)}>
              <summary>Reabrir lista nesta reserva</summary>
              <p>Ao abrir a lista, você substitui as escolhas desta tela. Confira o aluno e a entrega antes de continuar.</p>
              {leitor && <LeitorLista usar={itens => {
                const revisao = tamanhosDaLista(kit, itens);
                if (!revisao) return "Esta lista tem peças, tamanhos ou quantidades diferentes dos permitidos neste kit. Suas escolhas foram mantidas.";
                definir(revisao);
                avisar("Lista aberta. Confira as peças antes de continuar.");
                abrirLeitor(false);
                return true;
              }} />}
            </details>
            <p role="status" className={aviso ? "salvo" : "sr-only"}>{aviso}</p>
            {pecasDoKit(kit).map(({ chave, nome, quantidade, catalogoId }) => (
              <label className="kit-tamanho" key={chave}>
                <span>{quantidade} × {nome}</span>
                <select value={tamanhos[chave] ?? ""} onChange={(e) => {
                  const t = e.target.value as TamanhoKit | "";
                  avisar("");
                  definir({ ...tamanhos, [chave]: t || null });
                }}>
                  <option value="">Sem a peça</option>
                  {TAMANHOS_KIT.map((t) => {
                    const saldo = saldos[catalogoId + ":" + t];
                    return (
                      <option key={t} value={t}>Tam. {t}
                        {liberado && direto && !falhaEstoque &&
                          (saldo === undefined ? " · em conferência" : saldo ? " · " + saldo + " livres" : " · sem estoque")}
                      </option>
                    );
                  })}
                </select>
              </label>
            ))}
            {pecasDoKit(kit).some(p => tamanhos[p.chave] !== reserva.tamanhos[p.chave]) && (
              <button type="button" className="kit-voltar" onClick={() => {
                definir(reserva.tamanhos);
                avisar("Peças e tamanhos da reserva original restaurados.");
              }}>
                Voltar às peças da reserva original
              </button>
            )}
            <Link href="/guia-de-tamanhos" target="_blank">Consultar guia de tamanhos</Link>
          </section>
          <section>
            <h2>Como quer receber?</h2>
            <div className="uj-receber" role="radiogroup" aria-label="Forma de recebimento">
              {((operacao ? ["loja", "casa", "ponto"] : ["loja", "casa"]) as Recebimento[]).map(canal => (
                <label key={canal} data-escolhida={canal === receber}>
                  <input type="radio" name="recebimento" value={canal} checked={canal === receber}
                    disabled={canal === "ponto" && !pontos.length} onChange={() => mudar({ canal })} />
                  <span>
                    <strong>{canal === "loja" ? "Retirar na loja" : canal === "casa" ? "Receber em casa" : "Retirar em um ponto parceiro"}</strong>
                    <span>{canal === "loja" ? "Sem hora marcada. Pague com o voucher na loja. " + SITE.enderecoLoja : canal === "casa" ? regraDoFrete()
                      : pontos.length ? "Escolha um endereço perto de você." : "Sem pontos disponíveis no momento."}</span>
                  </span>
                </label>
              ))}
            </div>
            {receber === "ponto" && (
              <>
                {local && !ponto && <p role="alert">O ponto salvo está indisponível. Escolha outro destino.</p>}
                {!!pontos.length && <Seletor pontos={pontos} valor={ponto?.id ?? ""} onChange={selecionar} />}
              </>
            )}
          </section>
          {!pedido.lines.length && <p role="alert">Escolha ao menos uma peça para continuar.</p>}
          <button type="button" disabled={!pedido.lines.length || !destino || pendente || !!erro || falhaRevisao} onClick={() => mudarEtapa(true)}>
            {pendente ? "Salvando…" : "Ver resumo e valores"}
          </button>
        </>
      ) : (
        <>
          <section>
            <h2>{destino}</h2>
            {receber === "ponto" && <p>{ponto?.endereco} · {ponto?.horario}</p>}
            <ResumoPecas linhas={pedido.lines} frete={frete} casa={receber === "casa"}
              saldos={liberado && !falhaEstoque && (direto || receber === "ponto") ? saldos : undefined} />
            <p>Valor de referência do kit · <strong className="whitespace-nowrap">{creditoDoKit(kit)}</strong></p>
            <p>Confira o saldo no {APLICATIVO_VOUCHER}. O QR da lista serve para conferir as peças. O pagamento com voucher é feito pelo aplicativo na loja credenciada.</p>
          </section>
          <GuardarLista linhas={pedido.lines} reserva />
          <button type="button" className="kit-voltar" onClick={() => mudarEtapa(false)}>
            Alterar peças ou entrega
          </button>
          {!operacao ? (
            <section>
              <h2>Venha conhecer a loja</h2>
              <p>Sua família é bem-vinda para escolher e provar os uniformes, sem marcar horário. {SITE.enderecoLoja}.</p>
              {!liberado && <p>As compras com voucher começam em {COMPRAS_VOUCHER_LABEL}.</p>}
              {whatsapp !== "#" && <a className="principal" href={whatsapp} target="_blank" rel="noreferrer">Consultar a lista pelo WhatsApp</a>}
              <Link href="/conta">Ver todos os meus kits</Link>
            </section>
          ) : !liberado ? (
            <section>
              <h2>Prévia do pedido</h2>
              <p>As compras com o voucher começam em {COMPRAS_VOUCHER_LABEL}. Volte à sua conta nessa data para confirmar. Nenhum pedido foi enviado.</p>
              <Link href="/conta">Ver todos os meus kits</Link>
            </section>
          ) : falhaEstoque ? (
            <p role="alert">Não conseguimos conferir o estoque ou os pedidos. <Link href="/conta/pedidos">Confira seus pedidos</Link> antes de tentar novamente.</p>
          ) : receber === "ponto" || direto ? (
            <Retirada fila={fila} canal={receber} reservaId={reserva.id} versao={versao} pedido={pedido} pontos={pontos} saldos={saldos} local={local}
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
