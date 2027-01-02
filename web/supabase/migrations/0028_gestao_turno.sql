-- As contagens operacionais são globais. Só os detalhes da página atual
-- são enviados ao servidor Next. Nenhuma consulta retorna o segredo de retirada.
create index pedido_busca_curta on public.venda_ponto(left(id::text,8) text_pattern_ops);
create index pedido_gestao_dia on public.venda_ponto(criado desc,id);
create index pedido_pagamento_gestao on public.venda_ponto(criado,id) where estado='pagamento';
create index pedido_historico_parceiro on public.venda_ponto(ponto,entregue desc,id) where estado='entregue';
create index pagamentos_do_turno on public.venda_ponto(pago) where etapa is not null;
create index operacao_aberta on public.venda_ponto(etapa,ponto) where estado in ('rota','disponivel');

create function public.pedidos_gestao(p_filtro text,p_busca text,p_pagina int)
returns jsonb language plpgsql security definer stable set search_path=pg_catalog,public,pg_temp as $$
declare pedidos jsonb; total int; resumo jsonb;
begin
  if p_filtro not in ('pagamento','abertos','todos','cancelado','entregue') or
     (p_busca is not null and p_busca !~ '^[0-9a-f-]{1,36}$') or coalesce(p_pagina,0) not between 1 and 10000
  then raise exception 'Confira os filtros dos pedidos.'; end if;
  with selecao as materialized (
    select id,criado from public.venda_ponto v
    where (p_filtro='todos' or v.estado=p_filtro or (p_filtro='abertos' and v.estado in ('rota','disponivel','pagamento')))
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
      a.indicada,a.comissao,a.pacotes,a.recebidos,a.canal,a.frete,a.expira_em,a.conferencia_em,a.expirou_em
    from pagina g join public.venda_ponto a on a.id=g.id
  ) v;
  select jsonb_build_object(
    'aguardando',(select count(*) from public.venda_ponto where estado='pagamento'),
    'conferencia',(select count(*) from public.venda_ponto where estado='pagamento' and conferencia_em is not null),
    'avisos',(select count(*) from public.aviso_ponto a join public.venda_ponto v on a.venda=v.id
        where a.enviado is null and v.estado='disponivel'),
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

-- A aplicação só passa o ponto confirmado pela sessão do dono ou atendente.
create function public.operacao_parceiro(p_ponto uuid,p_pagina int,p_historico boolean)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object(
    'total',count(*) filter(where (estado='entregue')=p_historico),
    'ativos',count(*) filter(where estado<>'entregue'),
    'rota',count(*) filter(where estado='rota' and (etapa is null or etapa='transito')),
    'separacao',count(*) filter(where estado='rota' and etapa is not null and etapa<>'transito'),
    'disponiveis',count(*) filter(where estado='disponivel'),
    'guardados',coalesce(sum(cardinality(recebidos)) filter(where estado<>'entregue'),0),
    'comissao',coalesce(sum(comissao),0),
    'pedidos',coalesce((select jsonb_agg(x) from (
      select id,estado,etapa,indicada,comissao,cardinality(pacotes) volumes,cardinality(recebidos) recebidos
      from public.venda_ponto where ponto=p_ponto and estado<>'cancelado' and (estado='entregue')=p_historico
      order by criado desc,id limit 25 offset (greatest(1,least(p_pagina,10000))-1)*25
    ) x),'[]'::jsonb)
  )
  from public.venda_ponto where ponto=p_ponto and estado<>'cancelado'
$$;
create function public.localizar_no_ponto(p_uid uuid,p_fone text,p_ponto uuid,p_codigo text)
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object('venda',v.id,'posicao',null,'volumes',cardinality(v.pacotes),'inicio',null,'fim',null)
    from public.venda_ponto v join public.ponto p on p.id=v.ponto
   where v.estado='disponivel' and v.ponto=p_ponto and v.retirada=p_codigo
    and p.estado in ('ativo','pausado','saida') and p_uid is not null and
    (p.dono=p_uid or exists(select from public.ponto_atendente a where a.ponto=p.id and a.telefone=p_fone))
$$;
revoke all on function public.pedidos_gestao(text,text,int),public.operacao_parceiro(uuid,int,boolean),
  public.localizar_no_ponto(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.pedidos_gestao(text,text,int),public.operacao_parceiro(uuid,int,boolean),
  public.localizar_no_ponto(uuid,text,uuid,text) to service_role;

-- Saída coletiva para a mesma janela e ponto/região. Confere cada conjunto
-- de etiquetas e grava tudo ou nada. A referência da rota vem do operador.
create function public.despachar_rota(p_autor uuid,p_perfil text,p_dados jsonb)
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  pedido jsonb; v public.venda_ponto; anterior jsonb; destino jsonb; n int:=0; viagem uuid:=gen_random_uuid();
begin
  if p_autor is null or coalesce(p_perfil,'') not in ('producao','admin')
    or coalesce(jsonb_array_length(p_dados->'pedidos'),0) not between 2 and 25 then
    raise exception 'Confira a equipe e o número de pedidos da rota.';
  end if;
  for pedido in select x from jsonb_array_elements(p_dados->'pedidos') x order by x->>'venda' loop
    select * into v from public.venda_ponto where id=(pedido->>'venda')::uuid and etapa='expedicao'
      and canal in ('casa','ponto') for update;
    if not found then raise exception 'A rota mudou. Atualize os pedidos antes da saída.'; end if;
    destino:=jsonb_build_array(v.canal,v.ponto,
      v.janela,
      v.endereco_entrega->>'uf',v.endereco_entrega->>'cidade',v.endereco_entrega->>'bairro',left(v.endereco_entrega->>'cep',5));
    if anterior is not null and destino<>anterior then
      raise exception 'Os pacotes precisam ter a mesma janela e destino de saída.';
    end if;
    anterior:=destino;
    perform public.operar_expedicao(p_autor,p_perfil,jsonb_build_object('acao','despachar','venda',v.id,
      'etiquetas',pedido->'etiquetas','transporte',p_dados->>'transporte','rastreio',p_dados->>'rastreio'));
    insert into public.evento_operacao(venda,autor,acao,detalhe)
      values(v.id,p_autor,'rota',jsonb_build_object('viagem',viagem));
    n:=n+1;
  end loop;
  return n;
end $$;
revoke all on function public.despachar_rota(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.despachar_rota(uuid,text,jsonb) to service_role;

-- O operador registra a chegada de até 25 volumes com uma viagem ao servidor.
-- Reutiliza as travas, o vínculo com o ponto e a fila da entrada individual.
create function public.receber_remessa(p_uid uuid,p_fone text,p_ponto uuid,p_etiquetas jsonb)
returns int language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare codigo text; n int:=0;
begin
  if p_uid is null or p_ponto is null or nullif(trim(p_fone),'') is null
    or jsonb_typeof(p_etiquetas) is distinct from 'array' then raise exception 'Confira o acesso e a remessa.'; end if;
  if jsonb_array_length(p_etiquetas) not between 1 and 25 or
     jsonb_array_length(p_etiquetas)<>(select count(distinct lower(x)) from jsonb_array_elements_text(p_etiquetas) x)
    then raise exception 'Leia de 1 a 25 etiquetas diferentes.'; end if;
  for codigo in select jsonb_array_elements_text(p_etiquetas) loop
    n:=n+1;
    begin
      perform public.operar_ponto('entrada',p_uid,p_fone,false,
        jsonb_build_object('ponto',p_ponto,'etiqueta',codigo::uuid));
    exception when raise_exception or invalid_text_representation or no_data_found then
      raise exception 'Confira a etiqueta % e seu acesso ao ponto. Nenhuma entrada desta remessa foi salva.',n;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.receber_remessa(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.receber_remessa(uuid,text,uuid,jsonb) to service_role;
