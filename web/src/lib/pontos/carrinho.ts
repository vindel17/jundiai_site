import { getCatalogItem, TAMANHOS, type Tamanho } from "@/data/catalogo";
import { draftVazio } from "@/lib/pedido-rascunho";
export function lerSelecao(valor?: string) {
  if (!valor || typeof valor !== "string" || valor.length > 300) return;
  const draft = draftVazio();
  for (const parte of valor.split(",")) {
    const [id, tamanho, qtd, extra] = parte.split(":");
    if (
      extra !== undefined ||
      !getCatalogItem(id) ||
      draft[id].selected ||
      !TAMANHOS.includes(tamanho as Tamanho) ||
      !/^([1-9]|1[0-9]|20)$/.test(qtd)
    )
      return;
    draft[id] = {
      selected: true,
      tamanho: tamanho as Tamanho,
      qty: Number(qtd),
    };
  }
  return draft;
}
