-- Apenas em banco isolado vazio com as migrações de reservas e 0021 a 0025.
begin;
-- Preparação pelo dono do banco de teste. Desde 0031 o serviço só movimenta pelas RPCs.
insert into public.saldo_central(sku,saldo,reservado) values ('camiseta-manga-curta:8',3,2),('calca:12',0,0);
set local role service_role;
do $$
declare
  conta uuid := gen_random_uuid();
  em_pedido uuid := gen_random_uuid();
  cancelado uuid := gen_random_uuid();
  acertada uuid := gen_random_uuid();
  dados jsonb;
  linha jsonb;
begin
  assert not has_function_privilege('anon', 'public.grade_reservas()', 'execute');
  assert not has_function_privilege('authenticated', 'public.grade_reservas()', 'execute');
  assert public.grade_reservas() = '{"ativas":0,"vinculadas":0,"vencidas":0,"itens":[]}'::jsonb;

  insert into public.reserva_familia(telefone,codigo_indicacao) values ('teste-grade','ficticio');
  insert into public.reserva(telefone,origem_canal,escola,aluno_nome,kit,status,tamanho_curta,
    tamanho_longa,tamanho_inferior,tamanho_calca,tamanho_blusa) values
    ('teste-grade','direto','Fictícia','Simulação','masculino','recebida','8','10','8','12','P'),
    ('teste-grade','direto','Fictícia','Simulação','feminino','aceita','8',null,'8',null,null),
    ('teste-grade','direto','Fictícia','Simulação','feminino','cancelada','8','8','8','8','8');
  insert into public.reserva(id,telefone,origem_canal,escola,aluno_nome,kit,status,tamanho_curta) values
    (em_pedido,'teste-grade','direto','Fictícia','Simulação','masculino','aceita','10'),
    (acertada,'teste-grade','direto','Fictícia','Simulação','masculino','kit_pronto','12'),
    (cancelado,'teste-grade','direto','Fictícia','Simulação','feminino','em_producao','8');
  insert into public.venda_ponto(id,familia,telefone,aluno,escola,itens,total,indicada,canal,
                               reserva_id,estado,expira_em) values
    (gen_random_uuid(),conta,'teste-grade','Simulação','Fictícia','[]',100,false,'loja',
     em_pedido,'pagamento',now()-interval '1 hour'),
    (gen_random_uuid(),conta,'teste-grade','Simulação','Fictícia','[]',100,false,'loja',
     acertada,'entregue',null),
    (gen_random_uuid(),conta,'teste-grade','Simulação','Fictícia','[]',100,false,'loja',
     cancelado,'cancelado',null);


  dados := public.grade_reservas();
  assert dados @> '{"ativas":5,"vinculadas":2,"vencidas":1}';
  assert jsonb_array_length(dados->'itens') = 6;
  assert dados::text not like '%teste-grade%' and dados::text not like '%Fictícia%'
    and dados::text not like '%Simulação%' and dados::text not like '%' || em_pedido::text || '%';
  assert dados->'itens' @> '[{"peca":"bermuda","tamanho":"8","recebidas":1,"livres":null}]';
  assert dados->'itens' @> '[{"peca":"short-saia","tamanho":"8","aceitas":1}]';
  assert dados->'itens' @> '[{"peca":"calca","tamanho":"12","livres":0}]';
  select x into linha from jsonb_array_elements(dados->'itens') x where x->>'peca' = 'camiseta-manga-curta';
  assert linha = '{"peca":"camiseta-manga-curta","tamanho":"8","recebidas":2,"aceitas":2,
                   "producao":2,"prontas":0,"livres":3}'::jsonb;
  assert (select estado='pagamento' from public.venda_ponto where reserva_id=em_pedido);
  update public.venda_ponto set estado='cancelado' where reserva_id=em_pedido;
  dados := public.grade_reservas();
  assert dados @> '{"ativas":5,"vinculadas":1,"vencidas":0}';
  assert dados->'itens' @> '[{"peca":"camiseta-manga-curta","tamanho":"10","aceitas":2}]';

  -- A soma é feita antes da paginação da API, mesmo acima de mil registros.
  insert into public.reserva(telefone,origem_canal,escola,aluno_nome,kit,status,tamanho_blusa)
    select 'teste-grade','direto','Fictícia','Simulação','masculino','kit_pronto','P'
    from generate_series(1,1001);
  assert public.grade_reservas()->'itens' @> '[{"peca":"blusa","tamanho":"P","prontas":1001,"recebidas":1}]';
end;
$$;
rollback;
