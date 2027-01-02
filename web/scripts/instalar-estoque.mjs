// Apenas monta SQL para revisão. Não conecta, não lê segredos e não abre vendas.
// node scripts/instalar-estoque.mjs --verificar
// node scripts/instalar-estoque.mjs --base=23 [--procura-instalada]
import { readdirSync, readFileSync } from "node:fs";
const pastas = new URL("../supabase/migrations/", import.meta.url);
const nomes = readdirSync(pastas).filter(n => /^\d{4}_.*\.sql$/.test(n)).sort();
const args = process.argv.slice(2);
const base = Number(args.find(a => a.startsWith("--base="))?.split("=")[1]);
const procura = args.includes("--procura-instalada");
const marcos = [
  "to_regclass('public.config_estoque') is not null",
  "to_regclass('public.frete_cotacao') is not null",
  "to_regprocedure('public.grade_reservas()') is not null",
  "to_regclass('public.revisao_kit') is not null",
  "to_regclass('public.evento_operacao') is not null",
  "to_regprocedure('public.pedidos_gestao(text,text,integer)') is not null",
  "to_regprocedure('public.solicitar_separacao_loja(uuid,text,jsonb)') is not null",
  "to_regclass('public.procura_peca') is not null",
  "to_regclass('interno.movimento_estoque') is not null",
  "to_regclass('interno.venda_balcao') is not null",
  "to_regclass('interno.fila_peca') is not null",
  "to_regprocedure('public.gestao_estoque()') is not null",
];
if (args.includes("--verificar")) {
  console.log("select " + marcos.map((q, i) => "(" + q + ") as m00" + (i+23)).join(",\n  ") +
    ",\n  (select ativo from public.config_estoque) as vendas_ativas;");
  process.exit(0);
}
if (!Number.isInteger(base) || base < 23 || base > 29 ||
  args.some(a => !/^--base=2[3-9]$/.test(a) && a !== "--procura-instalada"))
  throw Error("Confira a base instalada com --verificar. Informe --base=23 até --base=29.");
const instalado = n => n <= base || (n === 30 && procura);
const guarda = marcos.map((q, i) => (instalado(23+i) ? "" : "not ") + "(" + q + ")").join("\n    and ");
const aplicar = [];
for (let n = 24; n <= 34; n++) {
  if (instalado(n)) continue;
  const arquivos = nomes.filter(a => a.startsWith("00" + n + "_"));
  if (arquivos.length !== 1) throw Error("Confira a migração " + n);
  const sql = readFileSync(new URL(arquivos[0], pastas), "utf8");
  if (/^\s*(?:begin;|commit;|rollback;|.*index concurrently\b|\\)/mi.test(sql))
    throw Error("Revise o limite da transação em " + arquivos[0]);
  aplicar.push("-- " + arquivos[0] + "\n" + sql);
}
console.log(`-- Jundiaí. Aplicar apenas no projeto conferido no painel.
begin;
set local lock_timeout='5s';
set local statement_timeout='90s';
do $validar$
begin
  if not pg_try_advisory_xact_lock(20270102,34) then raise exception 'Instalação em andamento.'; end if;
  if not (${guarda}) then raise exception 'A base mudou. Confira as migrações antes de instalar.'; end if;
  if (select ativo from public.config_estoque for update) is distinct from false then
    raise exception 'A abertura precisa ser conferida antes desta instalação.'; end if;
  if exists(select from storage.buckets where id='uj-procura-v1' and public) then
    raise exception 'O armazenamento de procura deve estar privado.'; end if;
end $validar$;
${aplicar.join("\n")}
do $conferir$
declare p jsonb; b jsonb;
begin
  select public.gestao_estoque() into p;
  select public.painel_balcao(1) into b;
  if (p->'config') @> '{"ativo":false,"pdv":false,"fila":false}' is not true
    or b->>'ativo' is distinct from 'false' or b ?| array['listas','lotes','movimentos','config']
    or has_function_privilege('anon','public.gestao_estoque()','execute')
    or has_function_privilege('authenticated','public.painel_balcao(integer)','execute')
    or has_function_privilege('anon','public.gerir_estoque(uuid,uuid,text,jsonb)','execute')
    or has_table_privilege('service_role','public.saldo_central','update') then
    raise exception 'Revise a configuração e os acessos de estoque.'; end if;
  perform * from public.resumo_procura(current_date-7,current_date);
end $conferir$;
notify pgrst,'reload schema';
commit;
select 'estoque_0034' as versao, ativo as site, pdv_ativo as caixa, fila_ativa as fila
  from public.config_estoque;`);
