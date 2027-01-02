-- Visão consistente da administração. O token do caixa não tem esta operação.
-- É uma leitura. Nenhum dado de contato, escola ou comprovante integra a saída.
create index vendas_criacao_ativa on public.venda_ponto(criado) where estado <> 'cancelado';
create index fila_ativa_sku on interno.fila_peca(sku) where estado <> 'encerrada';

create function public.gestao_estoque() returns jsonb
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
with pedidos as (
  -- Uma retenção que já foi paga continua sendo um só pedido, pela data de criação.
  select criado,itens,false as pdv,pago is not null as pago
    from public.venda_ponto where estado<>'cancelado' and criado>=statement_timestamp()-interval '14 days'
      and (estado<>'pagamento' or conferencia_em is not null or expira_em is null or expira_em>statement_timestamp())
  union all
  select criado,itens,true,estado='vendida' from interno.venda_balcao
    where estado in ('retida','vendida') and criado>=statement_timestamp()-interval '14 days'
), demanda as (
  select i.sku,
    sum(i.qty) filter(where not p.pdv and p.criado>=statement_timestamp()-interval '7 days') as site,
    sum(i.qty) filter(where p.pdv and p.criado>=statement_timestamp()-interval '7 days') as pdv,
    sum(i.qty) filter(where p.criado<statement_timestamp()-interval '7 days') as anteriores,
    sum(i.qty) filter(where p.pago and p.criado>=statement_timestamp()-interval '7 days') as pagas
  from pedidos p cross join lateral jsonb_to_recordset(p.itens) as i(sku text,qty int)
  group by i.sku
), espera as (
  -- Uma oferta já está em reservado. Só a parte ainda pendente aumenta a necessidade.
  select f.sku, sum(f.deseja-coalesce(o.qtd,0)) as aguardam, sum(o.qtd) as ofertadas,
    count(*) filter(where f.estado='pausa' or o.falha is not null) as contato,
    min(f.entrou) filter(where f.estado='espera') as desde
  from interno.fila_peca f left join interno.oferta_peca o on o.fila=f.id and o.estado='oferta'
  where f.estado<>'encerrada' group by f.sku
), separacoes as (
  select sku,sum(qtd) as da_loja from interno.retirado_loja group by sku
), avisos as (
  select sku,count(*) as interessados from public.aviso_ponto where sku is not null and enviado is null and not substituido group by sku
), trocas as (
  select sku,sum(delta_livre) filter(where delta_livre>0) as devolvidas,
    -sum(delta_livre) filter(where delta_livre<0) as substitutas
  from interno.movimento_estoque where acao='troca' and ocorrido>=statement_timestamp()-interval '7 days' group by sku
), chaves as (
  select sku from public.saldo_central union select sku from demanda union select sku from espera union select sku from avisos
), grade as (
  select k.sku,s.saldo,s.loja,s.reservado,s.reservado_loja,s.bloqueado_loja,s.bloqueado_fora,s.transito,
    s.contado_em,s.suspenso,s.versao,s.minimo_loja,s.alvo_loja,s.seguranca,s.prazo_dias,s.ritmo,
    coalesce(d.site,0) as site,coalesce(d.pdv,0) as pdv,coalesce(d.anteriores,0) as anteriores,coalesce(d.pagas,0) as pagas,
    coalesce(e.aguardam,0) as aguardam,coalesce(e.ofertadas,0) as ofertadas,coalesce(e.contato,0) as contato,e.desde,
    coalesce(t.devolvidas,0) as devolvidas,coalesce(t.substitutas,0) as substitutas,
    coalesce(a.interessados,0) as interessados, coalesce(r.da_loja,0) as da_loja
  from chaves k left join public.saldo_central s using(sku) left join demanda d using(sku)
    left join espera e using(sku) left join avisos a using(sku) left join separacoes r using(sku) left join trocas t using(sku)
  where interno.sku_uniforme(k.sku)
), listas as (
  -- Só a composição de cada lista, em ordem de entrada. Limitar a simulação
  -- sem omitir do painel o número total de listas que ainda não viraram pedido.
  select r.criado_em,r.id,(select jsonb_object_agg(p.sku,p.qtd) from (values
    ('camiseta-manga-curta:'||r.tamanho_curta,2),('camiseta-manga-longa:'||r.tamanho_longa,1),
    ('blusa:'||r.tamanho_blusa,1),('calca:'||r.tamanho_calca,1),
    ((case when r.kit='feminino' then 'short-saia:' else 'bermuda:' end)||r.tamanho_inferior,1)
    ) p(sku,qtd) where p.sku is not null) as lista
  from public.reserva r where r.status<>'cancelada' and not exists(
    select from public.venda_ponto v where v.reserva_id=r.id and v.estado<>'cancelado')
), pendencias as (
  select v.id,v.guardar_ate,v.cancelamento_em,v.itens,a.falha_em,a.entrega_em,a.tentativa
    from public.venda_ponto v left join public.aviso_ponto a on a.venda=v.id
    where v.pagar_na_retirada and v.estado='pagamento' and v.etapa='pronto'
)
select jsonb_build_object(
  'agora',statement_timestamp(),
  'config',(select jsonb_build_object('ativo',ativo,'pdv',pdv_ativo,'fila',fila_ativa,'limite',limite_loja,
    'ocupadas',(select count(*) from public.venda_ponto where canal='loja' and estado in ('pagamento','rota','disponivel'))
      +(select count(*) from interno.oferta_peca where estado='oferta')) from public.config_estoque),
  'grade',coalesce((select jsonb_agg(to_jsonb(g) order by g.sku) from grade g),'[]'),
  'remessas',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sku',sku,'qtd',qtd,'prevista',prevista) order by prevista,enviada)
    from interno.remessa_loja where recebida is null and devolvida is null),'[]'),
  'lotes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sku',sku,'qtd',qtd-entrada,'prevista',prevista,'etapa',etapa,'inicio',inicio) order by prevista,inicio)
    from interno.producao_peca where encerrado is null),'[]'),
  'prazoReal',(select round(avg(extract(epoch from encerrado-inicio)/86400),1)
    from interno.producao_peca where etapa='concluida' and encerrado>statement_timestamp()-interval '30 days'),
  'listas',coalesce((select jsonb_agg(l.lista order by l.criado_em,l.id)
    from (select * from listas order by criado_em,id limit 5000) l),'[]'),
  'totalListas',(select count(*) from listas),
  'expediente',coalesce((select jsonb_agg(to_jsonb(h) order by h.dia)
    from (select dia,abertura,fechamento from interno.expediente where fechamento>statement_timestamp() order by dia limit 100) h),'[]'),
  'avisos',(select jsonb_build_object(
    'voltar',count(*) filter(where cancelamento_em is not null),
    'falhas',count(*) filter(where falha_em is not null and entrega_em is null and cancelamento_em is null),
    'semEntrega',count(*) filter(where entrega_em is null and cancelamento_em is null),
    'pecas',coalesce(sum((select sum((i->>'qty')::int) from jsonb_array_elements(itens) i))
      filter(where falha_em is not null and entrega_em is null and cancelamento_em is null),0)) from pendencias),
  'caixa',coalesce((select jsonb_agg(to_jsonb(c) order by (c.estado='retida') desc,c.criado desc) from
    (select id,criado,estado,itens,total from interno.venda_balcao where estado in ('vendida','retida')
      order by (estado='retida') desc,criado desc limit 100) c),'[]'),
  'movimentos',coalesce((select jsonb_agg(to_jsonb(m) order by m.id desc) from
    (select id,ocorrido,sku,acao,referencia,motivo,livre,loja,reservado,delta_livre,delta_loja,delta_reservado,delta_transito,
      delta_bloqueado_loja+delta_bloqueado_fora as delta_bloqueado,suspenso
      from interno.movimento_estoque order by id desc limit 80) m),'[]')
)
$$;
revoke all on function public.gestao_estoque() from public,anon,authenticated;
grant execute on function public.gestao_estoque() to service_role;
