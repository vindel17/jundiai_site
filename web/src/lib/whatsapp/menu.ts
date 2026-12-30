import { enviarLista } from "./enviar";
import { campanha } from "@/lib/voucher/campanha";
import { ID } from "./intencao";
import type { ResultadoTurno, Sessao } from "./sessao";

export async function mostrarMenu(sessao: Sessao): Promise<ResultadoTurno> {
  const etapa = campanha();
  const aberta = etapa.fase === "reservas";
  const comprar = {
    id: ID.menuComprar,
    titulo: aberta ? "Comprar" : etapa.acao,
    descricao: "Ver peças, tamanhos e kits pelo WhatsApp",
  };
  await enviarLista(
    sessao.waId,
    "Oi! Como podemos ajudar? Você pode montar sua lista por aqui ou vir direto à loja, sem marcar horário.",
    "Ver opções",
    [
      aberta ? {
        id: ID.menuReservar,
        titulo: "Reservar uniforme",
        descricao: "Escolher tamanhos, sem pagar agora",
      } : comprar,
      ...(etapa.fase === "compras" ? [{
        id: ID.menuPedido, titulo: "Meus pedidos", descricao: "Acompanhar a separação, a entrega ou uma troca",
      }] : []),
      {
        id: ID.menuMinhasReservas,
        titulo: "Minhas reservas",
        descricao: aberta ? "Ver e ajustar o que você reservou" : "Consultar o que você reservou",
      },
      ...(aberta ? [comprar] : []),
      {
        id: ID.menuBeneficios,
        titulo: aberta ? "Meus benefícios" : "Minhas indicações",
        descricao: aberta ? "Indicação e camisetas" : "Ajuda com indicações anteriores",
      },
      {
        id: ID.menuAtendente,
        titulo: "Falar com atendente",
        descricao: "Voucher, reserva e dúvidas da loja",
      },
    ],
  );
  return { passo: "menu", dados: {} };
}
