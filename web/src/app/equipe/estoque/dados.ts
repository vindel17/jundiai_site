import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { lerProcuraPeriodo } from "@/lib/estoque/registro";
import type { Gestao } from "@/lib/estoque/planejamento";

// Usar só depois da autorização de administrador. A demanda tem caminho próprio
// durante a instalação do banco e uma indisponibilidade não vira zero.
export async function carregarGestao() {
  const [posicao, procura] = await Promise.all([
    (async () => {
      const { data, error } = await createSupabaseAdminClient().rpc("gestao_estoque");
      if (error || !data?.config || !Array.isArray(data?.grade))
        return { gestao: null, instalar: error?.code === "PGRST202" };
      return { gestao: data as Gestao, instalar: false };
    })().catch(() => ({ gestao: null, instalar: false })),
    lerProcuraPeriodo(7).then(r => r.linhas).catch(() => null),
  ]);
  return { ...posicao, procura };
}
