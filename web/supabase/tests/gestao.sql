-- Apenas em uma base descartável, com as migrações até 0034.
begin;
do $$
declare adm uuid:=gen_random_uuid(); familia uuid:=gen_random_uuid(); idpdv uuid:=gen_random_uuid();
  vid uuid:=gen_random_uuid(); fila uuid; dados jsonb; a jsonb; pedido jsonb;
begin
  assert not has_function_privilege('anon','public.gestao_estoque()','execute');
  assert not has_function_privilege('authenticated','public.gestao_estoque()','execute');
  assert has_function_privilege('service_role','public.gestao_estoque()','execute');
  assert gestao_estoque()->'config' @> '{"pdv":false,"fila":false}';
  insert into public.reserva_familia(telefone,codigo_indicacao) values ('teste-privado','unico-uj');
  insert into public.reserva(telefone,origem_canal,escola,aluno_nome,kit,status,tamanho_curta,tamanho_blusa)
    values ('teste-privado','direto','Fictícia','Nome privado','feminino','aceita','8',null),
      ('teste-privado','direto','Fictícia','Nome privado','feminino','cancelada',null,'8');
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"calca:16","versao":0,"loja":4,"fora":3,"motivo":"primeira contagem"}');
  perform operar_ponto('abrir_estoque',adm,'',true,'{}');
  perform operar_ponto('limite_loja',adm,'',true,'{"quantidade":6}');
  perform gerir_estoque(gen_random_uuid(),adm,'habilitar_pdv','{"ativo":true}');
  perform gerir_estoque(gen_random_uuid(),adm,'produzir','{"sku":"calca:16","qtd":20,"prevista":"2027-01-18"}');
  perform gerir_estoque(gen_random_uuid(),adm,'enviar','{"sku":"calca:16","qtd":1,"prevista":"2027-01-04"}');
  pedido:=jsonb_build_object('venda',vid,'aluno','Nome privado','escola','Fictícia','canal','loja','total',21540,
    'itens',jsonb_build_array(jsonb_build_object('sku','calca:16','qty',3,'preco',7180)));
  perform solicitar_separacao_loja(familia,'5511222222222',pedido);
  perform operar_balcao(idpdv,'25','reter','{"itens":[{"sku":"calca:16","qty":1,"preco":7180}]}');
  perform operar_balcao(gen_random_uuid(),'25','confirmar',jsonb_build_object('ref',idpdv,'conferido','sim','comprovante','AB0001'));
  insert into interno.fila_peca(familia,telefone,sku,deseja,parcial,estado) values
    (gen_random_uuid(),'teste-privado','calca:16',4,true,'oferta') returning id into fila;
  insert into interno.oferta_peca(fila,qtd,da_loja,ate,estado) values(fila,1,1,now()+interval '2 hours','oferta');
  dados:=gestao_estoque(); a:=dados->'grade'->0;
  assert dados->'listas'='[{"camiseta-manga-curta:8":2}]'::jsonb;
  assert a @> '{"site":3,"pdv":1,"pagas":1,"da_loja":1,"aguardam":3,"ofertadas":1,"transito":1,"loja":2,"saldo":2}';
  assert dados->'lotes'->0->>'qtd'='20' and dados->'remessas'->0->>'qtd'='1';
  assert dados->'config'->>'ocupadas'='2' and dados->'caixa'->0->>'estado'='vendida';
  assert dados::text not like '%teste-privado%' and dados::text not like '%Fictícia%' and dados::text not like '%AB0001%'
    and dados::text not like '%Nome privado%' and dados::text not like '%'||familia::text||'%';
  assert painel_balcao() ? 'vendas' and not (painel_balcao() ? 'listas');
  perform operar_ponto('cancelar',familia,'',false,pedido);
  assert gestao_estoque()->'grade'->0 @> '{"site":0,"pdv":1,"pagas":1,"da_loja":0}';
end $$;
rollback;
