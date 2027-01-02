-- Após 0029. "saldo" continua sendo o TOTAL LIVRE. "loja" é um subconjunto,
-- nunca uma parcela a somar novamente. O legado continua fora da loja até a
-- primeira contagem explícita nos dois locais. Nada é publicado por esta migração.
alter table public.saldo_central
  add column loja int not null default 0 check(loja between 0 and saldo),
  add column reservado_loja int not null default 0 check(reservado_loja between 0 and reservado),
  add column bloqueado_loja int not null default 0 check(bloqueado_loja>=0),
  add column bloqueado_fora int not null default 0 check(bloqueado_fora>=0),
  add column transito int not null default 0 check(transito>=0),
  add column contado_em timestamptz,
  add column suspenso boolean not null default false,
  add column versao int not null default 0,
  add column minimo_loja int check(minimo_loja>=0),
  add column alvo_loja int check(alvo_loja>=minimo_loja),
  add column seguranca int check(seguranca>=0),
  add column prazo_dias int check(prazo_dias between 1 and 180),
  add column ritmo numeric(8,2) check(ritmo>=0);
alter table public.config_estoque add column pdv_ativo boolean not null default false;

create function interno.sku_uniforme(p_sku text) returns boolean
language sql immutable set search_path=pg_catalog,pg_temp as $$
  select coalesce(p_sku ~ '^(camiseta-manga-curta|camiseta-manga-longa|blusa|calca|bermuda|short-saia):(4|6|8|10|12|14|16|P|M|G)$',false)
$$;

-- Histórico privado e alocação de origem de cada compromisso do site.
create table interno.retirado_loja (
  venda uuid not null references public.venda_ponto(id) deferrable initially deferred,
  sku text not null, qtd int not null check(qtd>0), primary key(venda,sku)
);
create table interno.movimento_estoque (
  id bigint generated always as identity primary key, ocorrido timestamptz not null default clock_timestamp(),
  sku text not null, acao text not null, autor text, referencia uuid, motivo text,
  livre int not null, loja int not null, reservado int not null,
  delta_livre int not null, delta_loja int not null, delta_reservado int not null,
  delta_reserva_loja int not null, delta_bloqueado_loja int not null, delta_bloqueado_fora int not null,
  delta_transito int not null, suspenso boolean not null
);
create index movimentos_variacao on interno.movimento_estoque(sku,ocorrido desc);
create index movimentos_data on interno.movimento_estoque(ocorrido desc);
create index movimentos_ref on interno.movimento_estoque(referencia,sku);

-- Contexto local, válido somente dentro da transação da RPC. Nenhum comando
-- de venda recebe do browser o local, a disponibilidade ou o autor do ajuste.
create function interno.contexto_estoque(p_acao text,p_autor text,p_ref uuid,p_motivo text default null)
returns void language sql set search_path=pg_catalog,pg_temp as $$
  select set_config('uj.movimento',jsonb_build_object('acao',p_acao,'autor',p_autor,'ref',p_ref,'motivo',p_motivo)::text,true)
$$;

create function interno.antes_do_saldo() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  meta jsonb:=nullif(current_setting('uj.movimento',true),'')::jsonb;
  acao text:=meta->>'acao'; vid uuid:=(meta->>'ref')::uuid; q int;
begin
  new.versao:=coalesce(old.versao,0)+1;
  if tg_op='INSERT' then return new; end if;
  if acao='estoque' and (old.contado_em is not null or old.suspenso) then
    raise exception 'Faça a contagem por local na gestão de estoque.';
  end if;
  if acao='pedido' then
    if old.suspenso then raise exception 'Peça em conferência. Atualize o estoque antes de confirmar.'; end if;
    -- Consome primeiro o que está fora. Se usar a loja, o balcão perde a
    -- disponibilidade no mesmo UPDATE da reserva, inclusive para a última peça.
    q:=greatest(0,old.loja-new.saldo);
    if q>0 then
      insert into interno.retirado_loja(venda,sku,qtd) values(vid,old.sku,q);
      new.loja:=old.loja-q;
      new.reservado_loja:=old.reservado_loja+q;
    end if;
  elsif acao in ('cancelar','expirar','pagar') and new.reservado<old.reservado then
    delete from interno.retirado_loja where venda=vid and sku=old.sku returning qtd into q;
    new.reservado_loja:=old.reservado_loja-coalesce(q,0);
    if acao<>'pagar' then new.loja:=old.loja+coalesce(q,0); end if;
  elsif acao='pagar' and new.saldo<old.saldo then
    -- Pagamento legado de encomenda sem retenção.
    if old.suspenso then raise exception 'Confira a contagem.'; end if;
    new.loja:=least(old.loja,new.saldo);
  end if;
  return new;
end $$;

create function interno.depois_do_saldo() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare meta jsonb:=nullif(current_setting('uj.movimento',true),'')::jsonb;
begin
  insert into interno.movimento_estoque(sku,acao,autor,referencia,motivo,livre,loja,reservado,
    delta_livre,delta_loja,delta_reservado,delta_reserva_loja,delta_bloqueado_loja,delta_bloqueado_fora,delta_transito,suspenso)
  values(new.sku,coalesce(meta->>'acao','inicial'),meta->>'autor',(meta->>'ref')::uuid,meta->>'motivo',
    new.saldo,new.loja,new.reservado,new.saldo-coalesce(old.saldo,0),new.loja-coalesce(old.loja,0),
    new.reservado-coalesce(old.reservado,0),new.reservado_loja-coalesce(old.reservado_loja,0),
    new.bloqueado_loja-coalesce(old.bloqueado_loja,0),new.bloqueado_fora-coalesce(old.bloqueado_fora,0),
    new.transito-coalesce(old.transito,0),new.suspenso);
  return new;
end $$;
create trigger estoque_particao before insert or update on public.saldo_central
  for each row execute function interno.antes_do_saldo();
create trigger estoque_historico after insert or update on public.saldo_central
  for each row execute function interno.depois_do_saldo();

-- Preserva todas as verificações de pagamento, retirada, agenda e titularidade.
alter function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb) rename to operar_ponto_0029;
alter function public.criar_pedido_operacao(uuid,text,jsonb,jsonb) rename to criar_pedido_operacao_0029;
alter function public.solicitar_separacao_loja(uuid,text,jsonb) rename to solicitar_separacao_loja_0029;
revoke all on function public.operar_ponto_0029(text,uuid,text,boolean,jsonb,jsonb),
  public.criar_pedido_operacao_0029(uuid,text,jsonb,jsonb),public.solicitar_separacao_loja_0029(uuid,text,jsonb)
  from public,anon,authenticated,service_role;

create function public.operar_ponto(acao text,uid_atual uuid,fone text,gestor boolean,dados jsonb,p_endereco jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform interno.contexto_estoque(acao,uid_atual::text,(dados->>'venda')::uuid);
  perform public.operar_ponto_0029(acao,uid_atual,fone,gestor,dados,p_endereco);
  perform set_config('uj.movimento','',true);
end $$;
create function public.criar_pedido_operacao(uid_atual uuid,fone text,dados jsonb,p_endereco jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform interno.contexto_estoque('pedido',uid_atual::text,(dados->>'venda')::uuid);
  perform public.criar_pedido_operacao_0029(uid_atual,fone,dados,p_endereco);
  perform set_config('uj.movimento','',true);
end $$;
create function public.solicitar_separacao_loja(uid_atual uuid,fone text,dados jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform interno.contexto_estoque('pedido',uid_atual::text,(dados->>'venda')::uuid);
  perform public.solicitar_separacao_loja_0029(uid_atual,fone,dados);
  perform set_config('uj.movimento','',true);
end $$;

-- Referência para o mecanismo de oferta instalado em 0033.
create function interno.ofertar_pecas() returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin return; end $$;
revoke all on function interno.ofertar_pecas() from public,anon,authenticated,service_role;

-- Sem agrupar vendas diferentes. Duas reservas do mesmo tamanho podem ter
-- origens diferentes. Não vence pedidos da loja nem pagamento em conferência.
create or replace function public.expirar_estoque() returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r record; houve boolean:=false;
begin
  if not exists(select from public.venda_ponto where estado='pagamento' and conferencia_em is null
      and expira_em<=statement_timestamp()) then return; end if;
  perform from public.config_estoque for update;
  for r in
    with vencidos as (
      select id from public.venda_ponto where estado='pagamento' and conferencia_em is null
        and expira_em<=statement_timestamp() order by expira_em,id for update skip locked
    ), liberados as (
      update public.venda_ponto v set estado='cancelado',expirou_em=clock_timestamp()
        from vencidos e where v.id=e.id returning v.id,v.itens
    )
    select l.id,i->>'sku' codigo,(i->>'qty')::int qtd
      from liberados l cross join lateral jsonb_array_elements(l.itens) i order by 2,1
  loop
    houve:=true;
    perform interno.contexto_estoque('expirar','sistema',r.id);
    update public.saldo_central set saldo=saldo+r.qtd,reservado=reservado-r.qtd where sku=r.codigo;
    if not found then raise exception 'Confira a variação a liberar.'; end if;
  end loop;
  perform set_config('uj.movimento','',true);
  if houve then perform interno.ofertar_pecas(); end if;
end $$;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb),
  public.criar_pedido_operacao(uuid,text,jsonb,jsonb),public.solicitar_separacao_loja(uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb),
  public.criar_pedido_operacao(uuid,text,jsonb,jsonb),public.solicitar_separacao_loja(uuid,text,jsonb) to service_role;
revoke all on function interno.contexto_estoque(text,text,uuid,text),interno.sku_uniforme(text),
  interno.antes_do_saldo(),interno.depois_do_saldo() from public,anon,authenticated,service_role;
revoke all on interno.retirado_loja,interno.movimento_estoque from public,anon,authenticated,service_role;
revoke insert,update,delete,truncate on public.saldo_central from service_role;
