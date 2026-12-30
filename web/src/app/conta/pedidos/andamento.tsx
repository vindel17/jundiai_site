import { QR } from "@/app/pontos/controles";
import { Remarcar } from "@/app/pontos/agenda";
import { horario, progresso, type Etapa, type Janela } from "@/lib/operacao/familia";
import { SITE } from "@/lib/constants";
import { APLICATIVO_VOUCHER } from "@/lib/voucher/fatos";
import { AtualizarPedidos } from "./atualizar";
import type { Recebimento } from "@/lib/reserva/pedido";

type Pedido = {
  id: string;
  canal: Recebimento;
  etapa: Etapa;
  retirada: string;
  etiquetas: string[];
  recebidos: string[];
  rastreio: string | null;
  transporte: string | null;
  pagar_na_retirada?: boolean;
  pago?: string | null;
  conferencia_em?: string | null;
};

export function Andamento({ pedido: p, janela, agenda, agora }: {
  pedido: Pedido; janela?: Janela; agenda: boolean; agora: number;
}) {
  const livre = !!p.pagar_na_retirada;
  const { passos, atual } = progresso(p.etapa, p.canal, livre, !!p.pago);
  const loja = p.canal === "loja";
  const pronto = p.etapa === "pronto";
  const vencida = janela && Date.parse(janela.fim) < agora;
  const podeRemarcar = loja && !livre && !!janela && agenda && ["fila", "separacao", "pronto"].includes(p.etapa);
  return (
    <div className="uj-andamento">
      {atual >= 0 && <ol aria-label="Etapas do pedido">
        {passos.map((s, i) => <li key={s.texto} aria-current={i === atual ? "step" : undefined}
          data-feita={i < atual || p.etapa === "entregue"}>{s.texto}</li>)}
      </ol>}
      {loja && <p>{SITE.enderecoLoja}
        {process.env.HORARIO_LOJA?.trim() && <><br />{process.env.HORARIO_LOJA.trim()}</>}
      </p>}
      {janela && p.etapa !== "entregue" && (loja || !["pronto","transito","ocorrencia"].includes(p.etapa)) && (
        <p><strong>{loja ? "Previsão registrada anteriormente" : "Saída prevista da central"} · {horario(janela.inicio, janela.fim)}</strong>
          {loja && " A retirada é livre durante o funcionamento da loja."}</p>
      )}
      {["fila", "separacao", "expedicao"].includes(p.etapa) && (
        <p>{p.etapa === "fila" ? "O pedido entrou na fila de separação."
          : p.etapa === "separacao" ? "A equipe está conferindo as peças." : "Já conferimos os pacotes."}
          {" "}{loja ? "Aqui você acompanha quando a sacola estiver pronta. Se quiser experimentar as peças ou conversar com a gente, venha à loja."
            : p.canal === "ponto" ? "Aguarde a chegada de todos os volumes ao ponto." : "Você poderá acompanhar o envio aqui."}</p>
      )}
      {p.etapa === "transito" && (p.canal === "ponto" ? (
        <p>Pacotes recebidos pelo ponto · {p.recebidos.length} de {p.etiquetas.length}. Aguarde a liberação da retirada.</p>
      ) : <p>Transporte · {p.transporte}<br />Referência do envio · <strong>{p.rastreio}</strong></p>)}
      {p.etapa === "ocorrencia" && <p className="alerta">A equipe está verificando um problema no pedido. Acompanhe por aqui. Não refaça a compra.</p>}
      {podeRemarcar && vencida && <p>Seu pedido continua válido. Venha no horário de atendimento que preferir.</p>}
      {podeRemarcar && <Remarcar venda={p.id} anterior={janela?.id ?? null} />}
      {livre && !pronto && ["fila","separacao"].includes(p.etapa) && (
        <p>Suas peças estão reservadas. O pagamento é na loja, sem hora marcada.
          {process.env.PONTOS_FILA_ATIVA === "1" && process.env.WHATSAPP_SACOLA_TEMPLATE?.trim()
            ? " Vamos avisar pelo WhatsApp quando estiver tudo conferido." : ""}</p>
      )}
      {pronto && livre && !p.pago && (
        <div className="uj-horarios">
          {!p.conferencia_em ? (
            <>
              <strong>Sua sacola está pronta e conferida!</strong>
              <p>Venha quando for melhor para sua família, durante o funcionamento da loja.
                Mostre este QR no caixa para localizar o pedido e pague pelo {APLICATIVO_VOUCHER}.</p>
              <QR valor={"UJ-PEDIDO-" + p.id} />
            </>
          ) : <p>O caixa está conferindo o pagamento. Se já houve débito, não pague de novo.</p>}
          <p>Após a confirmação, o código de retirada aparece aqui.</p>
          <AtualizarPedidos acompanhar={false} />
        </div>
      )}
      {pronto && (!livre || p.pago) && <div className="uj-codigo-retirada">
        {livre && <p>Pagamento confirmado. Tudo certo para levar a sacola!</p>}
        <strong>Seu código de retirada</strong>
        <QR valor={p.retirada} />
        <p>Apresente só no balcão, ao receber {p.etiquetas.length === 1 ? "1 pacote" : p.etiquetas.length + " pacotes"}.</p>
      </div>}
    </div>
  );
}
