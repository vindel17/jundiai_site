-- Só pedidos da nova versão entram na fila. Não converte reservas nem dá baixa
-- retroativa em pedidos pagos que já possam estar fisicamente com um parceiro.
alter table public.venda_ponto
  add column lote uuid, add column separador uuid, add column iniciado_em timestamptz,
  add column separado_em timestamptz, add column posicao text,
  add column etiquetas uuid[] not null default '{}',
  add column enviado_em timestamptz, add column transporte text,
  add column rastreio text, add column ocorrencia text,
  add constraint etapa_compativel check (etapa is null or
    (etapa='aguarda' and estado in ('pagamento','cancelado')) or
    (etapa in ('fila','separacao','expedicao','transito','ocorrencia') and estado='rota' and pago is not null) or
    (etapa='pronto' and estado='disponivel' and pago is not null) or
    (etapa='entregue' and estado='entregue' and pago is not null));
create unique index posicao_livre on public.venda_ponto(posicao) where etapa='pronto' and canal='loja';
create index fila_operacao on public.venda_ponto(etapa,canal,pago,id) where etapa is not null and estado='rota';
create index lote_separador on public.venda_ponto(separador,lote) where etapa='separacao';
create index pacote_parceiro on public.venda_ponto using gin (pacotes) where ponto is not null;
create index entregas_do_turno on public.venda_ponto(entregue) where etapa='entregue';
create index separacoes_do_turno on public.venda_ponto(separado_em) where separado_em is not null;

create table public.evento_operacao (
  id bigint generated always as identity primary key,
  venda uuid not null references public.venda_ponto, autor uuid not null,
  acao text not null, instante timestamptz not null default clock_timestamp(),
  detalhe jsonb not null default '{}'
);
create index historico_operacao on public.evento_operacao(venda,instante desc);
alter table public.evento_operacao enable row level security;
revoke all on public.evento_operacao from public,anon,authenticated,service_role;
grant select on public.evento_operacao to service_role;

-- A versão 0021 recebe e entrega no parceiro em um único UPDATE. Sincronize
-- a etapa na mesma linha, inclusive na entrada parcial de um lote.
create function interno.sincronizar_etapa() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
  if old.etapa is null then return new; end if;
  if old.estado='pagamento' and new.estado='rota' then
    new.etapa:='fila';
    -- Os volumes diretos não integram pacotes, base da comissão do parceiro.
    new.etiquetas:=case when new.ponto is not null then new.pacotes else array[gen_random_uuid()] end;
  elsif new.ponto is not null and new.recebidos<>old.recebidos then
    if old.etapa<>'transito' then raise exception 'A central ainda não registrou a saída deste pacote.'; end if;
    if new.estado='disponivel' then new.etapa:='pronto'; end if;
  elsif new.estado='entregue' and old.estado<>'entregue' then
    if old.etapa<>'pronto' and not (old.canal='casa' and old.etapa='transito' and new.etapa='entregue') then
      raise exception 'Use o painel de separação e retirada para concluir.';
    end if;
    new.etapa:='entregue';
  end if;
  return new;
end $$;
create trigger sincronizar_etapa before update on public.venda_ponto for each row execute function interno.sincronizar_etapa();
revoke all on function interno.sincronizar_etapa() from public,anon,authenticated,service_role;

alter function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb) rename to operar_ponto_0024;
revoke all on function public.operar_ponto_0024(text,uuid,text,boolean,jsonb,jsonb) from service_role;

create function interno.operar_ponto_v2(acao text, uid_atual uuid, fone text, gestor boolean,
  dados jsonb, p_endereco jsonb default null, p_operacao boolean default false)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  vid uuid:=(dados->>'venda')::uuid;
  local_id uuid:=(dados->>'ponto')::uuid;
  jid uuid:=(dados->>'janela')::uuid;
  rid uuid:=(dados->>'reservaId')::uuid;
  origem text:=coalesce(dados->>'canal','ponto');
  n int:=(dados->>'quantidade')::int;
  v public.venda_ponto; r public.reserva;
begin
  if acao='pedido' then
    if p_operacao then
      if rid is not null then
        r:=interno.reserva_da_familia(rid,fone);
        dados:=dados||jsonb_build_object('aluno',r.aluno_nome,'escola',r.escola);
        if coalesce((dados->>'versao')::int,0)<>coalesce(
           (select versao from public.revisao_kit where reserva=rid and familia=uid_atual),0) then
          raise exception 'O rascunho mudou. Volte à sua conta e confira as peças.';
        end if;
      end if;
      perform interno.exigir_vaga(origem,local_id,jid,1,true,clock_timestamp());
    elsif jid is not null or (select agenda_ativa from public.config_estoque) then
      raise exception 'Reabra o pedido para escolher o recebimento.';
    end if;
  elsif acao='entregar' then
    select * into v from public.venda_ponto where id=vid and ponto=local_id and estado='disponivel';
    if found and (v.etapa is not null or dados ? 'etiquetas') then
      perform interno.conferir_volumes(v.pacotes,dados->'etiquetas');
    end if;
  elsif acao='finalizar_direto' and exists(
    select from public.venda_ponto where id=vid and etapa is not null
  ) then raise exception 'Conclua pelo painel de separação e retirada.';
  elsif acao='pagar' then
    select * into v from public.venda_ponto where id=vid and estado='pagamento' for update;
    if found and v.etapa='aguarda' and gestor then
      if v.canal='ponto' and n>1 then
        perform interno.exigir_vaga('ponto',v.ponto,v.janela,n-1,false,v.criado);
      elsif v.canal<>'ponto' and n<>1 then
        raise exception 'Confira a quantidade de volumes deste pedido direto.';
      end if;
    end if;
  end if;
  perform public.operar_ponto_0024(acao,uid_atual,fone,gestor,dados,p_endereco);
  if acao='pedido' and p_operacao then
    update public.venda_ponto set janela=jid,etapa='aguarda' where id=vid;
  elsif acao='entrada' then
    select id into vid from public.venda_ponto where ponto=local_id
      and pacotes @> array[(dados->>'etiqueta')::uuid];
  end if;
  if acao in ('pedido','conferir','pagar','cancelar','entrada','entregar') and exists(
    select from public.venda_ponto where id=vid and etapa is not null
  ) then
    insert into public.evento_operacao(venda,autor,acao) values(vid,uid_atual,acao);
  end if;
end $$;

-- A assinatura antiga permanece para os fluxos anteriores e demais ações.
-- O fechamento novo usa um nome próprio para falhar sem gravar em bancos desatualizados.
create function public.operar_ponto(acao text,uid_atual uuid,fone text,gestor boolean,
  dados jsonb,p_endereco jsonb default null)
returns void language sql security definer set search_path=pg_catalog,public,pg_temp as $$
  select interno.operar_ponto_v2(acao,uid_atual,fone,gestor,dados,p_endereco,false)
$$;
create function public.criar_pedido_operacao(uid_atual uuid,fone text,dados jsonb,p_endereco jsonb default null)
returns void language sql security definer set search_path=pg_catalog,public,pg_temp as $$
  select interno.operar_ponto_v2('pedido',uid_atual,fone,false,dados,p_endereco,true)
$$;
revoke all on function interno.operar_ponto_v2(text,uuid,text,boolean,jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;

create function public.remarcar_retirada(p_familia uuid,p_venda uuid,p_anterior uuid,p_janela uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v public.venda_ponto;
begin
  select * into v from public.venda_ponto where id=p_venda and familia=p_familia and canal='loja'
    and etapa in ('fila','separacao','pronto') and janela is not distinct from p_anterior for update;
  if not found or p_janela is null or p_janela=v.janela then raise exception 'Confira o pedido e escolha outra janela.'; end if;
  perform interno.exigir_vaga('loja',null,p_janela,1,true,v.criado);
  update public.venda_ponto set janela=p_janela where id=p_venda;
  insert into public.evento_operacao(venda,autor,acao,detalhe)
    values(p_venda,p_familia,'remarcar',jsonb_build_object('de',v.janela,'para',p_janela));
end $$;

-- Ordem por compromisso mais próximo e depois pelo pagamento. Um operador
-- mantém no máximo um lote. Recupera o mesmo lote após queda ou clique duplo.
create function interno.assumir_lote(p_autor uuid,p_dados jsonb)
returns int language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare
  n int; escolhido uuid:=gen_random_uuid(); quantidade int:=(p_dados->>'quantidade')::int;
  local_id uuid:=(p_dados->>'ponto')::uuid; filtro text:=p_dados->>'canal';
  unidade uuid:=(p_dados->>'venda')::uuid;
begin
  if coalesce(quantidade,0) not between 1 and 25 then raise exception 'Escolha de 1 a 25 pedidos.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('separacao:'||p_autor::text,0));
  select count(*) into n from public.venda_ponto where etapa='separacao' and separador=p_autor;
  if n>0 and unidade is not null and not exists(
    select from public.venda_ponto where id=unidade and etapa='separacao' and separador=p_autor
  ) then raise exception 'Conclua ou devolva seu lote antes de atender outro pedido.'; end if;
  if n>0 then return n; end if;
  with candidatos as (
    select v.id from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
      where v.etapa='fila' and v.estado='rota' and v.pago is not null
        and (filtro is null or v.canal=filtro) and (local_id is null or v.ponto=local_id)
        and (unidade is null or v.id=unidade)
      order by coalesce(j.inicio,v.pago+interval '2 days'),v.pago,v.id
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

-- O balcão recebe apenas o local, o pedido e a quantidade. O código e
-- as etiquetas não voltam como resposta de consulta.
create function public.localizar_retirada(p_codigo text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object('venda',v.id,'posicao',v.posicao,'volumes',cardinality(v.etiquetas),
    'inicio',j.inicio,'fim',j.fim)
    from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
   where v.canal='loja' and v.estado='disponivel' and v.etapa='pronto' and v.retirada=p_codigo
$$;
create function interno.conferir_volumes(esperadas uuid[],lidas jsonb)
returns void language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare lista uuid[];
begin
  lista:=array(select x::uuid from jsonb_array_elements_text(lidas) x);
  if cardinality(esperadas)=0 or cardinality(lista)<>cardinality(esperadas) or not lista @> esperadas then
    raise exception 'Leia todas as etiquetas do pedido. Há volume faltando, repetido ou de outro pedido.';
  end if;
end $$;

-- As permissões e o endereço da loja são resolvidos no servidor, fora do formulário.
create function public.operar_expedicao(p_autor uuid,p_perfil text,p_dados jsonb,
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
        where etapa='separacao' and lote=grupo and (separador=p_autor or p_perfil='admin') returning id
    ) insert into public.evento_operacao(venda,autor,acao,detalhe)
        select id,p_autor,modo,jsonb_build_object('lote',grupo) from liberados;
    get diagnostics n=row_count;
    if n=0 then raise exception 'Lote indisponível ou já concluído.'; end if;
    return n;
  end if;
  select * into v from public.venda_ponto where id=vid and pago is not null and etapa is not null
    and estado in ('rota','disponivel') for update;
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
        update public.venda_ponto set etapa='pronto',estado='disponivel',separado_em=clock_timestamp(),posicao=lugar
          where id=v.id;
        insert into public.aviso_ponto(telefone,venda,parametros) values(v.telefone,v.id,array[
          left(v.id::text,8),p_loja->>'nome',p_loja->>'endereco',
          case when v.janela is not null then 'Consulte o horário em Meus pedidos' else p_loja->>'horario' end,
          v.retirada]);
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

-- Consulta pequena por posto de trabalho. Nunca retorna o código da família,
-- telefone, nome do aluno ou escola. Endereço só na expedição domiciliar.
create function public.painel_operacao(p_autor uuid,p_perfil text,p_fila text,p_pagina int,
  p_canal text default null,p_ponto uuid default null,p_busca text default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  hoje timestamptz:=date_trunc('day',now(),'America/Sao_Paulo');
  resumo jsonb; lista jsonb; filas text[]; totais jsonb;
begin
  if p_autor is null or coalesce(p_perfil,'') not in ('admin','producao','balcao')
    or coalesce(p_pagina,0) not between 1 and 10000 then raise exception 'Acesso restrito.'; end if;
  if p_fila='retirar' then
    return jsonb_build_object('prontos',(select count(*) from public.venda_ponto where etapa='pronto' and canal='loja'),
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
    'antigo',min(pago) filter(where etapa='fila'),
    'separados',(select count(*) from public.venda_ponto where separado_em>=hoje),
    'pagos',(select count(*) from public.venda_ponto where pago>=hoje and etapa is not null),
    'entregues',(select count(*) from public.venda_ponto where etapa='entregue' and entregue>=hoje),
    'aguardam',(select count(*) from public.venda_ponto where estado='pagamento' and etapa='aguarda')
  ) into resumo from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
    where v.estado in ('rota','disponivel') and etapa is not null;

  filas:=array[case when p_fila in ('meu','equipe') then 'separacao' else p_fila end];
  with filtrados as materialized (
    select v.id,v.pago,v.canal,v.ponto,j.inicio,j.fim,
      case when v.canal='ponto' then p.nome when v.canal='casa' then
        concat_ws(' · ',v.endereco_entrega->>'cidade',v.endereco_entrega->>'bairro',left(v.endereco_entrega->>'cep',5))
      else 'Loja' end as destino
    from public.venda_ponto v left join public.janela_operacao j on j.id=v.janela
      left join public.ponto p on p.id=v.ponto
    where v.etapa=any(filas) and v.estado in ('rota','disponivel')
      and ((p_fila='meu' and v.separador=p_autor) or (p_fila<>'meu'
        and (p_canal is null or p_canal=v.canal) and (p_ponto is null or v.ponto=p_ponto)
        and (p_busca is null or left(v.id::text,length(p_busca))=lower(p_busca))))
  ), pagina as (
    select * from filtrados f
    order by case when p_fila='expedicao' then date_trunc('day',f.inicio,'America/Sao_Paulo') end,
      case when p_fila='expedicao' then f.destino end,coalesce(f.inicio,f.pago+interval '2 days'),f.pago,f.id
    limit 25 offset (p_pagina-1)*25
  )
  select jsonb_build_object('total',(select count(*) from filtrados),'pedidos',coalesce(jsonb_agg(
    jsonb_build_object('id',v.id,'canal',v.canal,'ponto',v.ponto,'destino',a.destino,'inicio',a.inicio,'fim',a.fim,
      'pago',v.pago,'etapa',v.etapa,'lote',v.lote,'iniciado',v.iniciado_em,'separado',v.separado_em,
      'posicao',v.posicao,'volumes',cardinality(v.etiquetas),'recebidos',cardinality(v.recebidos),
      'itens',case when p_fila='meu' then v.itens end,
      'etiquetas',case when p_fila in ('meu','expedicao') then v.etiquetas end,
      'endereco',case when p_fila in ('expedicao','ocorrencia') and v.canal='casa' then v.endereco_entrega end,
      'transporte',v.transporte,'rastreio',v.rastreio,'enviado',v.enviado_em,'ocorrencia',v.ocorrencia)
      order by case when p_fila='expedicao' then date_trunc('day',a.inicio,'America/Sao_Paulo') end,
        case when p_fila='expedicao' then a.destino end,coalesce(a.inicio,a.pago+interval '2 days'),a.pago,a.id
    ),'[]'::jsonb)) into lista from pagina a join public.venda_ponto v on v.id=a.id;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.canal,t.nome),'[]'::jsonb) into totais from (
    select v.canal,v.ponto,p.nome,count(*) filter(where v.etapa='fila') fila,
      count(*) filter(where v.etapa='expedicao') expedicao
    from public.venda_ponto v left join public.ponto p on p.id=v.ponto
    where v.etapa in ('fila','expedicao','separacao','transito','pronto','ocorrencia') and v.estado in ('rota','disponivel')
    group by v.canal,v.ponto,p.nome
  ) t;
  return lista || jsonb_build_object('resumo',resumo,'destinos',totais);
end $$;
revoke all on function interno.assumir_lote(uuid,jsonb),interno.conferir_volumes(uuid[],jsonb)
  from public,anon,authenticated,service_role;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb),
  public.criar_pedido_operacao(uuid,text,jsonb,jsonb),
  public.remarcar_retirada(uuid,uuid,uuid,uuid),public.localizar_retirada(text),
  public.operar_expedicao(uuid,text,jsonb,jsonb),public.painel_operacao(uuid,text,text,int,text,uuid,text)
  from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb),
  public.criar_pedido_operacao(uuid,text,jsonb,jsonb),
  public.remarcar_retirada(uuid,uuid,uuid,uuid),public.localizar_retirada(text),
  public.operar_expedicao(uuid,text,jsonb,jsonb),public.painel_operacao(uuid,text,text,int,text,uuid,text)
  to service_role;
