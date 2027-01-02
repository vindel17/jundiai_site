-- O calendário é explícito. Sem expediente confirmado não há prazo inventado.
alter table public.config_estoque add column fila_ativa boolean not null default false;
alter table public.venda_ponto
  add column prazo_ativo boolean not null default false,
  add column guardar_ate timestamptz,
  add column prorrogado boolean not null default false,
  add column lembrete_em timestamptz,
  add column tentativa_lembrete timestamptz;
alter table public.aviso_ponto add column entrega_em timestamptz, add column falha_em timestamptz;
create table interno.expediente (
  dia date primary key, abertura timestamptz not null, fechamento timestamptz not null,
  check(abertura<fechamento)
);
create table interno.fila_peca (
  id uuid primary key default gen_random_uuid(), familia uuid not null, telefone text not null, sku text not null,
  deseja int not null check(deseja between 0 and 20), parcial boolean not null,
  entrou timestamptz not null default clock_timestamp(), consentiu timestamptz not null default clock_timestamp(),
  estado text not null check(estado in ('espera','oferta','pausa','encerrada'))
);
create unique index uma_fila_por_peca on interno.fila_peca(familia,sku) where estado<>'encerrada';
create index ordem_fila on interno.fila_peca(entrou,id) where estado='espera';
create table interno.oferta_peca (
  id uuid primary key default gen_random_uuid(), fila uuid not null references interno.fila_peca,
  qtd int not null check(qtd between 1 and 20), da_loja int not null check(da_loja between 0 and qtd),
  criada timestamptz not null default clock_timestamp(), ate timestamptz not null,
  tentativa timestamptz, enviada timestamptz, entregue timestamptz, falha timestamptz,
  estado text not null check(estado in ('oferta','aceita','recusada','vencida','sem_contato'))
);
create unique index uma_oferta_por_fila on interno.oferta_peca(fila) where estado='oferta';
create index vencimento_oferta on interno.oferta_peca(ate) where estado='oferta';
revoke all on interno.expediente,interno.fila_peca,interno.oferta_peca from public,anon,authenticated,service_role;

create function interno.minutos_abertos(p_inicio timestamptz,p_min int) returns timestamptz
language plpgsql stable set search_path=pg_catalog,pg_temp as $$
declare r record; restante interval:=make_interval(mins=>p_min); inicio timestamptz;
begin
  for r in select * from interno.expediente where fechamento>p_inicio order by dia loop
    inicio:=greatest(r.abertura,p_inicio);
    if r.fechamento-inicio>=restante then return inicio+restante; end if;
    restante:=restante-(r.fechamento-inicio);
  end loop;
  return null;
end $$;

create function interno.fim_proximo_dia(p_instante timestamptz) returns timestamptz
language sql stable set search_path=pg_catalog,pg_temp as $$
  select fechamento from interno.expediente where dia>(p_instante at time zone 'America/Sao_Paulo')::date
    order by dia limit 1
$$;
create function public.configurar_reposicao(p_autor uuid,p_id uuid,p_dados jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  de date:=(p_dados->>'de')::date; ate date:=(p_dados->>'ate')::date;
  ab time:=(p_dados->>'abre')::time; fe time:=(p_dados->>'fecha')::time;
begin
  if not interno.iniciar_comando(p_id,p_autor::text,'expediente',p_dados) then return; end if;
  perform from public.config_estoque for update;
  if p_dados ? 'ativa' then
    if (p_dados->>'ativa')::boolean and
      (interno.minutos_abertos(clock_timestamp(),120) is null or interno.fim_proximo_dia(clock_timestamp()) is null)
      then raise exception 'Cadastre o expediente dos próximos dias antes de abrir a fila.'; end if;
    update public.config_estoque set fila_ativa=(p_dados->>'ativa')::boolean;
  else
    if de is null or ate is null or ate-de not between 0 and 90 or ab is null or fe is null or ab>=fe or
      jsonb_typeof(p_dados->'dias') is distinct from 'array' then raise exception 'Confira datas e horários.'; end if;
    if exists(select from interno.oferta_peca where estado='oferta' and interno.oferta_peca.ate is not null
      and (interno.oferta_peca.ate at time zone 'America/Sao_Paulo')::date>=de) then
      raise exception 'Aguarde as ofertas em andamento antes de alterar esse expediente.'; end if;
    insert into interno.expediente(dia,abertura,fechamento)
      select de+n,((de+n)+ab) at time zone 'America/Sao_Paulo',((de+n)+fe) at time zone 'America/Sao_Paulo'
      from generate_series(0,ate-de) n where (p_dados->'dias') ? (extract(isodow from de+n)::int)::text
      on conflict(dia) do update set abertura=excluded.abertura,fechamento=excluded.fechamento;
    if p_dados->>'fechado'='sim' and de=ate then delete from interno.expediente where dia=de; end if;
  end if;
  perform interno.ofertar_pecas();
end $$;

-- Reservas antigas mantêm as condições originais, inclusive as já prontas.
create function interno.marcar_prazo_novo() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.pagar_na_retirada and not old.pagar_na_retirada then
    new.prazo_ativo:=(select fila_ativa from public.config_estoque);
  end if;
  return new;
end $$;
create trigger prazo_nova_sacola before update of pagar_na_retirada on public.venda_ponto
  for each row execute function interno.marcar_prazo_novo();

create or replace function public.separacao_loja_disponivel()
returns boolean language sql security definer stable set search_path=pg_catalog,public,pg_temp as $$
  select ativo and limite_loja >
    (select count(*) from public.venda_ponto where canal='loja' and estado in ('pagamento','rota','disponivel'))
    + (select count(*) from interno.oferta_peca where estado='oferta') from public.config_estoque
$$;

create function interno.devolver_oferta(o interno.oferta_peca,p_sku text,p_motivo text) returns void
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
  perform interno.contexto_estoque('liberar_oferta','fila',o.id,p_motivo);
  update public.saldo_central set saldo=saldo+o.qtd,reservado=reservado-o.qtd,
    loja=loja+o.da_loja,reservado_loja=reservado_loja-o.da_loja where sku=p_sku;
  if not found then raise exception 'Confira a disponibilidade da oferta.'; end if;
  update interno.oferta_peca set estado=p_motivo where id=o.id and estado='oferta';
  if not found then raise exception 'Oferta encerrada.'; end if;
  perform set_config('uj.movimento','',true);
end $$;
create or replace function interno.ofertar_pecas() returns void language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
declare
  f interno.fila_peca; s public.saldo_central; n int; local_qtd int; vence timestamptz;
  oid uuid; vagas int;
begin
  if not exists(select from public.config_estoque where ativo and fila_ativa) then return; end if;
  select limite_loja into vagas from public.config_estoque where ativo and fila_ativa for update;
  if not found then return; end if;
  vagas:=vagas-(select count(*) from public.venda_ponto where canal='loja' and estado in ('pagamento','rota','disponivel'))
              -(select count(*) from interno.oferta_peca where estado='oferta');
  if vagas<=0 then return; end if;
  vence:=interno.minutos_abertos(clock_timestamp(),120);
  if vence is null or interno.fim_proximo_dia(vence) is null then return; end if;
  -- Travas de estoque em ordem de SKU, concessões por hora de entrada.
  perform from public.saldo_central a where not a.suspenso and a.saldo>0 and exists(
    select from interno.fila_peca e where e.estado='espera' and e.sku=a.sku) order by a.sku for update;
  for f in select * from interno.fila_peca where estado='espera' and deseja>0 order by entrou,id for update loop
    exit when vagas<=0;
    select * into s from public.saldo_central where sku=f.sku and not suspenso and saldo>0 for update;
    if not found or (not f.parcial and s.saldo<f.deseja) then continue; end if;
    n:=least(f.deseja,s.saldo); local_qtd:=greatest(0,n-(s.saldo-s.loja));
    insert into interno.oferta_peca(fila,qtd,da_loja,ate,estado) values(f.id,n,local_qtd,vence,'oferta') returning id into oid;
    perform interno.contexto_estoque('oferta','fila',oid);
    update public.saldo_central set saldo=saldo-n,reservado=reservado+n,
      loja=loja-local_qtd,reservado_loja=reservado_loja+local_qtd where sku=f.sku;
    update interno.fila_peca set estado='oferta' where id=f.id;
    vagas:=vagas-1;
  end loop;
  perform set_config('uj.movimento','',true);
end $$;

create function public.atualizar_reposicao() returns void language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare o interno.oferta_peca; f interno.fila_peca;
begin
  perform from public.config_estoque for update;
  for o in select * from interno.oferta_peca where estado='oferta' and ate<=clock_timestamp() order by ate for update loop
    select * into strict f from interno.fila_peca where id=o.fila for update;
    perform interno.devolver_oferta(o,f.sku,case when o.entregue is null then 'sem_contato' else 'vencida' end);
    update interno.fila_peca set estado=case when o.entregue is null then 'pausa' else 'encerrada' end where id=f.id;
  end loop;
  -- Guarda vencida vira pendência de retorno físico. Pagamento em conferência é intocável.
  update public.venda_ponto set cancelamento_em=clock_timestamp()
    where prazo_ativo and guardar_ate<=clock_timestamp() and estado='pagamento' and etapa='pronto'
      and cancelamento_em is null and conferencia_em is null;
  perform interno.ofertar_pecas();
end $$;

-- A família só atua na própria conta, associada ao telefone verificado pelo servidor.
create function public.operar_fila_peca(p_familia uuid,p_telefone text,p_acao text,p_dados jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  k text:=p_dados->>'sku'; n int:=(p_dados->>'qtd')::int; oid uuid:=(p_dados->>'oferta')::uuid;
  fid uuid:=(p_dados->>'fila')::uuid; pedido uuid:=(p_dados->>'venda')::uuid; novo_fim timestamptz;
  f interno.fila_peca; o interno.oferta_peca; v public.venda_ponto; pedido_loja jsonb;
  item jsonb:=p_dados->'item'; ab boolean;
begin
  if p_familia is null or nullif(trim(p_telefone),'') is null then raise exception 'Confirme sua conta.'; end if;
  select ativo and fila_ativa into ab from public.config_estoque for update;
  if p_acao='prorrogar' then
    select * into v from public.venda_ponto where id=pedido and familia=p_familia and pagar_na_retirada
      and prazo_ativo and not prorrogado and guardar_ate>clock_timestamp() and estado='pagamento'
      and etapa='pronto' and conferencia_em is null and cancelamento_em is null for update;
    if not found or public.separacao_loja_disponivel() is not true then
      raise exception 'Não foi possível ampliar a guarda. Fale com a loja.'; end if;
    novo_fim:=interno.fim_proximo_dia(v.guardar_ate);
    if novo_fim is null then raise exception 'Consulte a equipe sobre o próximo dia de atendimento.'; end if;
    update public.venda_ponto set prorrogado=true,guardar_ate=novo_fim,lembrete_em=null,tentativa_lembrete=null where id=pedido;
    return pedido;
  end if;
  if p_acao='entrar' then
    if ab is not true or not interno.sku_uniforme(k) or coalesce(n,0) not between 1 and 20
      or p_dados->>'aceito' is distinct from 'sim' then raise exception 'Confira o tamanho, a quantidade e o aceite da fila.'; end if;
    select * into f from interno.fila_peca where familia=p_familia and sku=k and estado<>'encerrada' for update;
    if found then return f.id; end if;
    if not exists(select from public.saldo_central where sku=k and not suspenso and saldo<n) then
      raise exception 'Atualize o saldo antes de entrar na fila.'; end if;
    insert into interno.fila_peca(familia,telefone,sku,deseja,parcial,estado)
      values(p_familia,p_telefone,k,n,coalesce((p_dados->>'parcial')::boolean,false),'espera') returning id into fid;
    -- Não duplicar aviso informativo pendente na mesma variação.
    update public.aviso_ponto set substituido=true where telefone=p_telefone and sku=k and enviado is null;
  else
    select * into f from interno.fila_peca where id=fid and familia=p_familia and telefone=p_telefone for update;
    if not found then raise exception 'Solicitação indisponível para esta conta.'; end if;
    if p_acao='aceitar' and exists(select from interno.oferta_peca where id=oid and fila=f.id and estado='aceita') then return oid; end if;
    select * into o from interno.oferta_peca where fila=f.id and estado='oferta' for update;
    if p_acao='sair' then
      if o.id is not null then perform interno.devolver_oferta(o,f.sku,'recusada'); end if;
      update interno.fila_peca set estado='encerrada' where id=f.id;
    elsif p_acao='retomar' and f.estado='pausa' and ab then
      update interno.fila_peca set estado='espera' where id=f.id;
    elsif p_acao='aceitar' and f.estado='oferta' and o.id=oid and o.ate>clock_timestamp() then
      if item->>'sku' is distinct from f.sku or (item->>'qty')::int is distinct from o.qtd
        or coalesce((item->>'preco')::int,0)<=0 or coalesce(length(trim(p_dados->>'aluno')),0) not between 1 and 120
        or coalesce(length(trim(p_dados->>'escola')),0) not between 2 and 150 then
        raise exception 'Confira a oferta, aluno e escola.'; end if;
      -- Libera e reaproveita a vaga e o saldo sob as mesmas travas, sem intervalo de venda.
      perform interno.devolver_oferta(o,f.sku,'aceita');
      update interno.fila_peca set deseja=deseja-o.qtd,
        estado=case when deseja=o.qtd then 'encerrada' else 'espera' end where id=f.id;
      pedido_loja:=jsonb_build_object('venda',oid,'canal','loja','aluno',p_dados->>'aluno','escola',p_dados->>'escola',
        'itens',jsonb_build_array(item),'total',o.qtd*(item->>'preco')::int,'frete',0);
      perform public.solicitar_separacao_loja(p_familia,p_telefone,pedido_loja);
      fid:=oid;
    else raise exception 'A situação mudou. Confira sua fila novamente.';
    end if;
  end if;
  perform interno.ofertar_pecas();
  return fid;
end $$;

create function public.minhas_esperas(p_familia uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'sku',f.sku,'deseja',f.deseja,'parcial',f.parcial,'estado',f.estado,
    'oferta',o.id,'qtd',o.qtd,'ate',o.ate) order by f.entrou),'[]')
  from interno.fila_peca f left join interno.oferta_peca o on o.fila=f.id and o.estado='oferta'
  where f.familia=p_familia and f.estado<>'encerrada'
$$;

-- Uma compra confirmada pelo site encerra o interesse correspondente. O aceite
-- da própria oferta já abateu a quantidade e não passa por aqui de novo.
create function interno.encerrar_interesse() returns trigger language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare i record;
begin
  if exists(select from interno.oferta_peca where id=new.id and estado='aceita') then return new; end if;
  for i in select * from jsonb_to_recordset(new.itens) it(sku text,qty int) order by sku loop
    if exists(select from interno.fila_peca where familia=new.familia and sku=i.sku and estado='oferta') then
      raise exception 'Você já tem uma oferta para esse tamanho. Confira Meus pedidos antes de continuar.'; end if;
    update interno.fila_peca set estado=case when deseja<=i.qty then 'encerrada' else estado end,
      deseja=greatest(0,deseja-i.qty) where familia=new.familia and sku=i.sku and estado in ('espera','pausa');
  end loop;
  return new;
end $$;
create trigger fechar_interesse after insert on public.venda_ponto for each row execute function interno.encerrar_interesse();

alter table public.aviso_ponto add column substituido boolean not null default false;
-- Avisos simples não reservam. No máximo o saldo residual por janela de duas
-- horas, mesmo com múltiplos trabalhadores lendo simultaneamente.
create or replace function public.obter_avisos_ponto() returns setof public.aviso_ponto
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform from public.config_estoque for update;
  perform interno.ofertar_pecas();
  return query
  with simples as (
    select a.id,row_number() over(partition by a.sku order by a.criado,a.id) pos,s.saldo-
      (select count(*) from public.aviso_ponto x where x.sku=a.sku and
        (x.enviado>clock_timestamp()-interval '2 hours' or (x.enviado is null and x.tentativa>clock_timestamp()-interval '5 minutes'))) vagas
    from public.aviso_ponto a join public.saldo_central s on s.sku=a.sku
    where not s.suspenso and s.saldo>0 and a.enviado is null and not a.substituido
      and (a.tentativa is null or a.tentativa<clock_timestamp()-interval '5 minutes')
  ), elegiveis as (
    select a.id from public.aviso_ponto a where a.enviado is null and not a.substituido
      and (a.tentativa is null or a.tentativa<clock_timestamp()-interval '5 minutes')
      and (exists(select from simples b where b.id=a.id and b.pos<=b.vagas)
      or exists(select from public.venda_ponto v where v.id=a.venda and
        ((not a.sacola and v.estado='disponivel') or (a.sacola and v.estado='pagamento' and v.etapa='pronto'
          and v.cancelamento_em is null and v.conferencia_em is null))))
    order by (a.venda is null),a.tentativa nulls first,a.criado limit 15 for update skip locked
  )
  update public.aviso_ponto a set tentativa=clock_timestamp() from elegiveis e where a.id=e.id returning a.*;
end $$;

-- O aviso chega pelo webhook assinado da Meta. Falha e "enviado" não iniciam o prazo.
create function public.retorno_aviso_estoque(p_tipo text,p_id uuid,p_status text)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare instante timestamptz:=clock_timestamp(); vid uuid; limite timestamptz;
begin
  if p_status not in ('sent','delivered','read','failed') then return; end if;
  if p_tipo='oferta' then
    if p_status in ('delivered','read') then
      limite:=interno.minutos_abertos(instante,120);
      update interno.oferta_peca set entregue=instante,enviada=coalesce(enviada,instante),falha=null,
        ate=greatest(ate,limite) where id=p_id and estado='oferta' and entregue is null and ate>instante;
    elsif p_status='failed' then
      update interno.oferta_peca set falha=instante where id=p_id and entregue is null and estado='oferta';
    else update interno.oferta_peca set enviada=coalesce(enviada,instante) where id=p_id; end if;
  elsif p_tipo='sacola' then
    if p_status in ('delivered','read') then
      update public.aviso_ponto set entrega_em=instante,enviado=coalesce(enviado,instante),falha_em=null
        where id=p_id and sacola and entrega_em is null returning venda into vid;
      if vid is not null then
        update public.venda_ponto set guardar_ate=interno.fim_proximo_dia(instante)
          where id=vid and prazo_ativo and etapa='pronto' and estado='pagamento' and guardar_ate is null;
      end if;
    elsif p_status='failed' then update public.aviso_ponto set falha_em=instante where id=p_id and sacola and entrega_em is null;
    end if;
  elsif p_tipo='lembrete' and p_status in ('sent','delivered','read') then
    update public.venda_ponto set lembrete_em=coalesce(lembrete_em,instante) where id=p_id;
  end if;
end $$;

-- Fila de saída separada dos avisos informativos. Nenhum dado de contato é
-- apresentado ao PDV ou ao assistente de planejamento.
create function public.avisos_de_reposicao()
returns table(tipo text,id uuid,telefone text,sku text,qtd int,ate timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  perform public.atualizar_reposicao();
  return query
    with elegiveis as (
      select o.id from interno.oferta_peca o where o.estado='oferta' and o.enviada is null and o.falha is null
        and o.ate>clock_timestamp() and (o.tentativa is null or o.tentativa<clock_timestamp()-interval '5 minutes')
        order by o.criada limit 15 for update skip locked
    ), marcadas as (
      update interno.oferta_peca o set tentativa=clock_timestamp() from elegiveis e where o.id=e.id returning o.*
    ) select 'oferta'::text,m.id,f.telefone,f.sku,m.qtd,m.ate from marcadas m join interno.fila_peca f on f.id=m.fila;
  return query
    with elegiveis as (
      select v.id from public.venda_ponto v where v.prazo_ativo and v.estado='pagamento' and v.etapa='pronto'
        and v.conferencia_em is null and v.cancelamento_em is null and v.lembrete_em is null
        and v.guardar_ate between clock_timestamp() and clock_timestamp()+interval '2 hours'
        and (v.tentativa_lembrete is null or v.tentativa_lembrete<clock_timestamp()-interval '5 minutes')
        order by v.guardar_ate limit 15 for update skip locked
    ) update public.venda_ponto v set tentativa_lembrete=clock_timestamp() from elegiveis e where v.id=e.id
      returning 'lembrete'::text,v.id,v.telefone,null::text,null::int,v.guardar_ate;
end $$;

-- A liberação de pedido não disputa com a próxima pessoa da fila.
create or replace function public.operar_ponto(acao text,uid_atual uuid,fone text,gestor boolean,dados jsonb,p_endereco jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if acao in ('cancelar','estoque','limite_loja','pedido') then perform from public.config_estoque for update; end if;
  if acao='aviso' then
    if exists(select from interno.fila_peca where familia=uid_atual and sku=dados->>'sku' and estado<>'encerrada') then
      raise exception 'Você já está na fila. Consulte Meus pedidos.'; end if;
    update public.aviso_ponto set substituido=false where telefone=fone and sku=dados->>'sku' and enviado is null;
  end if;
  perform interno.contexto_estoque(acao,uid_atual::text,(dados->>'venda')::uuid);
  perform public.operar_ponto_0029(acao,uid_atual,fone,gestor,dados,p_endereco);
  perform set_config('uj.movimento','',true);
  if acao in ('cancelar','estoque','limite_loja') then perform interno.ofertar_pecas(); end if;
end $$;

revoke all on function interno.minutos_abertos(timestamptz,int),interno.fim_proximo_dia(timestamptz),
  interno.marcar_prazo_novo(),interno.devolver_oferta(interno.oferta_peca,text,text),interno.encerrar_interesse()
  from public,anon,authenticated,service_role;
revoke all on function public.configurar_reposicao(uuid,uuid,jsonb),public.operar_fila_peca(uuid,text,text,jsonb),
  public.minhas_esperas(uuid),public.atualizar_reposicao(),public.retorno_aviso_estoque(text,uuid,text),public.avisos_de_reposicao()
  from public,anon,authenticated;
grant execute on function public.configurar_reposicao(uuid,uuid,jsonb),public.operar_fila_peca(uuid,text,text,jsonb),
  public.minhas_esperas(uuid),public.atualizar_reposicao(),public.retorno_aviso_estoque(text,uuid,text),public.avisos_de_reposicao()
  to service_role;
