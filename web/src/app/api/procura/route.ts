import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { consultas } from "@/lib/estoque/procura";
import { identidadeTelefone, registrarProcura } from "@/lib/estoque/registro";
import { ipDoCliente } from "@/lib/ip-cliente";
import { criarLimitador } from "@/lib/limite-taxa";
import { operacaoDisponivel } from "@/lib/pontos/liberacao";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { adminConfigurado, createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const limite = criarLimitador({ max: 180, janelaMs: 10 * 60000 });

async function disponibilidade(skus: string[]) {
  if (!adminConfigurado() || !operacaoDisponivel() || !comprasAbertas()) return null;
  const db = createSupabaseAdminClient();
  const [config, estoque] = await Promise.all([
    db.from("config_estoque").select("ativo").single(),
    db.from("saldo_central").select("*").in("sku", skus),
  ]);
  if (!config.data?.ativo || estoque.error) return null;
  return Object.fromEntries(estoque.data.filter(i => !i.suspenso && (!("contado_em" in i) || i.contado_em)).map(i => [i.sku, i.saldo])) as Record<string, number>;
}

async function identificar(req: NextRequest, visitante: string) {
  if (req.cookies.getAll().some(c => /^sb-.+-auth-token/.test(c.name))) {
    const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser();
    if (user?.phone && user.phone_confirmed_at) return identidadeTelefone(user.phone);
  }
  return "visita/" + visitante;
}

export async function POST(req: NextRequest) {
  const resposta = new NextResponse(null, { status: 204 });
  const origem = req.headers.get("sec-fetch-site");
  if ((origem && origem !== "same-origin") ||
      !req.headers.get("content-type")?.startsWith("application/json") ||
      /bot|crawl|spider|preview|lighthouse|headless|monitor/i.test(req.headers.get("user-agent") ?? "")) return resposta;
  const ip = ipDoCliente(req.headers);
  if (ip && !limite.permitir(ip)) return new NextResponse(null, { status: 429 });
  try {
    if (Number(req.headers.get("content-length")) > 2048) return resposta;
    const texto = await req.text();
    if (texto.length > 2048) return resposta;
    const itens = consultas.safeParse(JSON.parse(texto));
    if (!itens.success) return resposta;
    const cookie = req.cookies.get("uj_v")?.value;
    const visitante = cookie && /^[0-9a-f-]{36}$/i.test(cookie) ? cookie : randomUUID();
    if (cookie !== visitante) resposta.cookies.set("uj_v", visitante, {
      path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      maxAge: 180 * 24 * 3600,
    });
    const [pessoa, saldos] = await Promise.all([
      identificar(req, visitante).catch(() => "visita/" + visitante),
      disponibilidade(itens.data.map(i => i.itemId + ":" + i.tamanho)).catch(() => null),
    ]);
    await registrarProcura("site", pessoa, itens.data, saldos);
  } catch {
    // Nunca devolver detalhes do saldo, do usuário ou do backend pela rota de métricas.
  }
  return resposta;
}
