import { pseudonimo, segredoDaMetrica } from "@/lib/metrica/anonimo";
import type { PedidoLine } from "@/lib/pedido-state";
import { adminConfigurado, createSupabaseAdminClient } from "@/lib/supabase/admin";
import { diaSP, lerProcura, nomeDaProcura, sinais, somarProcura,
  type Canal, type Procura, type TotalProcura } from "./procura";

const BUCKET = "uj-procura-v1";
let confirmarEm = 0;
let tentarBancoEm = 0;
let proximoAlerta = 0;
let primeiro = true;

async function privado() {
  const storage = createSupabaseAdminClient().storage;
  if (Date.now() >= confirmarEm) {
    let { data } = await storage.getBucket(BUCKET);
    if (!data) {
      await storage.createBucket(BUCKET, { public: false, fileSizeLimit: 256, allowedMimeTypes: ["application/json"] });
      data = (await storage.getBucket(BUCKET)).data;
    }
    if (!data || data.public !== false) throw new Error("Armazenamento privado indisponível");
    confirmarEm = Date.now() + 60_000;
  }
  return storage.from(BUCKET);
}

function alertar() {
  if (Date.now() < proximoAlerta) return;
  proximoAlerta = Date.now() + 60_000;
  console.warn("[procura] Coleta indisponível. Confira a migração 0030 e o armazenamento privado.");
}

async function guardar(caminho: string) {
  const bucket = await privado();
  const { error } = await bucket.upload(caminho, "{}", { contentType: "application/json", upsert: true });
  if (error) throw error;
}

// A verificação é separada das consultas reais e nunca gera procura fictícia.
export async function verificarColeta() {
  if (!adminConfigurado() || !segredoDaMetrica()) return alertar();
  try {
    const dia = diaSP();
    const { error } = await createSupabaseAdminClient().rpc("resumo_procura", { p_inicio: dia, p_fim: dia });
    if (!error) {
      console.info("[procura] Relatório SQL disponível.");
      return;
    }
    await guardar("verificacao.json");
    const { error: falha } = await (await privado()).download("verificacao.json");
    if (falha) throw falha;
    console.info("[procura] Gravação e leitura verificadas no armazenamento privado.");
  } catch {
    alertar();
  }
}

export function identidadeTelefone(telefone: string) {
  return "tel/" + telefone.replace(/\D/g, "");
}

// A operação normal é uma única RPC. Com o SQL ainda pendente, o Storage privado
// preserva os sinais em chaves idempotentes que a própria migração consegue ler.
export async function registrarProcura(canal: Canal, identidade: string,
  itens: readonly PedidoLine[], saldos: Record<string, number> | null) {
  const segredo = segredoDaMetrica();
  if (!segredo || !adminConfigurado() || !identidade || !itens.length) return false;
  try {
    const dia = diaSP();
    const pessoa = pseudonimo("procura/v1/" + dia + "/" + identidade, segredo);
    const medidas = sinais(itens, saldos);
    let salvo = false;
    if (Date.now() >= tentarBancoEm) {
      const { error } = await createSupabaseAdminClient().rpc("registrar_procura", {
        p_dia: dia, p_pessoa: pessoa, p_canal: canal, p_itens: medidas,
      }).abortSignal(AbortSignal.timeout(2500));
      salvo = !error;
      if (error?.code === "PGRST202") tentarBancoEm = Date.now() + 60_000;
    }
    if (!salvo) await Promise.all(medidas.map(i =>
      guardar(dia + "/" + nomeDaProcura({ dia, canal, pessoa, ...i }))));
    if (primeiro) {
      primeiro = false;
      console.info("[procura] Primeira consulta gravada nesta instância.");
    }
    return true;
  } catch {
    alertar();
    return false;
  }
}

export async function lerProcuraPeriodo(dias: number, canal?: Canal, agora = new Date()) {
  if (!adminConfigurado() || !segredoDaMetrica()) throw new Error("Coleta desativada");
  if (![1, 7, 14, 30].includes(dias)) throw new Error("Período inválido");
  const datas = Array.from({ length: dias }, (_, i) => diaSP(new Date(agora.getTime() - i * 86400000)));
  const { data, error } = await createSupabaseAdminClient().rpc("resumo_procura", {
    p_inicio: datas[dias - 1], p_fim: datas[0], p_canal: canal ?? null,
  });
  if (!error) return { linhas: data as TotalProcura[], fonte: "banco" as const };
  if (error.code !== "PGRST202") throw error; // Evita relatório parcial se a base estiver em manutenção.
  const bucket = await privado();
  const registros: Procura[] = [];
  for (let j = 0; j < dias; j += 4) {
    await Promise.all(datas.slice(j, j + 4).map(async dia => {
      for (let offset = 0; ; offset += 500) {
        const pagina = await bucket.list(dia, { limit: 500, offset, sortBy: { column: "name", order: "asc" } });
        if (pagina.error) throw pagina.error;
        for (const obj of pagina.data) {
          const p = lerProcura(dia, obj.name);
          if (p) registros.push(p);
        }
        if (pagina.data.length < 500) break;
      }
    }));
  }
  return { linhas: somarProcura(registros, canal), fonte: "privado" as const };
}

// Também cobre a última unidade que outra família comprometeu entre a tela e
// a confirmação. Usar antes de uma oferta, para não confundir a própria reserva
// com falta de estoque. Uma falha de métrica não impede o atendimento.
export async function procurarNaConta(telefone: string, itens: { sku: string; qty: number }[]) {
  try {
    if (!adminConfigurado() || !telefone || !itens.length) return;
    const { data, error } = await createSupabaseAdminClient().from("saldo_central").select("*")
      .in("sku", itens.map(i => i.sku)).abortSignal(AbortSignal.timeout(1500));
    const saldos = error ? null : Object.fromEntries((data ?? [])
      .filter(r => !r.suspenso && (!("contado_em" in r) || r.contado_em))
      .map(r => [r.sku, r.saldo]));
    const linhas = itens.map(i => {
      const [itemId, tamanho] = i.sku.split(":");
      return { itemId, tamanho: tamanho as PedidoLine["tamanho"], qty: i.qty };
    });
    await registrarProcura("site", identidadeTelefone(telefone), linhas, saldos);
  } catch { alertar(); }
}
