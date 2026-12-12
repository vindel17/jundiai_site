import type { Parceiro } from "@/lib/pontos/jornada";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Formulario } from "../pontos/controles";
import { Limites } from "./limites";

export async function Equipe({ p }: { p: Parceiro }) {
  const { data } = await createSupabaseAdminClient()
    .from("ponto_atendente")
    .select("nome,telefone")
    .eq("ponto", p.id)
    .throwOnError();
  return (
    <details>
      <summary>Minha equipe · {data.length}</summary>
      <p>
        Atendentes entram com o próprio WhatsApp para conferir pedidos,
        entregas, estoque e trocas. Confira o número antes de liberar o acesso.
      </p>
      {data.map((a) => (
        <div className="linha" key={a.telefone}>
          <b>
            {a.nome} · +{a.telefone}
          </b>
          <Formulario
            acao="revogar"
            campos={{ ponto: p.id, telefone: a.telefone }}
            rotulo="Revogar acesso"
            confirmar="Remover acesso desta pessoa?"
          />
        </div>
      ))}
      {p.estado !== "saida" && (
        <Formulario
          acao="atendente"
          campos={{ ponto: p.id }}
          rotulo="Autorizar atendente"
          confirmar="Liberar o balcão para este WhatsApp?"
        >
          <label>
            Nome
            <input name="nome" required minLength={2} maxLength={150} />
          </label>
          <label>
            WhatsApp com DDD
            <input name="telefone" type="tel" required />
          </label>
        </Formulario>
      )}
    </details>
  );
}
export function Preparacao({ p }: { p: Parceiro }) {
  return (
    <section>
      <small>Cadastro aprovado</small>
      <h1>Prepare seu ponto</h1>
      <p>
        Seu comércio ficará fora da lista pública até a confirmação de
        prontidão.
      </p>
      {p.motivo && <p>{p.motivo}</p>}
      {!p.pronto ? (
        <>
          <h2>Dados para repasse</h2>
          {p.pix && (
            <p>
              Dados salvos. Aguardando conferência da gestão, entrega da grade e
              treinamento.
            </p>
          )}
          <Formulario
            acao="repasse"
            campos={{ ponto: p.id }}
            rotulo="Salvar dados de repasse"
          >
            <label>
              Titular
              <input
                required
                minLength={2}
                maxLength={150}
                name="titular"
                defaultValue={p.titular ?? ""}
              />
            </label>
            <label>
              Chave Pix
              <input
                required
                name="pix"
                minLength={2}
                maxLength={150}
                defaultValue={p.pix ?? ""}
              />
            </label>
          </Formulario>
        </>
      ) : (
        <>
          <p>Grade informada pela central · {p.amostras}</p>
          <p>
            {p.horario} · até {p.diario} entradas por dia e {p.capacidade}{" "}
            pacotes guardados.
          </p>
          <Formulario
            acao="publicar"
            campos={{ ponto: p.id }}
            rotulo="Estou pronto para receber encomendas"
          >
            <label className="aceite">
              <input type="checkbox" name="confirmado" value="sim" required />
              Recebi a grade e o treinamento. Conferi a rota e combinei os
              repasses com a gestão.
            </label>
          </Formulario>
        </>
      )}
    </section>
  );
}
export function Disponibilidade({
  p,
  pendencias,
}: {
  p: Parceiro;
  pendencias: number;
}) {
  const campos = { ponto: p.id };
  if (p.estado === "saida")
    return (
      <section>
        <h2>Encerramento em andamento</h2>
        <p>
          A gestão recebeu sua solicitação. Nenhuma nova encomenda será aceita.
          Continue atendendo os pedidos e trocas pendentes.
        </p>
        {p.coleta ? (
          <p>Coleta solicitada. Aguarde a confirmação da central.</p>
        ) : (
          <Formulario
            acao="coleta"
            campos={campos}
            rotulo="Preciso que a equipe recolha os pacotes"
          />
        )}
      </section>
    );
  return (
    <section>
      <h2>Disponibilidade</h2>
      {p.estado !== "preparo" && (
        <>
          <p>
            {p.estado === "pausado"
              ? "Seu ponto está pausado. Os pedidos existentes continuam disponíveis."
              : "Você pode pausar agora e retomar quando quiser."}
          </p>
          <Formulario
            acao={p.estado === "pausado" ? "retomar" : "pausar"}
            campos={campos}
            rotulo={
              p.estado === "pausado"
                ? "Retomar encomendas"
                : "Pausar novas encomendas"
            }
            confirmar={
              p.estado === "pausado"
                ? "Voltar a receber pedidos?"
                : "Parar imediatamente de receber novas encomendas e trocas?"
            }
          />
          <details>
            <summary>Horários e capacidade</summary>
            <Formulario acao="limites" campos={campos} rotulo="Atualizar">
              <Limites p={p} />
            </Formulario>
          </details>
        </>
      )}
      <details>
        <summary>Encerrar parceria</summary>
        <p>
          {pendencias} pedidos e trocas em aberto. Novas entradas param na hora.
          Se houver pendências, a gestão acompanha a conclusão ou coleta. Sem
          pendências, a saída é imediata.
        </p>
        <Formulario
          acao="sair"
          campos={campos}
          rotulo="Parar agora e encerrar parceria"
          confirmar="Confirma o encerramento da parceria?"
        />
      </details>
    </section>
  );
}
