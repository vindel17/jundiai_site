-- Saldo sempre significa livre para outra venda. Físico em estoque = saldo + reservado.
-- Pedidos antigos sem prazo usam a baixa original, somente contra o saldo livre.
alter table public.saldo_central add column reservado integer not null default 0 check (reservado >= 0);
alter table public.venda_ponto
  alter column ponto drop not null,
  add column canal text not null default 'ponto',
  add constraint canal_valido check ((canal='ponto' and ponto is not null) or
    (canal in ('casa','loja') and ponto is null and not indicada)),
  add column reserva_id uuid,
  add column frete integer not null default 0 check (frete >= 0),
  add column expira_em timestamptz,
  add column conferencia_em timestamptz,
  add column expirou_em timestamptz;
create index vencimentos_estoque on public.venda_ponto(expira_em)
 where estado='pagamento' and conferencia_em is null;
create unique index pedido_por_reserva on public.venda_ponto(reserva_id)
 where reserva_id is not null and estado <> 'cancelado';

-- O cadastro dos saldos pode ser feito aos poucos, antes de ativar a venda direta.
create table public.config_estoque (
 unica boolean primary key default true check (unica),
 ativo boolean not null default false
);
insert into public.config_estoque default values;
alter table public.config_estoque enable row level security;
revoke all on public.config_estoque from public,anon,authenticated;
grant select on public.config_estoque to service_role;

-- A disputa entre o relógio e a equipe é resolvida pela trava do pedido.
-- Agregamos o lote e travamos as peças sempre na mesma ordem.
create function public.expirar_estoque() returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r record;
begin
 for r in
   with vencidos as (
     select id from public.venda_ponto where estado='pagamento' and conferencia_em is null
       and expira_em <= statement_timestamp() order by expira_em,id for update skip locked
   ), liberados as (
     update public.venda_ponto v set estado='cancelado',expirou_em=clock_timestamp()
       from vencidos e where v.id=e.id returning v.itens
   )
   select i->>'sku' as codigo, sum((i->>'qty')::int)::int as qtd
   from liberados l cross join lateral jsonb_array_elements(l.itens) i group by 1 order by 1
 loop
   update public.saldo_central set saldo=saldo+r.qtd,reservado=reservado-r.qtd where sku=r.codigo;
   if not found then raise exception 'Variação de estoque não encontrada.'; end if;
 end loop;
end $$;
revoke all on function public.expirar_estoque() from public,anon,authenticated;
grant execute on function public.expirar_estoque() to service_role;

alter function public.operar_ponto(text,uuid,text,boolean,jsonb) rename to operar_ponto_0022;
revoke all on function public.operar_ponto_0022(text,uuid,text,boolean,jsonb) from service_role;
create function public.operar_ponto(acao text, uid_atual uuid, fone text, gestor boolean, dados jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 alvo uuid := (dados->>'ponto')::uuid;
 venda_id uuid := (dados->>'venda')::uuid;
 origem text := coalesce(dados->>'canal','ponto');
 n integer := (dados->>'quantidade')::integer;
 v public.venda_ponto;
 r record;
 dono_ponto uuid;
 momento timestamptz;
begin
 if uid_atual is null or gestor is null then raise exception 'Sessão inválida.'; end if;
 if acao='abrir_estoque' and gestor then
   if not exists(select from public.saldo_central where saldo>0) then
     raise exception 'Lance os saldos antes de abrir as reservas.'; end if;
   update public.config_estoque set ativo=true;
 elsif acao='estoque' and gestor then
   -- O formulário informa a contagem física, incluindo o que está reservado.
   insert into public.saldo_central(sku,saldo) values(dados->>'sku',n)
   on conflict(sku) do update set saldo=n-saldo_central.reservado
     where n>=saldo_central.reservado
       and saldo_central.saldo+saldo_central.reservado=(dados->>'anterior')::integer;
   if not found then raise exception 'Contagem alterada ou inferior ao reservado. Confira o estoque.'; end if;
 elsif acao='pedido' then
   if origem='ponto' then
     select dono into dono_ponto from public.ponto where id=alvo and estado='ativo' for update;
     if not found then raise exception 'Ponto indisponível. Selecione outro endereço.'; end if;
   elsif origem not in ('casa','loja') or alvo is not null or
     not exists(select from public.config_estoque where ativo) then
     raise exception 'Reservas indisponíveis para esta modalidade.';
   end if;
   if coalesce(jsonb_array_length(dados->'itens'),0) not between 1 and 42 then
     raise exception 'Confira as peças.'; end if;
   for r in select i->>'sku' codigo, (i->>'qty')::int qtd
     from jsonb_array_elements(dados->'itens') i order by 1
   loop
     update public.saldo_central set saldo=saldo-r.qtd,reservado=reservado+r.qtd
       where sku=r.codigo and r.qtd between 1 and 20 and saldo>=r.qtd;
     if not found then raise exception 'Saldo insuficiente. Atualize e confira as peças e quantidades.'; end if;
   end loop;
   momento:=clock_timestamp();
   insert into public.venda_ponto(id,ponto,familia,telefone,aluno,escola,itens,total,indicada,
     canal,reserva_id,frete,criado,expira_em)
   values(venda_id,alvo,uid_atual,fone,dados->>'aluno',dados->>'escola',dados->'itens',(dados->>'total')::int,
     origem='ponto' and coalesce((dados->>'indicada')::boolean,false) and dono_ponto<>uid_atual,
     origem,(dados->>'reservaId')::uuid,coalesce((dados->>'frete')::int,0),momento,momento+interval '30 minutes');
 elsif acao in ('conferir','cancelar','pagar') then
   select * into v from public.venda_ponto where id=venda_id and ponto is not distinct from alvo
     and estado='pagamento' and (gestor or (acao='cancelar' and familia=uid_atual and conferencia_em is null))
     for update;
   if not found then raise exception 'Pedido indisponível. Confira a situação atual.'; end if;
   if v.expira_em is null then
     perform public.operar_ponto_0022(acao,uid_atual,fone,gestor,dados);
     return;
   end if;
   if v.conferencia_em is null and v.expira_em<=clock_timestamp() then
     raise exception 'Prazo encerrado. Atualize a página antes de prosseguir.'; end if;
   if acao='conferir' then
     update public.venda_ponto set conferencia_em=coalesce(conferencia_em,clock_timestamp()) where id=venda_id;
     return;
   end if;
   if acao='pagar' and coalesce(n,0) not between 1 and 100 then
     raise exception 'Confira a quantidade de volumes.'; end if;
   for r in select i->>'sku' codigo,(i->>'qty')::int qtd from jsonb_array_elements(v.itens) i order by 1
   loop
     update public.saldo_central set reservado=reservado-r.qtd,
       saldo=saldo+case when acao='cancelar' then r.qtd else 0 end where sku=r.codigo;
     if not found then raise exception 'Variação de estoque não encontrada.'; end if;
   end loop;
   if acao='cancelar' then
     update public.venda_ponto set estado='cancelado' where id=venda_id;
   else
     update public.venda_ponto set estado='rota',pago=clock_timestamp(),
       pacotes=case when alvo is null then '{}'::uuid[] else array(select gen_random_uuid() from generate_series(1,n)) end
       where id=venda_id;
   end if;
 elsif acao='finalizar_direto' and gestor then
   update public.venda_ponto set estado='entregue',entregue=clock_timestamp()
     where id=venda_id and ponto is null and estado='rota';
   if not found then raise exception 'Confira a situação do pedido.'; end if;
 else
   perform public.operar_ponto_0022(acao,uid_atual,fone,gestor,dados);
 end if;
end $$;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb) to service_role;
