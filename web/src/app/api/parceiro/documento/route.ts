import { z } from "zod";
import { usuarioOpcional } from "@/lib/pontos/dados";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { perfisDoUsuario } from "@/lib/reserva/equipe";
import { formatoArquivo, maxArquivo } from "@/lib/pontos/arquivo";
import { criarLimitador } from "@/lib/limite-taxa";

const limite = criarLimitador({ max: 20, janelaMs: 60000 });
const parametros = z.object({
  ponto: z.uuid(),
  tipo: z.enum(["cnpj", "fachada", "espaco"]),
});
const falha = (erro: string, status = 400) =>
  Response.json({ erro }, { status });
const bucket = "parceiros-privado";
async function acesso(req: Request, escrita: boolean) {
  const entrada = parametros.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!entrada.success) return;
  const u = await usuarioOpcional();
  if (!u) return;
  const db = createSupabaseAdminClient();
  const { ponto, tipo } = entrada.data;
  const { data: p } = await db
    .from("ponto")
    .select("dono,estado,corrigir")
    .eq("id", ponto)
    .maybeSingle();
  if (!p) return;
  const dono = p.dono === u.id && !!u.phone_confirmed_at;
  if (escrita) {
    if (
      !dono ||
      !(
        p.estado === "rascunho" ||
        (p.estado === "correcao" && p.corrigir === tipo)
      )
    )
      return;
  } else if (!dono && !perfisDoUsuario(u).includes("admin")) return;
  const { data: doc, error } = await db
    .from("ponto_documento")
    .select("arquivo")
    .eq("ponto", ponto)
    .eq("tipo", tipo)
    .maybeSingle();
  if (error) return;
  return {
    db,
    u,
    ponto,
    tipo,
    arquivo: doc?.arquivo,
    estado: p.estado,
    storage: db.storage.from(bucket),
  };
}

export async function POST(req: Request) {
  if (
    req.headers.get("x-uj-envio") !== "documento" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return falha("Origem inválida.", 403);
  const ctx = await acesso(req, true);
  if (!ctx) return falha("Confira a sessão e a situação do cadastro.", 403);
  const { db, u, ponto, tipo, arquivo, storage } = ctx;
  if (!limite.permitir(u.id))
    return falha("Aguarde um minuto antes de enviar novamente.", 429);
  const tamanho = Number(req.headers.get("content-length"));
  if (!tamanho || tamanho > maxArquivo)
    return falha("Envie um arquivo de até 5 MB.", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  const formato = formatoArquivo(bytes);
  if (
    bytes.length !== tamanho ||
    !formato ||
    formato !== req.headers.get("content-type") ||
    (formato === "application/pdf" && tipo !== "cnpj")
  )
    return falha("Use JPG, PNG ou WebP. Para o CNPJ, também aceitamos PDF.");
  const caminho = ponto + "/" + crypto.randomUUID();
  const { error } = await storage.upload(caminho, bytes, {
    contentType: formato,
    upsert: false,
  });
  if (error) return falha("Falha no envio. Tente novamente.", 503);
  const resultado = await db.rpc("operar_ponto", {
    acao: "documento",
    uid_atual: u.id,
    fone: u.phone,
    gestor: false,
    dados: { ponto, tipo, arquivo: caminho, anterior: arquivo ?? null },
  });
  if (resultado.error) {
    if (resultado.error.code === "P0001") await storage.remove([caminho]);
    return falha("O cadastro mudou. Atualize antes de enviar novamente.", 409);
  }
  if (arquivo) await storage.remove([arquivo]);
  return Response.json({ ok: true });
}

export async function GET(req: Request) {
  const ctx = await acesso(req, false);
  if (!ctx?.arquivo) return falha("Arquivo indisponível.", 404);
  const { db, u, ponto, tipo, arquivo, estado, storage } = ctx;
  const { data } = await storage.download(arquivo);
  if (!data) return falha("Falha ao abrir o arquivo.", 503);
  const { error } = await db.from("ponto_evento").insert({
    autor: u.id,
    ponto,
    acao: "consulta_documento",
    estado,
    detalhe: tipo,
  });
  if (error) return falha("Tente novamente.", 503);
  const ext: Record<string, string> = {
    "application/pdf": "pdf",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
  };
  return new Response(data, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        'attachment; filename="' + tipo + "." + (ext[data.type] ?? "bin") + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
