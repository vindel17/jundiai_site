-- Rascunho por aluno e conta. Nunca substitui a reserva de produção ou prende saldo.
create table public.revisao_kit (
  reserva uuid not null references public.reserva on delete cascade,
  familia uuid not null,
  versao int not null default 1,
  tamanhos jsonb not null,
  canal text not null check (canal in ('casa','loja','ponto')),
  ponto uuid references public.ponto,
  atualizado timestamptz not null default clock_timestamp(),
  primary key (reserva,familia),
  check (ponto is null or canal='ponto')
);
alter table public.revisao_kit enable row level security;
revoke all on public.revisao_kit from public,anon,authenticated,service_role;
grant select on public.revisao_kit to service_role;

-- A mesma trava cobre salvar, converter e cancelar uma reserva. O telefone vem
-- exclusivamente da sessão verificada. Preserva o nono dígito opcional do WhatsApp.
create function interno.reserva_da_familia(p_id uuid,p_fone text)
returns public.reserva language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare r public.reserva;
begin
  select * into r from public.reserva where id=p_id and status<>'cancelada'
    and interno.telefone_aviso_voucher(ltrim(telefone,'+')) =
        interno.telefone_aviso_voucher(ltrim(p_fone,'+')) for update;
  if not found then raise exception 'Reserva indisponível. Volte à sua conta.'; end if;
  return r;
end $$;

create function public.salvar_revisao_kit(p_id uuid, p_familia uuid, p_fone text,
  p_versao int, p_tamanhos jsonb, p_canal text, p_ponto uuid)
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare n int; atual public.revisao_kit;
begin
  perform interno.reserva_da_familia(p_id,p_fone);
  if p_familia is null or exists(select from public.venda_ponto where reserva_id=p_id and estado<>'cancelado') then
    raise exception 'Este kit já tem pedido. Consulte seus pedidos.';
  end if;
  if p_ponto is not null and not exists(select from public.ponto where id=p_ponto and estado='ativo') then
    raise exception 'Ponto indisponível. Escolha outro local.';
  end if;
  if coalesce(jsonb_typeof(p_tamanhos),'')<>'object'
    or not p_tamanhos ?& array['curta','longa','inferior','calca','blusa']
    or (select count(*) from jsonb_each(p_tamanhos))<>5
    or exists(select from jsonb_each(p_tamanhos) as t(k,v)
       where v <> 'null' and (jsonb_typeof(v)<>'string' or (v#>>'{}') not in ('4','6','8','10','12','14','P','M','G'))) then
    raise exception 'Revise os tamanhos.';
  end if;
  select * into atual from public.revisao_kit where reserva=p_id and familia=p_familia;
  if found and atual.tamanhos=p_tamanhos and atual.canal=p_canal and atual.ponto is not distinct from p_ponto then
    return atual.versao;
  end if;
  if coalesce(atual.versao,0) is distinct from p_versao then
    raise exception 'Este rascunho mudou em outra tela. Reabra o kit para continuar.';
  end if;
  insert into public.revisao_kit(reserva,familia,tamanhos,canal,ponto)
    values(p_id,p_familia,p_tamanhos,p_canal,p_ponto)
    on conflict (reserva,familia) do update set tamanhos=excluded.tamanhos,canal=excluded.canal,
      ponto=excluded.ponto,versao=revisao_kit.versao+1,atualizado=clock_timestamp() returning versao into n;
  return n;
end $$;

create function interno.proteger_reserva_vendida() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if old.status is distinct from new.status and exists(
    select from public.venda_ponto where reserva_id=old.id and estado<>'cancelado'
  ) then raise exception 'A reserva já tem pedido. Acompanhe o pedido antes de mudar a reserva.'; end if;
  return new;
end $$;
create trigger proteger_reserva_vendida before update of status on public.reserva
for each row execute function interno.proteger_reserva_vendida();

-- Sem horários fictícios. A gestão prepara a grade e só então liga a exigência.
alter table public.config_estoque add column agenda_ativa boolean not null default false;
create table public.janela_operacao (
  id uuid primary key default gen_random_uuid(),
  canal text not null check(canal in ('loja','ponto','casa')),
  ponto uuid references public.ponto,
  inicio timestamptz not null, fim timestamptz not null,
  limite int not null check(limite between 1 and 2000),
  aberta boolean not null default true,
  autor uuid not null,
  check ((canal='ponto')=(ponto is not null)),
  check (fim>inicio and fim-inicio<=interval '18 hours'),
  unique nulls not distinct (canal,ponto,inicio)
);
create index janela_disponivel on public.janela_operacao(inicio) where aberta;
alter table public.janela_operacao enable row level security;
revoke all on public.janela_operacao from public,anon,authenticated,service_role;
grant select on public.janela_operacao to service_role;

alter table public.venda_ponto
  add column janela uuid references public.janela_operacao,
  add column etapa text check(etapa in
    ('aguarda','fila','separacao','pronto','expedicao','transito','ocorrencia','entregue'));
create index venda_janela on public.venda_ponto(janela) where janela is not null and estado<>'cancelado';
create index venda_canal_ativa on public.venda_ponto(canal,estado,pago) where estado in ('pagamento','rota','disponivel');
create index venda_ponto_dia on public.venda_ponto(ponto,criado) where ponto is not null and estado<>'cancelado';

-- Janela da loja = retirada. Casa e parceiro = saída da central, sem promessa
-- de horário de chegada. A unidade é um pedido na loja e em casa, volume no ponto.
create function interno.vagas_janela(j public.janela_operacao)
returns int language sql stable set search_path=pg_catalog,public,pg_temp as $$
  select greatest(0,j.limite - coalesce(sum(greatest(1,cardinality(v.pacotes))),0)::int)
  from public.venda_ponto v where v.janela=j.id and v.estado<>'cancelado'
$$;
create function interno.vagas_ponto(p public.ponto, dia date)
returns int language sql stable set search_path=pg_catalog,public,pg_temp as $$
  with guarda as (
    select coalesce(sum(greatest(1,cardinality(pacotes))),0)::int +
      (select count(*)::int from public.troca_ponto where ponto=p.id and estado='recebida') n
    from public.venda_ponto where ponto=p.id and estado in ('pagamento','rota','disponivel')
  ), por_dia as (
    select coalesce(sum(greatest(1,cardinality(v.pacotes))),0)::int n
    from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
    where v.ponto=p.id and v.estado<>'cancelado'
      and (coalesce(j.inicio,v.criado) at time zone 'America/Sao_Paulo')::date=dia
  )
  select case when p.estado<>'ativo' or p.capacidade is null or p.diario is null then 0
    else greatest(0,least(p.capacidade-guarda.n,p.diario-por_dia.n)) end from guarda,por_dia
$$;

-- Sem expor pedidos ou a capacidade comercial no seletor das famílias.
create function public.opcoes_operacao(p_canal text,p_ponto uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare p public.ponto; ligada boolean; opcoes jsonb;
begin
  select agenda_ativa into ligada from public.config_estoque;
  if p_canal='ponto' then
    select * into p from public.ponto where id=p_ponto and estado='ativo';
    if not found then return jsonb_build_object('ativa',ligada,'disponivel',false,'janelas','[]'::jsonb); end if;
  end if;
  if not ligada then
    return jsonb_build_object('ativa',false,'disponivel',p_canal<>'ponto' or
      interno.vagas_ponto(p,(now() at time zone 'America/Sao_Paulo')::date)>0, 'janelas','[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.inicio),'[]'::jsonb) into opcoes from (
    select j.id,j.inicio,j.fim from public.janela_operacao j
    where j.canal=p_canal and j.ponto is not distinct from p_ponto and j.aberta
      and j.inicio>now()+interval '30 minutes' and interno.vagas_janela(j)>0
      and (p_canal<>'ponto' or interno.vagas_ponto(p,(j.inicio at time zone 'America/Sao_Paulo')::date)>0)
    order by j.inicio limit 240
  ) a;
  return jsonb_build_object('ativa',true,'disponivel',jsonb_array_length(opcoes)>0,'janelas',opcoes);
end $$;

-- A gestão publica em lote (ex. 08:00–16:00 dividido em intervalos de 30 min).
-- A trava única da configuração também sincroniza a mudança de modo com o checkout.
create function public.gerir_agenda(p_autor uuid,p_dados jsonb)
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  modo text:=p_dados->>'acao'; canal_escolhido text:=p_dados->>'canal';
  parceiro uuid:=(p_dados->>'ponto')::uuid;
  cota int:=(p_dados->>'limite')::int; minutos int:=(p_dados->>'minutos')::int;
  primeiro timestamptz; ultimo timestamptz; intervalo interval; n int;
begin
  if p_autor is null then raise exception 'Acesso restrito.'; end if;
  perform from public.config_estoque for update;
  if modo='agenda' then
    if (p_dados->>'ativa')::boolean and not exists(
      select from public.janela_operacao where aberta and inicio>now()+interval '30 minutes'
    ) then raise exception 'Cadastre pelo menos uma janela futura antes de ativar.'; end if;
    update public.config_estoque set agenda_ativa=(p_dados->>'ativa')::boolean;
    return 1;
  elsif modo='alterar_janela' then
    update public.janela_operacao set aberta=(p_dados->>'aberta')::boolean,autor=p_autor
      where id=(p_dados->>'id')::uuid and inicio>now();
    if not found then raise exception 'Esta janela não está mais disponível.'; end if;
    return 1;
  elsif modo is distinct from 'criar_janelas' then raise exception 'Ação inválida.'; end if;
  primeiro:=((p_dados->>'dia')::date+(p_dados->>'inicio')::time) at time zone 'America/Sao_Paulo';
  ultimo:=((p_dados->>'dia')::date+(p_dados->>'fim')::time) at time zone 'America/Sao_Paulo';
  intervalo:=make_interval(mins=>minutos);
  if primeiro<=now()+interval '30 minutes' or primeiro>now()+interval '120 days'
    or ultimo<=primeiro or ultimo-primeiro>interval '18 hours'
    or minutos not between 10 and 1080 or mod(extract(epoch from ultimo-primeiro),minutos*60)<>0 then
    raise exception 'Confira a data e use intervalos que preencham o período inteiro.';
  end if;
  if canal_escolhido='ponto' and not exists(select from public.ponto
    where id=parceiro and estado='ativo' and diario>=cota and capacidade is not null) then
    raise exception 'Confira o ponto ativo e o limite diário declarado.';
  end if;
  if exists(select from public.janela_operacao j where j.canal=canal_escolhido and j.ponto is not distinct from parceiro
    and j.inicio<ultimo and j.fim>primeiro) then raise exception 'Já existe janela neste período e destino.'; end if;
  insert into public.janela_operacao(canal,ponto,inicio,fim,limite,autor)
    select canal_escolhido,parceiro,t,t+intervalo,cota,p_autor
    from generate_series(primeiro,ultimo-intervalo,intervalo) t;
  get diagnostics n=row_count;
  return n;
end $$;

create function public.painel_agenda(p_dia date)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object(
    'ativa',(select agenda_ativa from public.config_estoque),
    'janelas',coalesce((select jsonb_agg(jsonb_build_object(
      'id',j.id,'inicio',j.inicio,'fim',j.fim,'canal',j.canal,'ponto',j.ponto,'nome',p.nome,
      'limite',j.limite,'aberta',j.aberta,'livres',interno.vagas_janela(j),
      'possiveis',least(interno.vagas_janela(j),case when p.id is not null then interno.vagas_ponto(p,p_dia) end)
    ) order by j.inicio,j.canal,p.nome)
    from public.janela_operacao j left join public.ponto p on p.id=j.ponto
    where j.inicio>=p_dia::timestamp at time zone 'America/Sao_Paulo'
      and j.inicio<(p_dia+1)::timestamp at time zone 'America/Sao_Paulo'),'[]'::jsonb),
    'pontos',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'nome',p.nome,'bairro',p.bairro,'diario',p.diario,'limite',p.capacidade,
      'livres',interno.vagas_ponto(p,p_dia)
    ) order by p.bairro,p.nome) from public.ponto p where p.estado='ativo'),'[]'::jsonb)
  )
$$;

-- A mesma ordem de travas é usada na criação e na ampliação do número de volumes.
create function interno.exigir_vaga(p_canal text,p_ponto uuid,p_janela uuid,p_qtd int,
  p_novo boolean,p_criado timestamptz)
returns void language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare j public.janela_operacao; p public.ponto; ligada boolean;
begin
  select agenda_ativa into ligada from public.config_estoque for share;
  if p_novo and ligada is distinct from (p_janela is not null) then
    raise exception 'A agenda mudou. Atualize as opções de recebimento.';
  end if;
  if p_canal='ponto' then
    select * into p from public.ponto where id=p_ponto for update;
    if not found or p.estado<>'ativo' then raise exception 'Ponto indisponível. Escolha outro local.'; end if;
  end if;
  if p_janela is not null then
    select * into j from public.janela_operacao where id=p_janela and canal=p_canal
      and ponto is not distinct from p_ponto for update;
    if not found or (p_novo and (not j.aberta or j.inicio<=clock_timestamp()+interval '30 minutes'))
      or interno.vagas_janela(j)<p_qtd then
      raise exception 'Horário indisponível. Atualize e escolha outra opção.';
    end if;
  end if;
  if p_canal='ponto' and interno.vagas_ponto(p,
    (coalesce(j.inicio,p_criado) at time zone 'America/Sao_Paulo')::date)<p_qtd then
    raise exception 'O ponto atingiu seu limite de pacotes. Confira o destino ou a quantidade.';
  end if;
end $$;
revoke all on function interno.proteger_reserva_vendida(), interno.reserva_da_familia(uuid,text),
  interno.vagas_janela(public.janela_operacao),interno.vagas_ponto(public.ponto,date),
  interno.exigir_vaga(text,uuid,uuid,int,boolean,timestamptz)
  from public,anon,authenticated,service_role;
revoke all on function public.salvar_revisao_kit(uuid,uuid,text,int,jsonb,text,uuid),
  public.opcoes_operacao(text,uuid),public.gerir_agenda(uuid,jsonb),public.painel_agenda(date)
  from public,anon,authenticated;
grant execute on function public.salvar_revisao_kit(uuid,uuid,text,int,jsonb,text,uuid),
  public.opcoes_operacao(text,uuid),public.gerir_agenda(uuid,jsonb),public.painel_agenda(date)
  to service_role;
