import type { PedidoLine } from "@/lib/pedido-state";

// Chamar só em escolha explícita, inclusive de tamanho sem saldo. Não observar
// a montagem do componente nem os valores padrão preenchidos pelo formulário.
export function procurar(itens: readonly PedidoLine[]) {
  if (typeof window === "undefined" || !itens.length) return;
  void fetch("/api/procura", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(itens.map(({ itemId, tamanho, qty }) => ({ itemId, tamanho, qty }))),
    keepalive: true,
  }).catch(() => undefined);
}
