import { etapas, type Etapa } from "@/lib/operacao/familia";
import { situacoes } from "@/lib/pontos/regras";

export function situacaoDoPedido(v: {
  estado: keyof typeof situacoes; etapa?: Etapa | null; pagar_na_retirada?: boolean;
  cancelamento_em?: string | null; expirou_em?: string | null; conferencia_em?: string | null;
}) {
  if (v.cancelamento_em) return "Cancelamento solicitado";
  if (v.expirou_em) return "Prazo expirado";
  if (v.estado === "pagamento") {
    if (v.conferencia_em) return "Pagamento em conferência";
    if (v.pagar_na_retirada && v.etapa === "fila") return "Pedido recebido";
    if (v.pagar_na_retirada && v.etapa === "pronto") return "Sacola pronta para pagar e retirar";
  }
  return v.etapa && v.estado !== "cancelado" ? etapas[v.etapa] : situacoes[v.estado];
}
