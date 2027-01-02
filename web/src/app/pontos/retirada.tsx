"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Local, Saldos } from "@/lib/pontos/regras";
import type { PedidoState } from "@/lib/pedido-state";
import { validatePedido } from "@/lib/pedido-state";
import { getCatalogItem } from "@/data/catalogo";
import { EntrarNaFila } from "./fila";
import { Formulario } from "./controles";
import { Horarios, useAgenda } from "./agenda";
import { consultarGuarda } from "./familia-acoes";
import { SITE } from "@/lib/constants";
import type { Recebimento } from "@/lib/reserva/pedido";

function EnderecoEntrega() {
  return (
    <>
      <h2>Endereço de entrega</h2>
      <label>Nome do adulto que vai receber
        <input name="destinatario" autoComplete="shipping name" minLength={2} maxLength={100} required />
      </label>
      <label>CEP
        <input name="cep" autoComplete="shipping postal-code" inputMode="numeric"
          pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000" maxLength={9} required />
      </label>
      <label>Rua ou avenida
        <input name="logradouro" autoComplete="shipping address-line1" minLength={2} maxLength={150} required />
      </label>
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <label>Número<input name="numero" maxLength={15} required /></label>
        <label>Complemento (opcional)
          <input name="complemento" autoComplete="shipping address-line2" maxLength={100} />
        </label>
      </div>
      <label>Bairro<input name="bairro" minLength={2} maxLength={100} required /></label>
      <div className="grid grid-cols-[3fr_1fr] gap-3">
        <label>Cidade
          <input name="cidade" defaultValue="Jundiaí" autoComplete="shipping address-level2" minLength={2} maxLength={100} required />
        </label>
        <label>UF
          <input name="uf" defaultValue="SP" autoComplete="shipping address-level1" minLength={2} maxLength={2} required />
        </label>
      </div>
    </>
  );
}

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

const adiantar = "Pedir separação e pagar na loja";

function SeparacaoLoja({ campos, fila }: { campos: Record<string, string | number>; fila: boolean }) {
  const [disponivel, definir] = useState<boolean | null>();
  const [tentativa, repetir] = useState(0);
  useEffect(() => {
    let atual = true;
    consultarGuarda().catch(() => null).then(valor => { if (atual) definir(valor); });
    return () => { atual = false; };
  }, [tentativa]);
  if (disponivel === undefined) return <p role="status">Consultando a disponibilidade de separação…</p>;
  if (!disponivel) return (
    <>
      <p role="status">{disponivel === null ? "Não conseguimos consultar a separação agora."
        : "A separação antecipada está pausada no momento."} Sua lista continua salva, sem reserva de estoque.
        Você pode trazê-la à loja e escolher as peças com a gente.</p>
      <button type="button" className="secundario" onClick={() => {
        definir(undefined);
        repetir(n => n + 1);
      }}>Consultar de novo</button>
    </>
  );
  return (
    <Formulario acao="pedido" rotulo={adiantar} campos={campos}>
      <p>Ao confirmar, reservamos as peças e colocamos seu pedido na fila de separação.
        Acompanhe em <Link href="/conta/pedidos">Meus pedidos</Link>. Você paga com o voucher na loja.</p>
      {fila && <p>Após a entrega do aviso de sacola pronta, a guarda vai até o fechamento do próximo dia de atendimento. Veja o prazo em Meus pedidos antes de sair.</p>}
      <p>Se mudar de ideia, cancele em Meus pedidos para liberar as peças para outra família.</p>
    </Formulario>
  );
}

function Confirmar({ canal, ponto, campos }: {
  canal: Exclude<Recebimento, "loja">; ponto: string | null; campos: Record<string, string | number>;
}) {
  const opcoes = useAgenda(canal, ponto);
  return (
    <Formulario acao="pedido" rotulo="Confirmar e reservar por 30 min" campos={campos}
      bloqueado={!opcoes.agenda?.disponivel}>
      <Horarios canal={canal} {...opcoes} />
      {canal === "casa" && <EnderecoEntrega />}
      {opcoes.agenda?.disponivel && (
        <p>Ao confirmar, as peças ficam reservadas por <strong>30 minutos</strong>.
          Se for usar o voucher, guarde a lista e confirme quando já estiver na loja credenciada.
          O pagamento é feito no aplicativo oficial. Em Meus pedidos, você terá um código para o caixa.</p>
      )}
    </Formulario>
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
  fila = false,
  canal,
  reservaId,
  versao,
  venda,
}: {
  pedido: PedidoState;
  pontos: Local[];
  saldos: Saldos;
  local?: string;
  mudar: (id: string) => void;
  logado: boolean;
  revisado?: boolean;
  fila?: boolean;
  canal: "casa" | "loja" | "ponto";
  reservaId?: string;
  versao?: number;
  venda: string;
}) {
  const [mostrarErro, setMostrarErro] = useState(false);
  const erro = validatePedido(pedido);
  const noPonto = canal === "ponto";
  const comprando = pedido.lines.filter((l) => !l.aguardando);
  if (!comprando.length) return <p>Escolha peças disponíveis antes de confirmar o pedido.</p>;
  if (noPonto && !pontos.length)
    return (
      <p>
        Não há pontos disponíveis agora.{" "}
        <Link href="/comprar">Alterar a entrega</Link>
      </p>
    );
  const faltas = comprando.filter(
    (l) => (saldos[l.itemId + ":" + l.tamanho] ?? 0) < l.qty,
  );
  const campos = {
    canal, venda, aluno: pedido.alunoNome, escola: pedido.escola,
    itens: JSON.stringify(comprando),
    ...(noPonto && local ? { ponto: local } : {}),
    ...(reservaId ? { reservaId, versao: versao ?? 0 } : {}),
  };
  return (
    <div className="pontos">
      <section>
        <h2>{noPonto ? "Retirada no ponto" : canal === "loja" ? "Retirada sem hora marcada" : "Reserva das peças"}</h2>
        {noPonto && !revisado && <Seletor pontos={pontos} valor={local} onChange={mudar} />}
        {noPonto && <p>Espere a confirmação de que todos os pacotes chegaram ao ponto antes de ir.</p>}
        {canal === "loja" && <>
          <p>Para escolher ou provar na loja, venha direto. Será um prazer receber sua família!</p>
          <p>{SITE.enderecoLoja}</p>
        </>}
        {faltas.map((l) => {
          const saldo = saldos[l.itemId + ":" + l.tamanho];
          return (
            <div key={l.itemId}>
              <p>
                {getCatalogItem(l.itemId)?.name} · Tam. {l.tamanho} ·{" "}
                {saldo === undefined ? "Em conferência" : saldo ? saldo + (saldo === 1 ? " disponível" : " disponíveis") : "Sem estoque"}
              </p>
              {saldo !== undefined && fila && logado && <EntrarNaFila key={l.itemId + l.tamanho + l.qty} sku={l.itemId + ":" + l.tamanho} qtd={l.qty} />}
              {saldo === 0 && logado && (
                <Formulario
                  acao="aviso"
                  campos={{ itemId: l.itemId, tamanho: l.tamanho }}
                  rotulo="Avise-me quando chegar"
                  sucesso="Pedido de aviso pelo WhatsApp registrado. O aviso não reserva a peça."
                />
              )}
            </div>
          );
        })}
        {faltas.length > 0 && (
          <p>Confira os itens pendentes antes de confirmar. Alterar a lista depende da sua escolha.</p>
        )}
        {!logado ? (
          <Link href="/entrar?proximo=/pedido/resumo">
            Entrar com WhatsApp para pedir ou receber avisos
          </Link>
        ) : (
          !faltas.length &&
          (!noPonto || pontos.some((p) => p.id === local)) && (
            <>
              {erro ? (
                <button onClick={() => setMostrarErro(true)}>
                  {canal === "loja" ? "Conferir meus dados" : "Confirmar e reservar por 30 min"}
                </button>
              ) : canal === "loja" ? (
                <SeparacaoLoja campos={campos} fila={fila} />
              ) : (
                <Confirmar
                  key={canal + (noPonto ? local : "")}
                  ponto={noPonto ? local! : null}
                  canal={canal}
                  campos={campos}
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
