import type { User } from "@supabase/supabase-js";
import { telefonesEquivalentes } from "@/lib/reserva/consultas";
import { adminConfigurado, createSupabaseAdminClient } from "@/lib/supabase/admin";

export type Atalho = { aluno: string; reserva: string; pedido: string | null };

// A família decide a qual aluno se refere esta lista. Nunca associar por nome,
// escola, valor ou semelhança das peças, inclusive no caso de irmãos.
export async function atalhosDaConta(user: User | null): Promise<Atalho[] | null> {
  if (!user?.phone_confirmed_at || !user.phone) return [];
  const fones = telefonesEquivalentes(user.phone);
  if (!fones.length || !adminConfigurado()) return null;
  const db = createSupabaseAdminClient();
  const reservas = await db.from("reserva").select("id,aluno_nome").in("telefone", fones)
    .neq("status", "cancelada").order("criado_em", { ascending: false });
  if (reservas.error) return null;
  if (!reservas.data.length) return [];
  const pedidos = await db.from("venda_ponto").select("reserva_id,id")
    .eq("familia", user.id).in("reserva_id", reservas.data.map(r => r.id)).neq("estado", "cancelado");
  if (pedidos.error) return null;
  return reservas.data.map(r => ({
    aluno: r.aluno_nome, reserva: r.id, pedido: pedidos.data.find(p => p.reserva_id === r.id)?.id ?? null,
  }));
}
