-- Aplicar após 0021. Os pontos ativos permanecem públicos e operacionais.
alter table public.ponto drop constraint ponto_estado_check,
 add constraint ponto_estado_check check(estado in
 ('rascunho','cadastro','correcao','espera','recusado','preparo','ativo','pausado','saida','inativo')),
 add column responsavel text, add column razao text, add column cnpj text,
 add column email text, add column cep text,
 add column diario integer check(diario>0), add column capacidade integer check(capacidade>=diario),
 add column protocolo uuid not null default gen_random_uuid() unique,
 add column motivo text, add column corrigir text, add column aceite timestamptz, add column termo text,
 add column titular text, add column pix text, add column pronto boolean not null default false,
 add column coleta boolean not null default false, add column atualizado timestamptz not null default clock_timestamp();

create unique index ponto_cnpj_ativo on public.ponto(cnpj)
 where estado not in ('rascunho','inativo','recusado');
create table public.ponto_documento(
 ponto uuid references public.ponto not null, tipo text not null check(tipo in ('cnpj','fachada','espaco')),
 arquivo text unique not null, criado timestamptz not null default clock_timestamp(), primary key(ponto,tipo)
);
create table public.ponto_atendente(
 telefone text primary key, nome text not null, ponto uuid not null references public.ponto,
 criado timestamptz not null default clock_timestamp()
);
create table public.ponto_evento(
 id uuid primary key default gen_random_uuid(), ponto uuid not null references public.ponto,
 autor uuid not null, acao text not null, estado text not null, detalhe text, criado timestamptz not null default clock_timestamp(),
 notificar text, tentativa timestamptz, enviado timestamptz
);
create index ponto_eventos on public.ponto_evento(ponto,criado desc);
alter table public.ponto_documento enable row level security;
alter table public.ponto_atendente enable row level security;
alter table public.ponto_evento enable row level security;
revoke all on public.ponto_documento,public.ponto_atendente,public.ponto_evento from public,anon,authenticated;
grant select,insert,update,delete on public.ponto_documento,public.ponto_atendente,public.ponto_evento to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('parceiros-privado','parceiros-privado',false,5242880,array['application/pdf','image/jpeg','image/png','image/webp']);

-- A interface pública da RPC continua igual. As operações de compra da 0021
-- permanecem internas e não são um caminho alternativo de aprovação.
alter function public.operar_ponto(text,uuid,text,boolean,jsonb) rename to operar_ponto_0021;
revoke all on function public.operar_ponto_0021(text,uuid,text,boolean,jsonb) from service_role;

create function public.operar_ponto(acao text, uid_atual uuid, fone text, gestor boolean, dados jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 p public.ponto;
 alvo uuid := (dados->>'ponto')::uuid;
 titular_atual boolean;
 novo text;
 item text:=dados->>'tipo';
 final text;
 pendente boolean;
begin
 if uid_atual is null then raise exception 'Sessão inválida.'; end if;
 if acao in ('estoque','aviso','pedido','trocar','concluir','desistir','cancelar','pagar') then
  perform public.operar_ponto_0021(acao,uid_atual,fone,gestor,dados);
  return;
 end if;
 if acao='identificar' then
  insert into public.ponto(dono,telefone,nome,bairro,endereco,horario,estado)
   values(uid_atual,fone,dados->>'nome','','','','rascunho') on conflict(dono) do nothing;
  select id into alvo from public.ponto where dono=uid_atual;
 end if;
 select * into strict p from public.ponto where id=alvo for update;
 titular_atual:=p.dono=uid_atual;
 if acao in ('entrada','entregar','receberTroca') and p.estado in ('ativo','pausado','saida')
 and (titular_atual or exists(select from public.ponto_atendente a where a.ponto=alvo and a.telefone=fone)) then
  perform public.operar_ponto_0021(acao,p.dono,fone,false,dados);
 elsif acao='identificar' and titular_atual and (p.estado='rascunho' or (p.estado='correcao' and p.corrigir='dados')) then
  update public.ponto set responsavel=dados->>'responsavel',cnpj=dados->>'cnpj',nome=dados->>'nome',
   razao=dados->>'razao',email=dados->>'email',telefone=fone where id=alvo;
 elsif acao='local' and titular_atual and (p.estado='rascunho' or (p.estado='correcao' and p.corrigir='dados')) then
  update public.ponto set cep=dados->>'cep',bairro=dados->>'bairro',endereco=dados->>'endereco',
   horario=dados->>'horario',diario=(dados->>'diario')::int,capacidade=(dados->>'capacidade')::int where id=alvo;
 elsif acao='documento' and titular_atual and (p.estado='rascunho' or (p.estado='correcao' and p.corrigir=item)) then
  if (select d.arquivo from public.ponto_documento d where d.ponto=alvo and d.tipo=item) is distinct from (dados->>'anterior')
  then raise exception 'Documento alterado em outra sessão.'; end if;
  insert into public.ponto_documento(ponto,tipo,arquivo) values(alvo,item,dados->>'arquivo')
   on conflict(ponto,tipo) do update set arquivo=excluded.arquivo,criado=clock_timestamp();
 elsif acao='enviar' and titular_atual and p.estado in ('rascunho','correcao') then
  if p.cnpj is null or p.cep is null or p.diario is null or p.capacidade is null
    or (select count(*) from public.ponto_documento d where d.ponto=alvo)<>3 then
    raise exception 'Complete os dados e envie os três documentos.';
  end if;
  if p.estado='correcao' and p.corrigir<>'dados' and not exists(
   select from public.ponto_documento d where d.ponto=alvo and d.tipo=p.corrigir and d.criado>
    (select max(e.criado) from public.ponto_evento e where e.ponto=alvo and e.estado='correcao' and e.acao='decidir')
  ) then raise exception 'Substitua o documento solicitado antes de reenviar.'; end if;
  update public.ponto set estado='cadastro',aceite=now(),termo='parceria-v1',motivo=null,corrigir=null where id=alvo;
 elsif acao='decidir' and gestor and p.estado in ('cadastro','espera') then
  novo:=dados->>'decisao';
  if novo not in ('preparo','correcao','espera','recusado') or novo is null then raise exception 'Decisão inválida.'; end if;
  if novo='preparo' and (p.aceite is null or (select count(*) from public.ponto_documento d where d.ponto=alvo)<>3)
  then raise exception 'Solicite a atualização do cadastro antes de aprovar.'; end if;
  update public.ponto set estado=case when p.aceite is null and novo='correcao' then 'rascunho' else novo end,
   motivo=dados->>'motivo',corrigir=case when novo='correcao' then item end where id=alvo;
 elsif acao='revisao' and titular_atual and p.estado='recusado' then
  update public.ponto set estado='cadastro',motivo=null where id=alvo;
 elsif acao='repasse' and titular_atual and p.estado='preparo' and not p.pronto then
  update public.ponto set titular=dados->>'titular',pix=dados->>'pix' where id=alvo;
 elsif acao='preparar' and gestor and p.estado='preparo' and p.pix is not null then
  update public.ponto set pronto=true,amostras=dados->>'amostras' where id=alvo;
 elsif acao='publicar' and titular_atual and p.estado='preparo' and p.pronto then
  update public.ponto set estado='ativo',motivo=null where id=alvo;
 elsif acao='ativar' and gestor and p.estado in ('ativo','pausado') then
  update public.ponto set amostras=dados->>'amostras' where id=alvo;
 elsif acao='limites' and titular_atual and p.estado in ('ativo','pausado') then
  update public.ponto set horario=dados->>'horario',diario=(dados->>'diario')::int,capacidade=(dados->>'capacidade')::int where id=alvo;
 elsif acao='pausar' and titular_atual and p.estado='ativo' then
  update public.ponto set estado='pausado' where id=alvo;
 elsif acao='retomar' and titular_atual and p.estado='pausado' then
  update public.ponto set estado='ativo' where id=alvo;
 elsif acao='atendente' and titular_atual and p.estado in ('preparo','ativo','pausado') and dados->>'telefone'<>fone then
  insert into public.ponto_atendente(ponto,telefone,nome) values(alvo,dados->>'telefone',dados->>'nome');
 elsif acao='revogar' and titular_atual then
  delete from public.ponto_atendente a where a.ponto=alvo and a.telefone=dados->>'telefone';
 elsif acao='coleta' and titular_atual and p.estado='saida' then
  update public.ponto set coleta=true where id=alvo;
 elsif (acao='sair' and titular_atual and p.estado not in ('inativo','saida')) or
       (acao='encerrar' and gestor and p.estado='saida') then
  pendente:=exists(select from public.venda_ponto where ponto=alvo and estado not in ('entregue','cancelado'))
    or exists(select from public.troca_ponto where ponto=alvo and estado in ('solicitada','recebida'));
  if pendente and acao='encerrar' then raise exception 'Resolva os pedidos e trocas pendentes.'; end if;
  update public.ponto set estado=case when pendente then 'saida' else 'inativo' end where id=alvo;
  if not pendente then delete from public.ponto_atendente a where a.ponto=alvo; end if;
 elsif acao='reabrir' and titular_atual and p.estado='inativo' then
  update public.ponto set estado='rascunho',protocolo=gen_random_uuid(),pronto=false,coleta=false,
   motivo=null,corrigir=null,aceite=null,termo=null,titular=null,pix=null,amostras='' where id=alvo;
 else raise exception 'Ação indisponível. Confira seu acesso e a situação do cadastro.';
 end if;
 update public.ponto set atualizado=now() where id=alvo returning estado into final;
 insert into public.ponto_evento(ponto,autor,acao,estado,detalhe,notificar)
 values(alvo,uid_atual,acao,final,coalesce(dados->>'motivo',dados->>'venda',dados->>'etiqueta',item),
  case when acao in ('decidir','preparar','encerrar') then p.telefone end);
end $$;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb) to service_role;

create function public.avisos_cadastro() returns setof public.ponto_evento
language sql set search_path=public,pg_temp as $$
 update ponto_evento set tentativa=now() where id in (
  select e.id from ponto_evento e join ponto p on p.id=e.ponto and p.estado=e.estado
  where e.enviado is null and e.notificar is not null
  and (e.tentativa is null or e.tentativa<now()-interval '10 minutes')
  and not exists(select from ponto_evento n where n.ponto=e.ponto and n.notificar is not null and n.criado>e.criado)
  order by e.criado limit 10 for update of e skip locked
 ) returning *;
$$;
revoke all on function public.avisos_cadastro() from public,anon,authenticated;
grant execute on function public.avisos_cadastro() to service_role;
