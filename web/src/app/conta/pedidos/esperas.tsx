import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AcaoFila } from "@/app/pontos/fila";

export const dataLoja = (valor: string) => new Date(valor).toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
type Espera = {
  id: string; sku: string; deseja: number; parcial: boolean; estado: string;
  oferta: string | null; qtd: number | null; ate: string | null;
};

export async function Esperas({ familia }: { familia: string }) {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("minhas_esperas", { p_familia: familia });
  if (error?.code === "PGRST202") return null;
  if (error) return <p role="alert">Não foi possível atualizar a fila de reposição. Tente novamente.</p>;
  if (!data?.length) return null;
  return <section>
    <h2>Reservar quando chegar</h2>
    {(data as Espera[]).map(f => {
      const [modelo, tamanho] = f.sku.split(":");
      const peca = getCatalogItem(modelo);
      if (!peca) return null;
      return <article key={f.id}>
        <h3>{peca.name} · tam. {tamanho} · {f.deseja} na fila</h3>
        {f.oferta && f.qtd && f.ate ? <>
          <p>Guardamos {f.qtd} para você até <strong>{dataLoja(f.ate)}</strong>. Total de {formatBRL(f.qtd * peca.priceCents)}.
            {f.deseja > f.qtd && ` As outras ${f.deseja - f.qtd} continuam na fila.`}</p>
          <p>Pagamento na loja. Aguarde a mensagem de sacola pronta. A guarda vai até o fechamento do próximo dia de atendimento depois da entrega desse aviso.</p>
          <AcaoFila campos={{ acao: "aceitar", fila: f.id, sku: f.sku, oferta: f.oferta, qtd: f.qtd }}
            rotulo="Reservar sem pagamento" sucesso="Pedido recebido. Aguarde a confirmação de sacola pronta.">
            <label>Primeiro nome do aluno<input name="aluno" maxLength={120} required /></label>
            <label>Escola<input name="escola" minLength={2} maxLength={150} required /></label>
          </AcaoFila>
        </> : f.estado === "pausa" ? <>
          <p>O aviso não teve entrega confirmada. Sua prioridade foi preservada.</p>
          <AcaoFila campos={{ acao: "retomar", fila: f.id }} rotulo="Retomar a espera" sucesso="Espera retomada." />
        </> : <p>Aguardando disponibilidade. {f.parcial ? "Você aceita parte da quantidade." : "Você prefere a quantidade completa."}</p>}
        <AcaoFila campos={{ acao: "sair", fila: f.id }} rotulo="Sair da fila e liberar a oferta" sucesso="Solicitação encerrada." />
      </article>;
    })}
  </section>;
}
