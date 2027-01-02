import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { enviarTemplate } from "@/lib/whatsapp/enviar";

export async function enviarAvisos() {
  if (process.env.PONTOS_FILA_ATIVA !== "1") return true;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("obter_avisos_ponto");
  if (error) return false;
  const resultados = await Promise.allSettled(
    data.map(
      async (a: {
        id: string;
        venda: string | null;
        sacola?: boolean;
        parametros: string[];
        telefone: string;
      }) => {
        const template = a.sacola
          ? process.env.WHATSAPP_SACOLA_TEMPLATE
          : a.venda
          ? process.env.WHATSAPP_RETIRADA_TEMPLATE
          : process.env.WHATSAPP_ESTOQUE_TEMPLATE;
        if (!template) throw Error("Modelo pendente");
        await enviarTemplate(a.telefone, template, a.parametros, {
          ...(a.sacola ? { referencia: "uj-estoque/sacola/" + a.id } : {}),
          signal: AbortSignal.timeout(8000),
        });
        await db
          .from("aviso_ponto")
          .update({ enviado: new Date().toISOString() })
          .eq("id", a.id)
          .throwOnError();
      },
    ),
  );
  return resultados.every((r) => r.status === "fulfilled");
}

export async function enviarCadastros() {
  const modelo = process.env.WHATSAPP_PARCEIRO_TEMPLATE?.trim();
  if (!modelo) return true;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("avisos_cadastro");
  if (error) return false;
  const envios = await Promise.allSettled(
    data.map(async (e: { id: string; notificar: string }) => {
      await enviarTemplate(e.notificar, modelo, [], {
        signal: AbortSignal.timeout(8000),
      });
      await db
        .from("ponto_evento")
        .update({ enviado: new Date().toISOString() })
        .eq("id", e.id)
        .throwOnError();
    }),
  );
  return envios.every((r) => r.status === "fulfilled");
}
