"use client";

import { useEffect, useState, useTransition } from "react";
import { diaLocal, horario, type Disponibilidade } from "@/lib/operacao/familia";
import type { Recebimento } from "@/lib/reserva/pedido";
import { consultarAgenda, remarcar } from "./familia-acoes";

export function useAgenda(canal: Recebimento, ponto: string | null) {
  const [agenda, guardar] = useState<Disponibilidade | null | undefined>();
  const [tentativa, repetir] = useState(0);
  useEffect(() => {
    let atual = true;
    consultarAgenda({ canal, ponto })
      .then(dados => { if (atual) guardar(dados); })
      .catch(() => { if (atual) guardar(null); });
    return () => { atual = false; };
  }, [canal, ponto, tentativa]);
  function recarregar() {
    guardar(undefined);
    repetir(n => n + 1);
  }
  return { agenda, recarregar };
}

export function Horarios({ agenda, recarregar, canal, anterior }: ReturnType<typeof useAgenda> & {
  canal: Recebimento; anterior?: string | null;
}) {
  const [dia, definirDia] = useState("");
  const atualizar = <button type="button" className="secundario" onClick={recarregar}>Atualizar opções</button>;
  if (agenda === undefined) return <p role="status">Consultando disponibilidade…</p>;
  if (!agenda) return <><p role="alert">Não foi possível consultar as vagas. Confira seu acesso.</p>{atualizar}</>;
  const janelas = agenda.janelas.filter(j => j.id !== anterior);
  if (!agenda.disponivel || (agenda.ativa && !janelas.length)) return (
    <>
      <p role="status" className="alerta">{anterior !== undefined ? "Sem outro horário disponível. Seu horário continua o mesmo."
        : "Sem vagas neste destino por enquanto. Você pode escolher outra forma de recebimento."}</p>
      {atualizar}
    </>
  );
  if (!agenda.ativa) return anterior !== undefined ? <p>O reagendamento está fechado.</p> : null;
  const dias = [...new Set(janelas.map(j => diaLocal(j.inicio)))];
  const escolhido = dias.includes(dia) ? dia : dias[0];
  const opcoes = janelas.filter(j => diaLocal(j.inicio) === escolhido);
  return (
    <div className="uj-horarios">
      <strong>{canal === "loja" ? "Atualizar a previsão anterior" : "Escolha a saída da central"}</strong>
      <p>{canal === "loja" ? "A previsão ajuda a equipe a se organizar. Venha quando preferir durante o funcionamento da loja."
        : "Esta é a previsão de saída do pacote. O horário de chegada depende do transporte."}</p>
      <div className="uj-horarios-campos">
        <label>Dia
          <select value={escolhido} onChange={e => definirDia(e.target.value)}>
            {dias.map(d => <option key={d} value={d}>{d.split("-").reverse().join("/")}</option>)}
          </select>
        </label>
        <label>Horário
          <select key={escolhido} name="janela" required defaultValue="">
            <option value="">Selecione</option>
            {opcoes.map(j => <option key={j.id} value={j.id}>{horario(j.inicio, j.fim).split(" · ")[1]}</option>)}
          </select>
        </label>
      </div>
      {atualizar}
    </div>
  );
}

function EscolherOutro({ venda, anterior, fechar }: { venda: string; anterior: string | null; fechar: () => void }) {
  const opcoes = useAgenda("loja", null);
  const [pendente, iniciar] = useTransition();
  const [erro, informar] = useState("");
  const habilitado = opcoes.agenda?.ativa && opcoes.agenda.janelas.some(j => j.id !== anterior);
  return (
    <form onSubmit={e => {
      e.preventDefault();
      const janela = new FormData(e.currentTarget).get("janela");
      iniciar(async () => {
        const resposta = await remarcar({ venda, anterior, janela }).catch(() => "Verifique seus pedidos antes de tentar de novo.");
        if (resposta === "ok") fechar();
        else { informar(resposta); opcoes.recarregar(); }
      });
    }}>
      <Horarios {...opcoes} canal="loja" anterior={anterior} />
      {erro && <p role="alert">{erro}</p>}
      {habilitado && <button disabled={pendente}>{pendente ? "Aguarde…" : "Confirmar novo horário"}</button>}
    </form>
  );
}

export function Remarcar({ venda, anterior }: { venda: string; anterior: string | null }) {
  const [aberto, abrir] = useState(false);
  const [salvou, confirmar] = useState(false);
  return (
    <>
      {salvou && <p role="status" className="salvo">Horário atualizado.</p>}
      <button className="secundario" type="button" aria-expanded={aberto}
        onClick={() => { abrir(!aberto); confirmar(false); }}>
        {aberto ? "Manter horário atual" : anterior ? "Mudar horário da retirada" : "Escolher horário da retirada"}
      </button>
      {aberto && <EscolherOutro venda={venda} anterior={anterior} fechar={() => { abrir(false); confirmar(true); }} />}
    </>
  );
}
