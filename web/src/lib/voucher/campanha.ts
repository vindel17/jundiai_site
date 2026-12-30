import { reservaAberta } from "@/lib/reserva/kit";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { APLICATIVO_VOUCHER, COMPRAS_VOUCHER_LABEL } from "./fatos";

/** A data orienta a navegação. A autorização de pagamento vem da operadora. */
export function campanha(agora = new Date()) {
  if (reservaAberta(agora)) {
    return {
      fase: "reservas",
      href: "/reserva",
      acao: "Reservar o kit",
      orientacao: `A pré-reserva é gratuita e opcional. Ela registra suas escolhas sem separar as peças. As compras com o voucher começam em ${COMPRAS_VOUCHER_LABEL}.`,
    } as const;
  }
  if (!comprasAbertas(agora)) {
    return {
      fase: "preparacao",
      href: "/comprar",
      acao: "Montar minha lista",
      orientacao: `As reservas terminaram. Você pode escolher as peças agora, mesmo sem reserva. O uso do voucher começa em ${COMPRAS_VOUCHER_LABEL}.`,
    } as const;
  }
  return {
    fase: "compras",
    href: "/comprar",
    acao: "Montar meu pedido",
    orientacao: `Escolha as peças mesmo sem reserva. Para usar o voucher, consulte o saldo no ${APLICATIVO_VOUCHER} e pague com o QR Code na loja credenciada.`,
  } as const;
}

export type Campanha = ReturnType<typeof campanha>;
