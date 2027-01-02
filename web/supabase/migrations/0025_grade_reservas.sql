-- Apenas somas para o planejamento. Não expira pedidos, aloca estoque nem
-- transfere nomes, escolas, telefones, códigos ou IDs para o relatório.
create or replace function public.grade_reservas() returns jsonb
language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  with ativas as (
    select r.status, r.kit, r.tamanho_curta, r.tamanho_longa, r.tamanho_inferior,
           r.tamanho_calca, r.tamanho_blusa, v.id is not null as vinculada,
           v.estado = 'pagamento' and v.conferencia_em is null
             and v.expira_em <= statement_timestamp() as prazo_vencido
    from public.reserva r
    -- O índice pedido_por_reserva permite no máximo um pedido não cancelado.
    left join public.venda_ponto v on v.reserva_id = r.id and v.estado <> 'cancelado'
    where r.status <> 'cancelada'
  ), grupos as (
    select p.peca, p.tamanho,
      coalesce(sum(p.qtd) filter (where a.status = 'recebida'), 0) as recebidas,
      coalesce(sum(p.qtd) filter (where a.status = 'aceita'), 0) as aceitas,
      coalesce(sum(p.qtd) filter (where a.status = 'em_producao'), 0) as producao,
      coalesce(sum(p.qtd) filter (where a.status = 'kit_pronto'), 0) as prontas
    from ativas a
    cross join lateral (values
      ('camiseta-manga-curta', a.tamanho_curta, 2),
      ('camiseta-manga-longa', a.tamanho_longa, 1),
      (case when a.kit = 'feminino' then 'short-saia' else 'bermuda' end, a.tamanho_inferior, 1),
      ('calca', a.tamanho_calca, 1),
      ('blusa', a.tamanho_blusa, 1)
    ) p(peca, tamanho, qtd)
    where not a.vinculada and p.tamanho is not null
    group by p.peca, p.tamanho
  )
  select jsonb_build_object(
    'ativas', count(*),
    'vinculadas', count(*) filter (where vinculada),
    'vencidas', count(*) filter (where prazo_vencido),
    'itens', coalesce((
      select jsonb_agg(to_jsonb(g) || jsonb_build_object('livres', s.saldo)
                       order by g.peca, g.tamanho)
      from grupos g
      left join public.saldo_central s on s.sku = g.peca || ':' || g.tamanho
    ), '[]'::jsonb)
  )
  from ativas;
$$;

revoke all on function public.grade_reservas() from public, anon, authenticated;
grant execute on function public.grade_reservas() to service_role;
