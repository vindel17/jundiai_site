import { Formulario } from "@/app/pontos/controles";
import { Prazo } from "@/app/pontos/prazo";

export function Pagamento({ venda, agora }: { agora: number; venda: {
  id: string; ponto: string | null; expira_em: string | null; conferencia_em: string | null;
} }) {
  const campos = { venda: venda.id, ...(venda.ponto ? { ponto: venda.ponto } : {}) };
  const acoes = (
    <>
      <Formulario acao="pagar"
        campos={venda.ponto ? campos : { ...campos, quantidade: 1 }}
        rotulo={venda.ponto ? "Confirmar pagamento e gerar etiquetas" : "Confirmar pagamento"}
        confirmar="Você conferiu o pagamento e os dados do pedido?">
        {venda.ponto && (
          <label>Pacotes
            <input name="quantidade" type="number" min={1} max={100} defaultValue={1} required />
          </label>
        )}
      </Formulario>
      <Formulario acao="cancelar" campos={campos} rotulo="Cancelar pedido"
        confirmar="O pagamento não foi recebido? Cancelar libera as peças para outra família." />
    </>
  );
  if (venda.conferencia_em) return (
    <>
      <p>Pagamento em conferência. O estoque fica reservado até você confirmar ou cancelar.</p>
      {acoes}
    </>
  );
  if (!venda.expira_em) return <><p>Pedido anterior ao controle de reservas.</p>{acoes}</>;
  return (
    <Prazo fim={venda.expira_em} servidor={agora}>
      <Formulario acao="conferir" campos={campos} rotulo="Iniciar conferência do pagamento"
        confirmar="Manter as peças reservadas até a equipe confirmar ou cancelar?" />
      {acoes}
    </Prazo>
  );
}
