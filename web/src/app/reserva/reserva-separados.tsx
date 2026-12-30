import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { operacaoDisponivel } from "@/lib/pontos/liberacao";
import { situacaoDoPedido } from "@/app/conta/pedidos/situacao";
import { ExcluirReserva } from "@/app/reserva/excluir-reserva";
import { textoPremioIndicacao } from "@/lib/indicacao/regras";
import { rotuloEntrega } from "@/lib/reserva/entrega";
import { pecasDoKit, rotuloKit, rotuloTamanho } from "@/lib/reserva/kit";
import { familiaPodeExcluir, rotuloStatus } from "@/lib/reserva/status";
import type { listarReservasDoTelefone } from "@/lib/reserva/consultas";

type Linhas = Awaited<ReturnType<typeof listarReservasDoTelefone>>["linhas"];

/** Kits que a família já separou, no site ou pelo WhatsApp, e o link de indicação. */
export async function KitsSeparados({ linhas, link, familia }: { linhas: Linhas; link: string; familia?: string }) {
  if (!linhas.length || !familia) return null;
  const db = createSupabaseAdminClient();
  const ids = linhas.map(l => l.id);
  const abertas = comprasAbertas();
  const operacao = operacaoDisponivel();
  // Uma reserva expirada pode voltar a ser comprada a partir deste mesmo cartão.
  if (abertas) await db.rpc("expirar_estoque");
  const vendas = operacao
    ? db.from("venda_ponto").select("id,reserva_id,estado,etapa,conferencia_em,pagar_na_retirada,cancelamento_em")
    : db.from("venda_ponto").select("id,reserva_id,estado");
  const [revisoes, pedidos] = await Promise.all([
    operacao ? db.from("revisao_kit").select("reserva").eq("familia", familia).in("reserva", ids) : null,
    vendas.eq("familia", familia).in("reserva_id", ids).neq("estado", "cancelado"),
  ]);

  return (
    <section className="reserva-bloco reserva-separados">
      <h2 className="reserva-titulo-bloco">Meu uniforme 2027</h2>
      {(pedidos.error || revisoes?.error) && <p role="alert">Não conseguimos atualizar todos os pedidos. Abra o kit para conferir a situação antes de continuar.</p>}
      <ul className="reserva-kits">
        {linhas.map((linha) => {
          const pedido = pedidos.data?.find(p => p.reserva_id === linha.id);
          const salvo = revisoes?.data?.some(r => r.reserva === linha.id);
          const status = pedido && situacaoDoPedido(pedido);
          const botao = pedido ? "Acompanhar pedido" : abertas && operacao ? "Continuar compra" : salvo ? "Continuar revisão" : "Revisar kit";
          return (
          <li key={linha.id} className="reserva-kit">
            <b>
              {linha.aluno} · {rotuloKit(linha.kit)}
            </b>
            <p className="reserva-kit-escola">{linha.escola}</p>
            <span className="kit-status">{pedido ? "Pedido · " + status : salvo ? "Rascunho salvo" : "Reserva · " + rotuloStatus(linha.status)}</span>
            {!pedido && <details open={!salvo}>
            <summary>Reserva original</summary>
            <dl>
              {pecasDoKit(linha.kit).map((peca) => (
                <div key={peca.chave}>
                  <dt>{linha.tamanhos[peca.chave] && `${peca.quantidade} × `}{peca.nome}</dt>
                  <dd>{rotuloTamanho(linha.tamanhos[peca.chave])}</dd>
                </div>
              ))}
              {linha.entrega ? (
                <div>
                  <dt>Como receber</dt>
                  <dd>{rotuloEntrega(linha.entrega, linha.kit, linha.tamanhos)}</dd>
                </div>
              ) : null}
            </dl>
            </details>}
            <Link className="btn-primary kit-revisar" href={pedido ? "/conta/pedidos#pedido-" + pedido.id : "/conta/uniforme/" + linha.id}
              aria-label={botao + " de " + linha.aluno}>
              {botao}
            </Link>
            {!pedido && !pedidos.error && familiaPodeExcluir(linha.status) ? (
              <ExcluirReserva id={linha.id} aluno={linha.aluno} />
            ) : null}
          </li>
          );
        })}
      </ul>
      {link ? (
        <p className="reserva-link">
          Indique outras famílias com o seu link. {textoPremioIndicacao()}
          <a href={link}>{link}</a>
        </p>
      ) : null}
    </section>
  );
}
