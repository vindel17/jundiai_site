-- Instalação independente da abertura das vendas e da migração do balcão.
-- A chave é um HMAC diário. O identificador original nunca entra neste banco de métricas.
create table public.procura_peca (
  dia date not null,
  pessoa text not null check (pessoa ~ '^[a-f0-9]{32}$'),
  canal text not null check (canal in ('site','whatsapp','pdv')),
  sku text not null check (sku ~ '^(camiseta-manga-curta|camiseta-manga-longa|blusa|calca|bermuda|short-saia):(4|6|8|10|12|14|16|P|M|G)$'),
  qtd int not null check (qtd between 1 and 20),
  falta int check (falta between 0 and qtd),
  zerou boolean not null,
  primeira_em timestamptz not null default clock_timestamp(),
  ultima_em timestamptz not null default clock_timestamp(),
  primary key (dia,pessoa,canal,sku)
);
alter table public.procura_peca enable row level security;
revoke all on public.procura_peca from public, anon, authenticated, service_role;

create function public.registrar_procura(p_dia date, p_pessoa text, p_canal text, p_itens jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 60
    then raise exception 'Procura inválida.'; end if;
  insert into public.procura_peca as p (dia,pessoa,canal,sku,qtd,falta,zerou)
    select p_dia,p_pessoa,p_canal,i.sku,i.qtd,i.falta,coalesce(i.falta=i.qtd,false)
      from jsonb_to_recordset(p_itens) as i(sku text,qtd int,falta int) order by i.sku
    on conflict(dia,pessoa,canal,sku) do update set
      qtd=greatest(p.qtd,excluded.qtd),falta=greatest(p.falta,excluded.falta),
      zerou=p.zerou or excluded.zerou,ultima_em=clock_timestamp();
end $$;

-- Lê também a coleta privada anterior à instalação. O histórico permanece privado e o
-- agrupamento tolera reenvio pelo Storage após perda de resposta da RPC.
create function public.resumo_procura(p_inicio date, p_fim date, p_canal text default null)
returns table (sku text,consultas int,pecas int,faltaram int,zerado int,parcial int,desconhecido int)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  with arquivos as (
    select regexp_match(name,'^([0-9]{4}-[0-9]{2}-[0-9]{2})/([a-f0-9]{32})_(site|whatsapp|pdv)_([a-z-]+)_([A-Z0-9]+)_([0-9]{1,2})_(x|[0-9]{1,2})[.]json$') a
      from storage.objects where bucket_id='uj-procura-v1'
      and name >= to_char(p_inicio,'YYYY-MM-DD')||'/' and name < to_char(p_fim+1,'YYYY-MM-DD')||'/'
  ), todos as (
    select to_char(p.dia,'YYYY-MM-DD') dia,p.pessoa,p.canal,p.sku,p.qtd,p.falta,p.zerou
      from public.procura_peca p where p.dia between p_inicio and p_fim
    union all
    select a[1],a[2],a[3],a[4]||':'||a[5],a[6]::int,nullif(a[7],'x')::int,a[6]=a[7] from arquivos where a is not null
  ), intencoes as (
    select t.sku,max(t.qtd) qtd,max(t.falta) falta,bool_or(t.zerou) zerou from todos t
      where p_canal is null or t.canal=p_canal group by t.dia,t.pessoa,t.sku
  )
  select i.sku,count(*)::int,sum(i.qtd)::int,coalesce(sum(i.falta),0)::int,
    count(*) filter(where i.zerou)::int,count(*) filter(where not i.zerou and i.falta>0)::int,
    count(*) filter(where i.falta is null)::int from intencoes i group by i.sku;
$$;
revoke all on function public.registrar_procura(date,text,text,jsonb),public.resumo_procura(date,date,text) from public,anon,authenticated;
grant execute on function public.registrar_procura(date,text,text,jsonb),public.resumo_procura(date,date,text) to service_role;
notify pgrst, 'reload schema';
