-- Loja com pagamento presencial. A reserva inicial de campanha continua sem
-- movimentar estoque. Só o pedido confirmado entra na bancada.
alter table public.config_estoque add column limite_loja int not null default 0
  check (limite_loja between 0 and 100000);
alter table public.venda_ponto
  add column pagar_na_retirada boolean not null default false,
  add column conferencia_por uuid,
  add column cancelamento_em timestamptz,
  drop constraint etapa_compativel,
  add constraint etapa_compativel check (
    (not pagar_na_retirada and (etapa is null or
      (etapa='aguarda' and estado in ('pagamento','cancelado')) or
      (etapa in ('fila','separacao','expedicao','transito','ocorrencia') and estado='rota' and pago is not null) or
      (etapa='pronto' and estado='disponivel' and pago is not null) or
      (etapa='entregue' and estado='entregue' and pago is not null)))
    or (pagar_na_retirada and canal='loja' and expira_em is null and janela is null and frete=0
      and etapa is not null and cardinality(etiquetas)=1 and
      ((estado='pagamento' and pago is null and etapa in ('fila','separacao','ocorrencia','pronto')) or
       (estado='disponivel' and pago is not null and etapa='pronto') or
       (estado='entregue' and pago is not null and etapa='entregue') or
       (estado='cancelado' and pago is null and etapa='aguarda'))
      and (etapa<>'pronto' or (posicao is not null and separado_em is not null))
      and (conferencia_em is null or conferencia_por is not null))),
  add constraint cancelamento_loja check (cancelamento_em is null or
    (pagar_na_retirada and estado='pagamento' and conferencia_em is null));
create index guarda_loja on public.venda_ponto(criado,id)
  where canal='loja' and estado in ('pagamento','rota','disponivel');
alter table public.aviso_ponto add column sacola boolean not null default false;

-- O limite inclui pacotes antigos e os que aguardam devolução. A leitura
-- pública é indicativa. A confirmação repete a consulta sob trava da central.
create function public.separacao_loja_disponivel()
returns boolean language sql security definer stable set search_path=pg_catalog,public,pg_temp as $$
  select ativo and limite_loja > (select count(*) from public.venda_ponto
    where canal='loja' and estado in ('pagamento','rota','disponivel')) from public.config_estoque
$$;

create function public.solicitar_separacao_loja(uid_atual uuid,fone text,dados jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  vid uuid:=(dados->>'venda')::uuid;
  rid uuid:=(dados->>'reservaId')::uuid;
  r public.reserva;
begin
  if uid_atual is null or vid is null or nullif(fone,'') is null or dados->>'canal' is distinct from 'loja'
     or dados->>'janela' is not null or dados->>'ponto' is not null then
    raise exception 'Confira a conta e a retirada na loja.';
  end if;
  if rid is not null then
    r:=interno.reserva_da_familia(rid,fone);
    dados:=dados||jsonb_build_object('aluno',r.aluno_nome,'escola',r.escola);
    if coalesce((dados->>'versao')::int,0)<>coalesce(
        (select versao from public.revisao_kit where reserva=rid and familia=uid_atual),0) then
      raise exception 'O rascunho mudou. Volte à sua conta e confira as peças.';
    end if;
  end if;

  perform from public.config_estoque for update;
  if exists(select from public.venda_ponto where id=vid or
       (rid is not null and reserva_id=rid and estado<>'cancelado')) then
    raise unique_violation using message='Este pedido já foi registrado.';
  end if;
  if public.separacao_loja_disponivel() is not true then
    raise exception 'A separação antecipada está pausada. Venha à loja ou tente de novo mais tarde.';
  end if;
  if exists(select from public.venda_ponto where familia=uid_atual and pagar_na_retirada
       and estado='pagamento' and lower(trim(aluno))=lower(trim(dados->>'aluno'))
       and itens @> (dados->'itens') and itens <@ (dados->'itens')) then
    raise exception 'Já recebemos esse pedido. Acompanhe em Meus pedidos.';
  end if;
  -- Reutiliza a transação de retenção por SKU, inclusive a ordem de travas.
  -- Antes do commit, substitui os 30 minutos pela guarda até a baixa física.
  perform public.operar_ponto_0024('pedido',uid_atual,fone,false,dados,null);
  update public.venda_ponto set pagar_na_retirada=true,expira_em=null,etapa='fila',
    etiquetas=array[gen_random_uuid()] where id=vid;
  insert into public.evento_operacao(venda,autor,acao) values(vid,uid_atual,'pedido');
end $$;
revoke all on function public.separacao_loja_disponivel(),public.solicitar_separacao_loja(uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.separacao_loja_disponivel(),public.solicitar_separacao_loja(uuid,text,jsonb)
  to service_role;

-- Pagamento presencial e desistência disputam a mesma trava. Nunca encaminhar
-- estes pedidos à baixa legada de pedidos sem prazo (que subtrai saldo livre).
create or replace function public.operar_ponto(acao text,uid_atual uuid,fone text,gestor boolean,
  dados jsonb,p_endereco jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  v public.venda_ponto;
  r record;
  evento text:=acao;
  n int:=(dados->>'quantidade')::int;
begin
  if uid_atual is null or gestor is null then raise exception 'Sessão inválida.'; end if;
  if acao='limite_loja' then
    if not gestor or n is null or n not between 0 and 100000 then raise exception 'Confira o limite da loja.'; end if;
    update public.config_estoque set limite_loja=n;
    return;
  end if;
  if acao in ('cancelar','conferir','pagar') then
    select * into v from public.venda_ponto where id=(dados->>'venda')::uuid for update;
    if not found then raise exception 'Pedido indisponível. Confira a situação atual.'; end if;
  end if;
  if v.pagar_na_retirada is not true then
    perform interno.operar_ponto_v2(acao,uid_atual,fone,gestor,dados,p_endereco,false);
    return;
  end if;
  if v.estado<>'pagamento' or dados->>'ponto' is not null or p_endereco is not null or
    (not gestor and (acao<>'cancelar' or v.familia<>uid_atual or v.conferencia_em is not null)) then
    raise exception 'Pedido indisponível. Confira a situação atual.';
  end if;
  if acao='cancelar' then
    if gestor then
      if dados->>'etapa' is distinct from v.etapa or dados->>'devolvido' is distinct from 'sim' or
         (v.conferencia_em is not null and dados->>'semDebito' is distinct from 'sim') then
        raise exception 'Confira a etapa, a devolução física e a ausência de débito antes de cancelar.';
      end if;
    elsif v.etapa<>'fila' or exists(select from public.evento_operacao e where e.venda=v.id and e.acao='assumir') then
      -- Mesmo uma bancada que devolveu o lote pode já ter tirado peças da grade.
      if v.cancelamento_em is not null then return; end if;
      update public.venda_ponto set cancelamento_em=clock_timestamp() where id=v.id;
      evento:='solicitar_cancelamento';
    end if;
  else
    if v.etapa<>'pronto' or v.cancelamento_em is not null then
      raise exception 'Confira a situação da sacola antes de iniciar o pagamento.';
    end if;
    if acao='conferir' then
      if v.conferencia_por is not null and v.conferencia_por<>uid_atual then
        raise exception 'Outro caixa já iniciou a conferência. Não cobre novamente.';
      end if;
      update public.venda_ponto set conferencia_em=coalesce(conferencia_em,clock_timestamp()),
        conferencia_por=uid_atual where id=v.id;
    elsif v.conferencia_por is distinct from uid_atual or v.conferencia_em is null or n is distinct from 1 then
      raise exception 'O caixa que iniciou a conferência deve confirmar o pagamento de uma sacola.';
    end if;
  end if;

  if evento in ('cancelar','pagar') then
    for r in select i->>'sku' codigo,(i->>'qty')::int qtd from jsonb_array_elements(v.itens) i order by 1
    loop
      update public.saldo_central set reservado=reservado-r.qtd,
        saldo=saldo+case when evento='cancelar' then r.qtd else 0 end
        where sku=r.codigo and reservado>=r.qtd;
      if not found then raise exception 'Confira a quantidade reservada no estoque.'; end if;
    end loop;
    if evento='cancelar' then
      update public.venda_ponto set estado='cancelado',etapa='aguarda',posicao=null,
        cancelamento_em=null,lote=null,separador=null where id=v.id;
    else
      update public.venda_ponto set estado='disponivel',pago=clock_timestamp() where id=v.id;
    end if;
  end if;
  insert into public.evento_operacao(venda,autor,acao) values(v.id,uid_atual,evento);
end $$;

-- Bancada e retirada. As mesmas verificações de volume e peça atendem às duas modalidades.
create or replace function interno.assumir_lote(p_autor uuid,p_dados jsonb)
returns int language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare
  n int; escolhido uuid:=gen_random_uuid(); quantidade int:=(p_dados->>'quantidade')::int;
  local_id uuid:=(p_dados->>'ponto')::uuid; filtro text:=p_dados->>'canal';
  unidade uuid:=(p_dados->>'venda')::uuid;
begin
  if coalesce(quantidade,0) not between 1 and 25 then raise exception 'Escolha de 1 a 25 pedidos.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('separacao:'||p_autor::text,0));
  select count(*) into n from public.venda_ponto where etapa='separacao' and cancelamento_em is null and separador=p_autor;
  if n>0 and unidade is not null and not exists(
    select from public.venda_ponto where id=unidade and etapa='separacao' and cancelamento_em is null and separador=p_autor
  ) then raise exception 'Conclua ou devolva seu lote antes de atender outro pedido.'; end if;
  if n>0 then return n; end if;
  with candidatos as (
    select v.id from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
      where v.etapa='fila' and v.cancelamento_em is null
        and (filtro is null or v.canal=filtro) and (local_id is null or v.ponto=local_id)
        and (unidade is null or v.id=unidade)
      order by coalesce(j.inicio,coalesce(v.pago,v.criado)+interval '2 days'),coalesce(v.pago,v.criado),v.id
      limit quantidade for update of v skip locked
  ), assumidos as (
    update public.venda_ponto v set lote=escolhido,separador=p_autor,iniciado_em=clock_timestamp(),etapa='separacao'
      from candidatos c where v.id=c.id returning v.id
  )
  insert into public.evento_operacao(venda,autor,acao,detalhe)
    select id,p_autor,'assumir',jsonb_build_object('lote',escolhido) from assumidos;
  get diagnostics n=row_count;
  return n;
end $$;

create or replace function public.operar_expedicao(p_autor uuid,p_perfil text,p_dados jsonb,
  p_loja jsonb default null)
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  modo text:=p_dados->>'acao'; vid uuid:=(p_dados->>'venda')::uuid;
  grupo uuid:=(p_dados->>'lote')::uuid; v public.venda_ponto;
  lugar text:=upper(trim(p_dados->>'posicao')); motivo text:=trim(p_dados->>'motivo');
  dados_evento jsonb:='{}'; esperado jsonb; n int;
begin
  if p_autor is null or not coalesce(p_perfil='admin' or
      (p_perfil='balcao' and modo='retirar') or
      (p_perfil='producao' and modo in ('assumir','devolver','separar','impedimento','despachar','falhou','entregar_casa')),false)
  then raise exception 'Acesso restrito.'; end if;
  if modo='assumir' then return interno.assumir_lote(p_autor,p_dados); end if;
  if modo='devolver' then
    with liberados as (
      update public.venda_ponto set etapa='fila',lote=null,separador=null,iniciado_em=null
        where etapa='separacao' and cancelamento_em is null and lote=grupo and (separador=p_autor or p_perfil='admin') returning id
    ) insert into public.evento_operacao(venda,autor,acao,detalhe)
        select id,p_autor,modo,jsonb_build_object('lote',grupo) from liberados;
    get diagnostics n=row_count;
    if n=0 then raise exception 'Lote indisponível ou já concluído.'; end if;
    return n;
  end if;
  select * into v from public.venda_ponto where id=vid and etapa is not null and cancelamento_em is null
    and ((pago is not null and estado in ('rota','disponivel')) or
         (pagar_na_retirada and estado='pagamento' and modo in ('separar','impedimento','reabrir'))) for update;
  if not found then raise exception 'Pedido indisponível ou já finalizado.'; end if;
  if modo in ('separar','impedimento') then
    if v.etapa<>'separacao' or v.lote is distinct from grupo or v.separador is distinct from p_autor then
      raise exception 'Este pedido não faz mais parte do seu lote.';
    end if;
    if modo='impedimento' then
      if coalesce(motivo,'') not in ('falta','avaria','divergencia','etiqueta') then raise exception 'Indique o problema.'; end if;
      update public.venda_ponto set etapa='ocorrencia',ocorrencia=motivo where id=v.id;
      dados_evento:=jsonb_build_object('motivo',motivo);
    else
      select jsonb_object_agg(x->>'sku',(x->>'qty')::int) into esperado from jsonb_array_elements(v.itens) x;
      if esperado is null or esperado is distinct from p_dados->'contagem' then
        raise exception 'As peças e quantidades conferidas não correspondem ao pedido.';
      end if;
      perform interno.conferir_volumes(v.etiquetas,p_dados->'etiquetas');
      if v.canal='loja' then
        if coalesce(lugar,'') !~ '^[A-Z0-9][A-Z0-9.-]{0,19}$' or coalesce(p_loja->>'endereco','')='' then
          raise exception 'Informe a posição do pacote e confira a loja.';
        end if;
        update public.venda_ponto set etapa='pronto',separado_em=clock_timestamp(),posicao=lugar,
          estado=case when v.pagar_na_retirada then 'pagamento' else 'disponivel' end
          where id=v.id;
        if v.pagar_na_retirada then
          insert into public.aviso_ponto(telefone,venda,parametros,sacola)
            values(v.telefone,v.id,array[left(v.id::text,8),p_loja->>'endereco'],true);
        else
          insert into public.aviso_ponto(telefone,venda,parametros) values(v.telefone,v.id,array[
            left(v.id::text,8),p_loja->>'nome',p_loja->>'endereco',
            case when v.janela is not null then 'Consulte o horário em Meus pedidos' else p_loja->>'horario' end,
            v.retirada]);
        end if;
        dados_evento:=jsonb_build_object('posicao',lugar);
      else
        update public.venda_ponto set etapa='expedicao',separado_em=clock_timestamp() where id=v.id;
      end if;
    end if;
  elsif modo='retirar' and v.canal='loja' and v.etapa='pronto' then
    if v.retirada is distinct from p_dados->>'codigo' then raise exception 'Código de retirada inválido.'; end if;
    perform interno.conferir_volumes(v.etiquetas,p_dados->'etiquetas');
    update public.venda_ponto set estado='entregue',etapa='entregue',entregue=clock_timestamp() where id=v.id;
  elsif modo='despachar' and v.canal in ('casa','ponto') and v.etapa='expedicao' then
    perform interno.conferir_volumes(v.etiquetas,p_dados->'etiquetas');
    if v.canal='casa' and (v.endereco_entrega is null or
      coalesce(length(trim(p_dados->>'transporte')),0) not between 2 and 80 or
      coalesce(length(trim(p_dados->>'rastreio')),0) not between 3 and 80) then
      raise exception 'Confira endereço, transportador e referência do envio.';
    end if;
    update public.venda_ponto set etapa='transito',enviado_em=clock_timestamp(),ocorrencia=null,
      transporte=case when canal='casa' then trim(p_dados->>'transporte') end,
      rastreio=case when canal='casa' then trim(p_dados->>'rastreio') end where id=v.id;
  elsif modo='entregar_casa' and v.canal='casa' and v.etapa='transito' then
    if p_dados->>'rastreio' is distinct from v.rastreio or p_dados->>'comprovado' is distinct from 'sim'
      then raise exception 'Confirme a entrega com a referência do envio atual.'; end if;
    update public.venda_ponto set etapa='entregue',estado='entregue',entregue=clock_timestamp() where id=v.id;
  elsif modo='falhou' and v.canal='casa' and v.etapa='transito' then
    if coalesce(motivo,'') not in ('ausente','endereco','devolucao','outra')
      or p_dados->>'rastreio' is distinct from v.rastreio then raise exception 'Confira o envio e o motivo.'; end if;
    update public.venda_ponto set etapa='ocorrencia',ocorrencia=motivo where id=v.id;
    dados_evento:=jsonb_build_object('motivo',motivo);
  elsif modo='reabrir' and p_perfil='admin' and v.etapa='ocorrencia' then
    update public.venda_ponto set etapa=case when separado_em is null then 'fila' else 'expedicao' end,
      lote=null,separador=null,iniciado_em=null,ocorrencia=null,enviado_em=null,transporte=null,rastreio=null where id=v.id;
  else raise exception 'Confira o canal e a situação atual do pedido.'; end if;
  insert into public.evento_operacao(venda,autor,acao,detalhe) values(v.id,p_autor,modo,dados_evento);
  return 1;
end $$;

create or replace function public.painel_operacao(p_autor uuid,p_perfil text,p_fila text,p_pagina int,
  p_canal text default null,p_ponto uuid default null,p_busca text default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  hoje timestamptz:=date_trunc('day',now(),'America/Sao_Paulo');
  resumo jsonb; lista jsonb; filas text[]; totais jsonb;
begin
  if p_autor is null or coalesce(p_perfil,'') not in ('admin','producao','balcao')
    or coalesce(p_pagina,0) not between 1 and 10000 then raise exception 'Acesso restrito.'; end if;
  if p_fila='retirar' then
    return jsonb_build_object('prontos',(select count(*) from public.venda_ponto where etapa='pronto' and canal='loja' and estado='disponivel'),
      'entregues',(select count(*) from public.venda_ponto where etapa='entregue' and canal='loja' and entregue>=hoje));
  end if;
  if p_perfil='balcao' or coalesce(p_fila,'') not in ('meu','fila','expedicao','transito','ocorrencia','equipe','pronto')
    or (p_fila='equipe' and p_perfil<>'admin') then raise exception 'Acesso restrito.'; end if;
  select jsonb_build_object(
    'fila',count(*) filter(where etapa='fila'),
    'meu',count(*) filter(where etapa='separacao' and separador=p_autor),
    'equipe',count(*) filter(where etapa='separacao'),
    'expedicao',count(*) filter(where etapa='expedicao'),
    'transito',count(*) filter(where etapa='transito'),
    'ocorrencia',count(*) filter(where etapa='ocorrencia'),
    'pronto',count(*) filter(where etapa='pronto'),
    'atrasados',count(*) filter(where (j.inicio<now() and etapa in ('fila','separacao','expedicao','ocorrencia'))
      or (j.fim<now() and etapa='pronto' and v.canal='loja')),
    'antigo',min(coalesce(pago,criado)) filter(where etapa='fila'),
    'separados',(select count(*) from public.venda_ponto where separado_em>=hoje),
    'pagos',(select count(*) from public.venda_ponto where pago>=hoje and etapa is not null),
    'entregues',(select count(*) from public.venda_ponto where etapa='entregue' and entregue>=hoje),
    'aguardam',(select count(*) from public.venda_ponto where estado='pagamento' and (etapa='aguarda' or (pagar_na_retirada and etapa='pronto' and cancelamento_em is null)))
  ) into resumo from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
    where (v.estado in ('rota','disponivel') or (v.pagar_na_retirada and v.estado='pagamento')) and v.cancelamento_em is null and etapa is not null;

  filas:=array[case when p_fila in ('meu','equipe') then 'separacao' else p_fila end];
  with filtrados as materialized (
    select v.id,coalesce(v.pago,v.criado) as entrada,v.canal,v.ponto,j.inicio,j.fim,
      case when v.canal='ponto' then p.nome when v.canal='casa' then
        concat_ws(' · ',v.endereco_entrega->>'cidade',v.endereco_entrega->>'bairro',left(v.endereco_entrega->>'cep',5))
      else 'Loja' end as destino
    from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
      left join public.ponto p on p.id=v.ponto
    where v.etapa=any(filas) and (v.estado in ('rota','disponivel') or (v.pagar_na_retirada and v.estado='pagamento')) and v.cancelamento_em is null
      and ((p_fila='meu' and v.separador=p_autor) or (p_fila<>'meu'
        and (p_canal is null or p_canal=v.canal) and (p_ponto is null or v.ponto=p_ponto)
        and (p_busca is null or left(v.id::text,length(p_busca))=lower(p_busca))))
  ), pagina as (
    select * from filtrados f
    order by case when p_fila='expedicao' then date_trunc('day',f.inicio,'America/Sao_Paulo') end,
      case when p_fila='expedicao' then f.destino end,coalesce(f.inicio,f.entrada+interval '2 days'),f.entrada,f.id
    limit 25 offset (p_pagina-1)*25
  )
  select jsonb_build_object('total',(select count(*) from filtrados),'pedidos',coalesce(jsonb_agg(
    jsonb_build_object('id',v.id,'canal',v.canal,'ponto',v.ponto,'destino',a.destino,'inicio',a.inicio,'fim',a.fim,
      'criado',v.criado,'pagar_na_retirada',v.pagar_na_retirada,'cancelamento_em',v.cancelamento_em,
      'pago',v.pago,'etapa',v.etapa,'lote',v.lote,'iniciado',v.iniciado_em,'separado',v.separado_em,
      'posicao',v.posicao,'volumes',cardinality(v.etiquetas),'recebidos',cardinality(v.recebidos),
      'itens',case when p_fila='meu' then v.itens end,
      'etiquetas',case when p_fila in ('meu','expedicao') then v.etiquetas end,
      'endereco',case when p_fila in ('expedicao','ocorrencia') and v.canal='casa' then v.endereco_entrega end,
      'transporte',v.transporte,'rastreio',v.rastreio,'enviado',v.enviado_em,'ocorrencia',v.ocorrencia)
      order by case when p_fila='expedicao' then date_trunc('day',a.inicio,'America/Sao_Paulo') end,
        case when p_fila='expedicao' then a.destino end,coalesce(a.inicio,a.entrada+interval '2 days'),a.entrada,a.id
    ),'[]'::jsonb)) into lista from pagina a join public.venda_ponto v on v.id=a.id;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.canal,t.nome),'[]'::jsonb) into totais from (
    select v.canal,v.ponto,p.nome,count(*) filter(where v.etapa='fila') fila,
      count(*) filter(where v.etapa='expedicao') expedicao
    from public.venda_ponto v left join public.ponto p on p.id=v.ponto
    where v.etapa in ('fila','expedicao','separacao','transito','pronto','ocorrencia') and (v.estado in ('rota','disponivel') or (v.pagar_na_retirada and v.estado='pagamento')) and v.cancelamento_em is null
    group by v.canal,v.ponto,p.nome
  ) t;
  return lista || jsonb_build_object('resumo',resumo,'destinos',totais);
end $$;

create or replace function public.pedidos_gestao(p_filtro text,p_busca text,p_pagina int)
returns jsonb language plpgsql security definer stable set search_path=pg_catalog,public,pg_temp as $$
declare pedidos jsonb; total int; resumo jsonb;
begin
  if p_filtro not in ('pagamento','abertos','todos','cancelado','entregue','retirada','devolucoes') or
     (p_busca is not null and p_busca !~ '^[0-9a-f-]{1,36}$') or coalesce(p_pagina,0) not between 1 and 10000
  then raise exception 'Confira os filtros dos pedidos.'; end if;
  with selecao as materialized (
    select id,criado from public.venda_ponto v
    where (p_filtro='todos' or v.estado=p_filtro or
      (p_filtro='retirada' and v.pagar_na_retirada and v.estado='pagamento' and v.etapa='pronto' and v.cancelamento_em is null)
      or (p_filtro='devolucoes' and v.cancelamento_em is not null)
      or (p_filtro='abertos' and v.estado in ('rota','disponivel','pagamento')))
      and (p_busca is null or (length(p_busca)<=8 and left(v.id::text,8) like p_busca||'%')
        or (length(p_busca)>8 and v.id::text=p_busca))
  ), pagina as (
    select id from selecao order by case when p_filtro='pagamento' then criado end,criado desc,id
      limit 25 offset (p_pagina-1)*25
  )
  select (select count(*) from selecao),coalesce(jsonb_agg(to_jsonb(v)
    order by case when p_filtro='pagamento' then v.criado end,v.criado desc,v.id),'[]'::jsonb)
  into total,pedidos from (
    select a.id,a.ponto,a.criado,a.estado,a.etapa,a.total,a.aluno,a.escola,a.telefone,a.itens,
      a.pagar_na_retirada,a.lote,a.posicao,a.cancelamento_em,a.conferencia_por,
      a.indicada,a.comissao,a.pacotes,a.recebidos,a.canal,a.frete,a.expira_em,a.conferencia_em,a.expirou_em
    from pagina g join public.venda_ponto a on a.id=g.id
  ) v;
  select jsonb_build_object(
    'limite_loja',(select limite_loja from public.config_estoque),
    'ocupadas_loja',(select count(*) from public.venda_ponto where canal='loja' and estado in ('pagamento','rota','disponivel')),
    'devolucoes_loja',(select count(*) from public.venda_ponto where cancelamento_em is not null),
    'aguardando',(select count(*) from public.venda_ponto where estado='pagamento'),
    'conferencia',(select count(*) from public.venda_ponto where estado='pagamento' and conferencia_em is not null),
    'avisos',(select count(*) from public.aviso_ponto a join public.venda_ponto v on a.venda=v.id
        where a.enviado is null and ((not a.sacola and v.estado='disponivel') or
           (a.sacola and v.estado='pagamento' and v.etapa='pronto' and v.cancelamento_em is null and v.conferencia_em is null))),
    'espera',(select count(*) from public.aviso_ponto where enviado is null and sku is not null),
    'pontos',coalesce((select jsonb_object_agg(t.ponto,t) from (
      select ponto,count(*) filter(where estado in ('pagamento','rota','disponivel')) ativos,sum(comissao) comissao
      from public.venda_ponto where ponto is not null group by ponto
    ) t),'{}'::jsonb),
    'escolas',coalesce((select jsonb_object_agg(x.escola,x.total) from (
      select escola,count(*) total from public.reserva where status<>'cancelada' group by escola
    ) x),'{}'::jsonb),
    'trocas',coalesce((select jsonb_object_agg(t.venda,v.telefone) from public.troca_ponto t
       join public.venda_ponto v on t.venda=v.id where t.estado in ('solicitada','recebida')),'{}'::jsonb)
  ) into resumo;
  return resumo || jsonb_build_object('vendas',pedidos,'total',total);
end $$;

create or replace function public.obter_avisos_ponto() returns setof public.aviso_ponto
language sql set search_path=pg_catalog,public,pg_temp as $$
 update aviso_ponto set tentativa=now() where id in (
  select a.id from aviso_ponto a where a.enviado is null
  and (a.tentativa is null or a.tentativa < now()-interval '5 minutes')
  and (a.venda is not null and exists(select from venda_ponto v where v.id=a.venda and ((not a.sacola and v.estado='disponivel') or
           (a.sacola and v.estado='pagamento' and v.etapa='pronto' and v.cancelamento_em is null and v.conferencia_em is null)))
   or exists(select from saldo_central s where s.sku=a.sku and s.saldo>0))
  order by a.tentativa nulls first,(a.venda is null),a.criado limit 15 for update skip locked
 ) returning *;
$$;
