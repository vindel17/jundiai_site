-- Abastecimento da parceira, produção e venda física. Nenhuma venda do
-- e-commerce é inserida nas tabelas do PDV. Todas as RPCs são do servidor.
create table interno.remessa_loja (
  id uuid primary key, sku text not null references public.saldo_central,
  qtd int not null check(qtd>0), enviada timestamptz not null default clock_timestamp(),
  prevista date not null, recebida timestamptz, devolvida timestamptz,
  check(recebida is null or devolvida is null)
);
create table interno.producao_peca (
  id uuid primary key, sku text not null references public.saldo_central,
  qtd int not null check(qtd>0), entrada int not null default 0 check(entrada between 0 and qtd),
  inicio timestamptz not null default clock_timestamp(), prevista date not null,
  etapa text not null check(etapa in ('corte','costura','acabamento','expedicao','concluida','cancelada')),
  encerrado timestamptz
);
create table interno.venda_balcao (
  id uuid primary key, operador text not null, criado timestamptz not null default clock_timestamp(),
  itens jsonb not null, total int not null check(total>0),
  estado text not null check(estado in ('retida','vendida','cancelada','estornada')),
  comprovante text unique, confirmado timestamptz, encerrado timestamptz
);
create index vendas_do_balcao on interno.venda_balcao(criado desc,id);
create table interno.comando_estoque (
  id uuid primary key, autor text not null, acao text not null, dados jsonb not null, criado timestamptz default clock_timestamp()
);
revoke all on interno.remessa_loja,interno.producao_peca,interno.venda_balcao,interno.comando_estoque
  from public,anon,authenticated,service_role;

create function interno.iniciar_comando(p_id uuid,p_autor text,p_acao text,p_dados jsonb) returns boolean
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
  if p_id is null or nullif(trim(p_autor),'') is null or jsonb_typeof(p_dados) is distinct from 'object' then
    raise exception 'Identifique o movimento.'; end if;
  insert into interno.comando_estoque(id,autor,acao,dados) values(p_id,p_autor,p_acao,p_dados) on conflict do nothing;
  if found then return true; end if;
  if not exists(select from interno.comando_estoque where id=p_id and autor=p_autor and acao=p_acao and dados=p_dados)
    then raise exception 'Identificador de operação em uso.'; end if;
  return false;
end $$;

create function interno.conferir_remessa(p_id uuid,p_qtd int,p_devolver boolean) returns void
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare r interno.remessa_loja;
begin
  select * into r from interno.remessa_loja where id=p_id and recebida is null and devolvida is null for update;
  if not found or r.qtd is distinct from p_qtd then raise exception 'Confira as peças da remessa antes de dar entrada.'; end if;
  update public.saldo_central set saldo=saldo+r.qtd,transito=transito-r.qtd,
    loja=loja+case when p_devolver then 0 else r.qtd end where sku=r.sku and not suspenso;
  if not found then raise exception 'Contagem pendente. Procure a gestão.'; end if;
  update interno.remessa_loja set recebida=case when not p_devolver then clock_timestamp() end,
    devolvida=case when p_devolver then clock_timestamp() end where id=p_id;
end $$;

create function public.gerir_estoque(p_id uuid,p_autor uuid,p_acao text,p_dados jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
<<gerir_estoque>>
declare
  k text:=p_dados->>'sku'; qtd int:=(p_dados->>'qtd')::int; v int:=(p_dados->>'versao')::int;
  situacao public.saldo_central; fisico_loja int:=(p_dados->>'loja')::int; fisico_fora int:=(p_dados->>'fora')::int;
  motivo text:=nullif(trim(p_dados->>'motivo'),''); ref uuid:=(p_dados->>'ref')::uuid;
  previsao date:=(p_dados->>'prevista')::date; local_loja boolean:=p_dados->>'local'='loja';
  lote interno.producao_peca; destino text:=p_dados->>'novo'; venda interno.venda_balcao; i record;
begin
  if not interno.iniciar_comando(p_id,p_autor::text,p_acao,p_dados) then return; end if;
  perform from public.config_estoque for update;
  perform interno.contexto_estoque(p_acao,p_autor::text,coalesce(ref,p_id),motivo);
  if p_acao in ('contar','suspender','bloquear','desbloquear','recolher','troca','estornar_pdv','devolver_remessa','alterar_lote')
    and coalesce(length(motivo),0)<3 then raise exception 'Informe o motivo da operação.'; end if;
  if p_acao in ('enviar','receber','devolver_remessa','recolher','bloquear','desbloquear','troca','produzir','receber_lote')
    and coalesce(qtd,0) not between 1 and 1000000 then raise exception 'Quantidade inválida.'; end if;

  if p_acao='habilitar_pdv' then
    if p_dados->>'ativo'='true' and not exists(select from public.saldo_central where contado_em is not null and not suspenso)
      then raise exception 'Confira primeiro a contagem por local.'; end if;
    update public.config_estoque set pdv_ativo=(p_dados->>'ativo')::boolean;
  elsif p_acao in ('receber','devolver_remessa') then
    perform interno.conferir_remessa(ref,qtd,p_acao='devolver_remessa');
  elsif p_acao='estornar_pdv' then
    select * into venda from interno.venda_balcao where id=ref and estado='vendida' for update;
    if not found or p_dados->>'conferido' is distinct from 'sim' then raise exception 'Confira a venda e a devolução física.'; end if;
    for i in select * from jsonb_to_recordset(venda.itens) as it(sku text,qty int) order by 1 loop
      update public.saldo_central set saldo=saldo+i.qty,loja=loja+i.qty where sku=i.sku;
    end loop;
    update interno.venda_balcao set estado='estornada',encerrado=clock_timestamp() where id=ref;
  elsif p_acao in ('receber_lote','alterar_lote') then
    select * into lote from interno.producao_peca where id=ref and encerrado is null for update;
    if not found then raise exception 'Confira o lote de produção.'; end if;
    if p_acao='receber_lote' then
      if qtd>lote.qtd-lote.entrada or p_dados->>'conferido' is distinct from 'sim' then
        raise exception 'Confira a entrada física e o restante do lote.'; end if;
      update public.saldo_central set saldo=saldo+qtd where sku=lote.sku and not suspenso;
      if not found then raise exception 'Resolva a divergência antes de receber o lote.'; end if;
      update interno.producao_peca set entrada=entrada+gerir_estoque.qtd,
        etapa=case when entrada+gerir_estoque.qtd=lote.qtd then 'concluida' else etapa end,
        encerrado=case when entrada+gerir_estoque.qtd=lote.qtd then clock_timestamp() end where id=ref;
    else
      if p_dados->>'etapa'='concluida' then raise exception 'Registre o recebimento para concluir.'; end if;
      update interno.producao_peca set prevista=previsao,etapa=p_dados->>'etapa',
        encerrado=case when p_dados->>'etapa'='cancelada' then clock_timestamp() end where id=ref;
    end if;
  else
    if not interno.sku_uniforme(k) then raise exception 'Confira a peça e o tamanho.'; end if;
    if p_acao='troca' then
      if not interno.sku_uniforme(destino) or split_part(k,':',1)<>split_part(destino,':',1) or k=destino
        or p_dados->>'conferido' is distinct from 'sim' then raise exception 'Confira a peça devolvida e o novo tamanho.'; end if;
      perform from public.saldo_central where sku in (k,destino) order by sku for update;
    end if;
    select * into situacao from public.saldo_central where sku=k for update;
    if p_acao='contar' then
      if v is distinct from coalesce(situacao.versao,0) or coalesce(fisico_loja,-1) not between 0 and 1000000
        or coalesce(fisico_fora,-1) not between 0 and 1000000 then raise exception 'A contagem mudou. Confira a posição atual.'; end if;
      if situacao.sku is null then
        insert into public.saldo_central(sku,saldo,loja,contado_em) values(k,fisico_loja+fisico_fora,fisico_loja,clock_timestamp());
      elsif fisico_loja<situacao.reservado_loja+situacao.bloqueado_loja or
            fisico_fora<situacao.reservado-situacao.reservado_loja+situacao.bloqueado_fora then
        -- Não perder a marca de divergência com uma exceção que faria rollback.
        perform interno.contexto_estoque('divergencia',p_autor::text,p_id,motivo);
        update public.saldo_central set suspenso=true where sku=k;
      else
        update public.saldo_central set saldo=fisico_fora+fisico_loja-reservado-bloqueado_loja-bloqueado_fora,
          loja=fisico_loja-reservado_loja-bloqueado_loja,contado_em=clock_timestamp(),suspenso=false where sku=k;
      end if;
    elsif situacao.sku is null then raise exception 'Conte a peça antes desta operação.';
    elsif p_acao='suspender' then
      update public.saldo_central set suspenso=true where sku=k;
    elsif p_acao='politica' then
      update public.saldo_central set minimo_loja=(p_dados->>'minimo')::int,alvo_loja=(p_dados->>'alvo')::int,
        seguranca=(p_dados->>'seguranca')::int,prazo_dias=(p_dados->>'prazo')::int,ritmo=(p_dados->>'ritmo')::numeric
        where sku=k and versao=v;
      if not found then raise exception 'Atualize a posição antes de salvar os parâmetros.'; end if;
    elsif situacao.suspenso or situacao.contado_em is null then raise exception 'Confira a contagem por local.';
    elsif p_acao='enviar' then
      if situacao.saldo-situacao.loja<qtd then raise exception 'Quantidade insuficiente fora da loja.'; end if;
      insert into interno.remessa_loja(id,sku,qtd,prevista) values(p_id,k,qtd,previsao);
      update public.saldo_central set saldo=saldo-qtd,transito=transito+qtd where sku=k;
    elsif p_acao='recolher' then
      if situacao.loja<qtd or p_dados->>'conferido' is distinct from 'sim' then raise exception 'Confira o retorno físico da loja.'; end if;
      update public.saldo_central set loja=loja-qtd where sku=k;
    elsif p_acao='produzir' then
      insert into interno.producao_peca(id,sku,qtd,prevista,etapa) values(p_id,k,qtd,previsao,'corte');
    elsif p_acao in ('bloquear','desbloquear','troca') then
      if local_loja is null or p_dados->>'local' not in ('loja','fora') then raise exception 'Confira o local.'; end if;
      if p_acao='troca' then
        update public.saldo_central set saldo=saldo-qtd,loja=loja-case when local_loja then qtd else 0 end
          where sku=destino and not suspenso and contado_em is not null and
          (case when local_loja then loja else saldo-loja end)>=qtd;
        if not found then raise exception 'Novo tamanho indisponível nesse local.'; end if;
        update public.saldo_central set saldo=saldo+qtd,loja=loja+case when local_loja then qtd else 0 end where sku=k;
      else
        if p_acao='desbloquear' then qtd:=-qtd; end if;
        update public.saldo_central set saldo=saldo-qtd,loja=loja-case when local_loja then qtd else 0 end,
          bloqueado_loja=bloqueado_loja+case when local_loja then qtd else 0 end,
          bloqueado_fora=bloqueado_fora+case when local_loja then 0 else qtd end
          where sku=k and (case when local_loja then loja else saldo-loja end)>=qtd
          and (case when local_loja then bloqueado_loja else bloqueado_fora end)>=-qtd;
        if not found then raise exception 'Confira o disponível e as proteções no local.'; end if;
      end if;
    else raise exception 'Operação de estoque inválida.';
    end if;
  end if;
  perform set_config('uj.movimento','',true);
  if p_acao in ('contar','receber','devolver_remessa','receber_lote','estornar_pdv','desbloquear','troca')
    then perform interno.ofertar_pecas(); end if;
end $$;

-- Saída destinada apenas ao servidor da unidade Jundiaí. Projeção explícita:
-- não retornar saldos externos, metas gerais, remessas de terceiros ou pedidos do site.
create function public.painel_balcao(p_pagina int default 1) returns jsonb
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object(
    'ativo',(select pdv_ativo from public.config_estoque),
    'grade',coalesce((select jsonb_agg(jsonb_build_object('sku',s.sku,
      'livre',case when not s.suspenso then s.loja end,
      'baixo',not s.suspenso and (s.loja=0 or coalesce(s.loja<=s.minimo_loja,false))) order by s.sku)
        from public.saldo_central s where s.contado_em is not null and interno.sku_uniforme(s.sku)),'[]'),
    'remessas',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'sku',r.sku,'qtd',r.qtd,'prevista',r.prevista)
       order by r.enviada) from interno.remessa_loja r where recebida is null and devolvida is null),'[]'),
    'vendas',coalesce((select jsonb_agg(to_jsonb(v)) from (
      select id,criado,estado,itens,total,confirmado from interno.venda_balcao
      order by criado desc,id limit 51 offset 50*(least(10000,greatest(1,p_pagina))-1)) v),'[]')
  )
$$;

-- Retenção antes do recebimento externo. Não chama operadora e não emite documento.
-- Sem expiração automática: após interrupção do caixa, só a conciliação libera a peça.
create function public.operar_balcao(p_id uuid,p_operador text,p_acao text,p_dados jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
<<operar_balcao>>
declare
  ref uuid:=(p_dados->>'ref')::uuid; i record; v interno.venda_balcao; valor int:=0; unitario int;
  comprovante text:=upper(trim(p_dados->>'comprovante'));
begin
  if p_operador is null or p_operador !~ '^[0-9]{1,12}$' or
     p_acao not in ('receber','reter','confirmar','cancelar') then raise exception 'Identificação de caixa inválida.'; end if;
  if not interno.iniciar_comando(p_id,'pdv/'||p_operador,'pdv_'||p_acao,p_dados) then return; end if;
  perform from public.config_estoque where pdv_ativo for update;
  if not found then raise exception 'Operação física desativada.'; end if;
  perform interno.contexto_estoque('pdv_'||p_acao,'pdv/'||p_operador,coalesce(ref,p_id));
  if p_acao='receber' then
    perform interno.conferir_remessa(ref,(p_dados->>'qtd')::int,false);
  elsif p_acao='reter' then
    if ref is not null or jsonb_typeof(p_dados->'itens') is distinct from 'array'
       or jsonb_array_length(p_dados->'itens') not between 1 and 60
       or jsonb_array_length(p_dados->'itens')<>(select count(distinct item->>'sku') from jsonb_array_elements(p_dados->'itens') item)
      then raise exception 'Confira a lista do balcão.'; end if;
    for i in select * from jsonb_to_recordset(p_dados->'itens') as it(sku text,qty int,preco int) order by sku loop
      unitario:=case split_part(i.sku,':',1) when 'camiseta-manga-curta' then 4083 when 'camiseta-manga-longa' then 4518
        when 'blusa' then 9715 when 'calca' then 7180 when 'bermuda' then 5240 when 'short-saia' then 6190 end;
      if not interno.sku_uniforme(i.sku) or coalesce(i.qty,0) not between 1 and 20 or i.preco is distinct from unitario
        then raise exception 'Confira a grade e o preço unitário.'; end if;
      valor:=valor+i.qty*unitario;
      update public.saldo_central set saldo=saldo-i.qty,loja=loja-i.qty,
        reservado=reservado+i.qty,reservado_loja=reservado_loja+i.qty
        where sku=i.sku and not suspenso and contado_em is not null and loja>=i.qty;
      if not found then raise exception 'Quantidade indisponível no balcão. Atualize as peças.'; end if;
    end loop;
    insert into interno.venda_balcao(id,operador,itens,total,estado) values(p_id,p_operador,
      (select jsonb_agg(to_jsonb(it)) from jsonb_to_recordset(p_dados->'itens') it(sku text,qty int,preco int)),valor,'retida');
  else
    select * into v from interno.venda_balcao where id=ref and estado='retida' for update;
    if not found or v.operador<>p_operador then raise exception 'Atendimento indisponível para este operador.'; end if;
    if p_acao='confirmar' and (comprovante is null or comprovante !~ '^[A-Z0-9_-]{6,50}$'
      or p_dados->>'conferido' is distinct from 'sim') then raise exception 'Confira o comprovante da venda física.'; end if;
    if p_acao='cancelar' and p_dados->>'semDebito' is distinct from 'sim' then raise exception 'Confirme a ausência de débito e a devolução.'; end if;
    for i in select * from jsonb_to_recordset(v.itens) it(sku text,qty int) order by sku loop
      update public.saldo_central set reservado=reservado-i.qty,reservado_loja=reservado_loja-i.qty,
        saldo=saldo+case when p_acao='cancelar' then i.qty else 0 end,
        loja=loja+case when p_acao='cancelar' then i.qty else 0 end where sku=i.sku;
      if not found then raise exception 'Solicite a conferência física.'; end if;
    end loop;
    if p_acao='confirmar' then
      update interno.venda_balcao set estado='vendida',confirmado=clock_timestamp(),comprovante=operar_balcao.comprovante where id=ref;
    else
      update interno.venda_balcao set estado='cancelada',encerrado=clock_timestamp() where id=ref;
    end if;
  end if;
  perform set_config('uj.movimento','',true);
  if p_acao in ('receber','cancelar') then perform interno.ofertar_pecas(); end if;
end $$;
revoke all on function interno.iniciar_comando(uuid,text,text,jsonb),interno.ofertar_pecas(),
  interno.conferir_remessa(uuid,int,boolean) from public,anon,authenticated,service_role;
revoke all on function public.gerir_estoque(uuid,uuid,text,jsonb),public.painel_balcao(int),
  public.operar_balcao(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.gerir_estoque(uuid,uuid,text,jsonb),public.painel_balcao(int),
  public.operar_balcao(uuid,text,text,jsonb) to service_role;
