import {
  documentos,
  estados,
  type Parceiro,
  type TipoDocumento,
} from "@/lib/pontos/jornada";
import { Formulario } from "@/app/pontos/controles";
import { ESCOLAS_VOUCHER } from "@/data/escolas";

type Evento = {
  criado: string;
  acao: string;
  detalhe: string | null;
  estado: keyof typeof estados;
  autor: string;
};
export function Analise({
  p,
  docs,
  eventos,
  reservas,
}: {
  p: Parceiro;
  docs: string[];
  eventos: Evento[];
  reservas: Record<string, number>;
}) {
  const escolas = ESCOLAS_VOUCHER.filter(
    (e) => e.bairro.toLowerCase() === p.bairro.toLowerCase(),
  );
  return (
    <>
      {p.coleta && p.estado === "saida" && (
        <p className="alerta">
          Coleta solicitada. Contate o comércio para recolher os pacotes.
        </p>
      )}
      <p>
        {p.responsavel} · {p.razao} · {p.cnpj} · {p.email}
      </p>
      {p.diario && (
        <p>
          Capacidade declarada · {p.diario} por dia e {p.capacidade} no local.
        </p>
      )}
      <details>
        <summary>Cadastro e documentos · {p.protocolo.slice(0, 8)}</summary>
        <p>
          CEP {p.cep} · Atualização em{" "}
          {new Date(p.atualizado).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          })}
        </p>
        {p.aceite && (
          <p>Aceite em {new Date(p.aceite).toLocaleDateString("pt-BR")}</p>
        )}
        {docs.map((tipo) => (
          <p key={tipo}>
            <a
              download
              href={"/api/parceiro/documento?ponto=" + p.id + "&tipo=" + tipo}
            >
              {documentos[tipo as TipoDocumento]}
            </a>
          </p>
        ))}
        {p.titular && (
          <p>
            Repasse · {p.titular} · Pix {p.pix}
          </p>
        )}
        <h2>Escolas no bairro</h2>
        {escolas.length ? (
          escolas.map((e) => (
            <p key={e.nome}>
              {e.nome} · {e.alunos} alunos · {reservas[e.nome] ?? 0} reservas
            </p>
          ))
        ) : (
          <p>Confira a região e a rota manualmente.</p>
        )}
      </details>
      {eventos.length > 0 && (
        <details>
          <summary>Histórico recente</summary>
          {eventos.slice(0, 12).map((e, i) => (
            <p key={i}>
              {new Date(e.criado).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}{" "}
              · {e.acao} · {estados[e.estado]} · {e.detalhe} · usuário{" "}
              {e.autor.slice(0, 8)}
            </p>
          ))}
        </details>
      )}
      {p.motivo && <p>{p.motivo}</p>}
      {eventos[0]?.acao === "revisao" && (
        <p>Revisão solicitada · {eventos[0].detalhe}</p>
      )}
      {["cadastro", "espera"].includes(p.estado) && (
        <Formulario
          acao="decidir"
          campos={{ ponto: p.id }}
          rotulo="Registrar decisão"
          confirmar="Confirmar decisão e comunicar o responsável?"
        >
          <label>
            Decisão
            <select name="decisao" defaultValue="" required>
              <option value="">Escolher</option>
              {p.aceite && docs.length === 3 && (
                <option value="preparo">Aprovar para preparação</option>
              )}
              <option value="correcao">Solicitar correção</option>
              <option value="espera">Aguardar demanda na região</option>
              <option value="recusado">Recusar</option>
            </select>
          </label>
          <label>
            Item a corrigir, se necessário
            <select name="tipo">
              <option value="dados">Dados do comércio</option>
              {Object.entries(documentos).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Orientação ao responsável (opcional ao aprovar)
            <input name="motivo" maxLength={400} />
          </label>
        </Formulario>
      )}
      {p.estado === "preparo" &&
        (p.pronto ? (
          <p>Preparação concluída. Aguardando ativação pelo responsável.</p>
        ) : p.pix ? (
          <Formulario
            acao="preparar"
            campos={{ ponto: p.id }}
            rotulo="Liberar ativação pelo responsável"
          >
            <label>
              Amostras entregues
              <input required name="amostras" minLength={2} maxLength={150} />
            </label>
            <label className="aceite">
              <input type="checkbox" required name="conferido" value="sim" />
              Conferi o repasse, a rota, os limites e o treinamento.
            </label>
          </Formulario>
        ) : (
          <p>Aguardando dados de repasse do responsável.</p>
        ))}
    </>
  );
}
