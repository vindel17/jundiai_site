import Link from "next/link";
import { Formulario } from "../pontos/controles";
import {
  documentos,
  estados,
  type Parceiro,
  type TipoDocumento,
} from "@/lib/pontos/jornada";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatBRL } from "@/data/catalogo";
import { todasVendas } from "@/lib/pontos/dados";
import { Limites } from "./limites";
import { Upload } from "./upload";

export async function Cadastro({ p, etapa }: { p?: Parceiro; etapa?: string }) {
  const db = createSupabaseAdminClient();
  const docs = p
    ? (
        await db
          .from("ponto_documento")
          .select("tipo")
          .eq("ponto", p.id)
          .throwOnError()
      ).data
    : [];
  const ajuste = p?.estado === "correcao" ? p.corrigir : null;
  const etapaAtual = !p
    ? "dados"
    : ajuste && ajuste !== "dados"
      ? etapa === "revisao"
        ? "revisao"
        : "documentos"
      : etapa === "dados" || !p.cnpj || (ajuste === "dados" && !etapa)
        ? "dados"
        : etapa === "local" || !p.cep
          ? "local"
          : !ajuste && (etapa === "documentos" || docs.length < 3)
            ? "documentos"
            : "revisao";
  const passos = ["dados", "local", "documentos", "revisao"];
  return (
    <>
      <small>
        Etapa {passos.indexOf(etapaAtual) + 1} de 4 ·{" "}
        {ajuste ? "Correção solicitada" : "Cadastro do comércio"}
      </small>
      {p?.motivo && <p className="alerta">{p.motivo}</p>}
      {etapaAtual === "dados" ? (
        <section>
          <h1>Quem é o responsável?</h1>
          <p>
            Os dados ficam salvos a cada etapa. Volte com este mesmo WhatsApp
            para continuar.
          </p>
          <Formulario acao="identificar" rotulo="Salvar e continuar">
            {(["responsavel", "nome", "razao", "cnpj", "email"] as const).map(
              (k) => (
                <label key={k}>
                  {
                    {
                      responsavel: "Nome completo",
                      nome: "Nome público do comércio",
                      razao: "Razão social",
                      cnpj: "CNPJ",
                      email: "E-mail administrativo (opcional)",
                    }[k]
                  }
                  <input
                    name={k}
                    type={k === "email" ? "email" : "text"}
                    minLength={2}
                    maxLength={k === "cnpj" ? 18 : 150}
                    required={k !== "email"}
                    defaultValue={p?.[k] ?? ""}
                  />
                </label>
              ),
            )}
          </Formulario>
        </section>
      ) : p && etapaAtual === "local" ? (
        <section>
          <h1>Seu ponto em Jundiaí</h1>
          <Formulario
            campos={{ ponto: p.id }}
            acao="local"
            rotulo="Salvar e continuar"
          >
            <label>
              CEP
              <input
                name="cep"
                required
                pattern="[0-9]{5}-?[0-9]{3}"
                inputMode="numeric"
                defaultValue={p.cep ?? ""}
              />
            </label>
            <label>
              Rua, número e complemento
              <input
                name="endereco"
                required
                minLength={2}
                maxLength={150}
                defaultValue={p.endereco}
              />
            </label>
            <label>
              Bairro
              <input
                name="bairro"
                required
                minLength={2}
                maxLength={150}
                defaultValue={p.bairro}
              />
            </label>
            <Limites p={p} />
          </Formulario>
          <Link href="?etapa=dados">Voltar aos dados</Link>
        </section>
      ) : p && etapaAtual === "documentos" ? (
        <section>
          <h1>Documentos e fotos</h1>
          <p>
            Para conferir a empresa e o espaço, envie JPG, PNG ou WebP de até 5
            MB. O comprovante também pode ser PDF. Evite pessoas e dados de
            clientes nas fotos.
          </p>
          <p>Somente o responsável e a gestão têm acesso aos arquivos.</p>
          {(Object.keys(documentos) as TipoDocumento[])
            .filter((k) => !ajuste || ajuste === k)
            .map((k) => (
              <Upload
                key={k}
                tipo={k}
                ponto={p.id}
                enviado={docs.some((d) => d.tipo === k)}
              />
            ))}
          {docs.length === 3 && (
            <Link className="principal" href="?etapa=revisao">
              Revisar cadastro
            </Link>
          )}
          {(!ajuste || ajuste === "dados") && (
            <Link href="?etapa=local">Rever endereço</Link>
          )}
        </section>
      ) : null}
      {p && etapaAtual === "revisao" && (
        <section>
          <h1>Confira seu cadastro</h1>
          <p>
            {p.responsavel} · {p.razao} · {p.cnpj} · {p.email}
          </p>
          <h2>O que as famílias verão</h2>
          <p>
            {p.nome} · {p.endereco}, {p.bairro} · {p.horario}
          </p>
          <p>
            Capacidade declarada de {p.diario} entradas por dia e {p.capacidade}{" "}
            pacotes guardados.
          </p>
          {(!ajuste || ajuste === "dados") && (
            <Link href="?etapa=dados">Editar cadastro</Link>
          )}
          {ajuste !== "dados" && (
            <Link href="?etapa=documentos">Conferir arquivos</Link>
          )}
          <h2>Condições da parceria</h2>
          <p>
            A central recebe o pagamento, separa os pedidos e envia a grade de
            prova. Você guarda as amostras e os pacotes, confirma entradas,
            confere o código na retirada e recebe trocas embaladas com etiqueta.
          </p>
          <p>
            Por entrega concluída, você recebe R$ 4 por pacote direto ou 5% da
            venda indicada pelo seu link com retirada no seu ponto. As
            modalidades não se somam. Combine a data de repasse com a gestão
            antes da ativação.
          </p>
          <p>
            Pause ou encerre quando quiser. Novas encomendas param
            imediatamente. Se houver pendências, a gestão combina a conclusão ou
            coleta e a devolução das amostras.
          </p>
          <Link href="/privacidade">Política de privacidade</Link>
          <Formulario
            acao="enviar"
            campos={{ ponto: p.id }}
            rotulo={ajuste ? "Reenviar para análise" : "Enviar para análise"}
          >
            <label className="aceite">
              <input type="checkbox" value="sim" name="aceite" required />
              Li e aceito as condições da parceria e confirmo os dados do
              comércio.
            </label>
          </Formulario>
        </section>
      )}
      {p && (
        <Formulario
          acao="sair"
          campos={{ ponto: p.id }}
          rotulo="Retirar candidatura"
          confirmar="Retirar o cadastro da seleção?"
        />
      )}
    </>
  );
}

export async function Acompanhamento({ p }: { p: Parceiro }) {
  const encerrado = p.estado === "inativo";
  const db = createSupabaseAdminClient();
  const valores = encerrado
    ? await todasVendas((i, f) =>
        db
          .from("venda_ponto")
          .select("id,comissao,entregue")
          .eq("ponto", p.id)
          .eq("estado", "entregue")
          .order("id")
          .range(i, f)
          .throwOnError(),
      )
    : [];
  return (
    <section>
      <small>Protocolo {p.protocolo.slice(0, 8).toUpperCase()}</small>
      <h1>{estados[p.estado]}</h1>
      <h2>{p.nome}</h2>
      <p>
        {encerrado
          ? "Novas encomendas bloqueadas. Combine a devolução de amostras e o acerto de créditos com a gestão."
          : p.estado === "espera"
            ? "A equipe acompanha a procura na região. Seu ponto ainda não recebe pedidos."
            : p.estado === "recusado"
              ? "Você pode solicitar uma revisão da decisão."
              : "Recebemos seu cadastro. Acompanhe por aqui a conferência dos documentos, do espaço e da rota."}
      </p>
      {p.motivo && !encerrado && <p>{p.motivo}</p>}
      {p.estado === "recusado" && (
        <Formulario
          acao="revisao"
          campos={{ ponto: p.id }}
          rotulo="Pedir revisão"
        >
          <label>
            O que devemos rever?
            <input required name="motivo" minLength={2} maxLength={150} />
          </label>
        </Formulario>
      )}
      {encerrado ? (
        <>
          <p>
            Encerramento registrado em{" "}
            {new Date(p.atualizado).toLocaleDateString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}
            .
          </p>
          <details>
            <summary>
              Créditos históricos ·{" "}
              {formatBRL(valores.reduce((s, v) => s + v.comissao, 0))}
            </summary>
            {valores.map((v) => (
              <p key={v.id}>
                #{v.id.slice(0, 8)} · {formatBRL(v.comissao)}
              </p>
            ))}
          </details>
          <Formulario
            acao="reabrir"
            campos={{ ponto: p.id }}
            rotulo="Iniciar nova candidatura"
          />
        </>
      ) : (
        <Formulario
          acao="sair"
          campos={{ ponto: p.id }}
          rotulo="Retirar candidatura"
          confirmar="Deseja retirar a candidatura?"
        />
      )}
    </section>
  );
}
