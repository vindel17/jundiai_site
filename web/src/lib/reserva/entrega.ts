import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { pecasDoKit, type KitGenero, type TamanhosKit } from "./kit";

/** Preferência da família. Não é compromisso: muda quando o voucher abrir. */
export const ENTREGAS = ["casa", "loja"] as const;
export type Entrega = (typeof ENTREGAS)[number];

export const FRETE_PIX = 1000;
// Limite fixo em centavos, independente dos preços do catálogo.
export const MINIMO_FRETE_GRATIS = 13400;

export function freteDaFamilia(subtotal: number, casa: boolean) {
  return casa && subtotal > 0 && subtotal < MINIMO_FRETE_GRATIS ? FRETE_PIX : 0;
}

export function eEntrega(valor: string): valor is Entrega {
  return (ENTREGAS as readonly string[]).includes(valor);
}

export function regraDoFrete() {
  return "Entrega grátis a partir de " + formatBRL(MINIMO_FRETE_GRATIS) +
    " em peças. Abaixo desse valor, o frete é de " + formatBRL(FRETE_PIX) + " por Pix.";
}

export function rotuloEntrega(entrega: Entrega, kit: KitGenero, tamanhos: TamanhosKit) {
  if (entrega === "loja") return "Retirar na loja";
  const subtotal = pecasDoKit(kit).reduce((total, p) =>
    total + (tamanhos[p.chave] ? getCatalogItem(p.catalogoId)!.priceCents * p.quantidade : 0), 0);
  return freteDaFamilia(subtotal, true)
    ? "Receber em casa, com frete de " + formatBRL(FRETE_PIX) + " por Pix"
    : "Receber em casa, com entrega grátis";
}
