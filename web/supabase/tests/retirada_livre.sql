-- Requer a 0029. Pedidos fictícios e fila de avisos somente nesta transação.
begin;
set local role service_role;
do $$
declare
  familia uuid:=gen_random_uuid(); outra uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid();
  bancada uuid:=gen_random_uuid(); caixa uuid:=gen_random_uuid(); rid uuid:=gen_random_uuid();
  telefone text:='5511999991234'; loja jsonb:='{"nome":"Teste","endereco":"Rua Teste"}';
  base jsonb:='{"canal":"loja","itens":[{"sku":"teste:8","qty":2}],"total":1234,"escola":"EMEB","aluno":"Exemplo"}';
  pedido jsonb; venda_id uuid:=gen_random_uuid(); v public.venda_ponto;
  acao jsonb; retirada jsonb; cobranca jsonb; painel jsonb; aviso public.aviso_ponto;
begin
  assert not has_function_privilege('anon','public.solicitar_separacao_loja(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.separacao_loja_disponivel()','execute');
  perform operar_ponto('estoque',admin,'',true,'{"sku":"teste:8","anterior":0,"quantidade":5}');
  perform operar_ponto('abrir_estoque',admin,'',true,'{}');
  assert not separacao_loja_disponivel();
  begin
    perform operar_ponto('limite_loja',outra,'',false,'{"quantidade":3}');
    assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('limite_loja',admin,'',true,'{"quantidade":1}');
  -- A agenda continua ativa para entregas sem afetar a loja.
  perform gerir_agenda(admin,jsonb_build_object('acao','criar_janelas','canal','casa','dia',current_date+3,
    'inicio','09:00','fim','10:00','minutos',30,'limite',10));
  perform gerir_agenda(admin,'{"acao":"agenda","ativa":true}');
  assert separacao_loja_disponivel();

  insert into reserva_familia(telefone,codigo_indicacao) values('+'||telefone,'T'||rid);
  insert into reserva(id,telefone,origem_canal,escola,aluno_nome,kit,tamanho_curta)
    values(rid,'+'||telefone,'direto','Original','Aluno A','masculino','8');
  pedido:=base||jsonb_build_object('venda',venda_id,'reservaId',rid);
  begin
    perform solicitar_separacao_loja(outra,'5511999911199',pedido);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform solicitar_separacao_loja(familia,telefone,pedido||'{"versao":5}');
    assert false;
  exception when raise_exception then null; end;
  begin
    perform solicitar_separacao_loja(familia,telefone,pedido||jsonb_build_object('janela',gen_random_uuid()));
    assert false;
  exception when raise_exception then null; end;
  begin
    perform solicitar_separacao_loja(familia,telefone,pedido||'{"itens":[{"sku":"teste:8","qty":2},{"sku":"z:6","qty":1}]}');
    assert false;
  exception when raise_exception then null; end;
  assert (select saldo=5 and reservado=0 from saldo_central where sku='teste:8');
  perform solicitar_separacao_loja(familia,telefone,pedido);
  perform expirar_estoque();
  select * into strict v from venda_ponto where id=venda_id;
  assert v.estado='pagamento' and v.pago is null and v.etapa='fila' and v.aluno='Aluno A' and v.pagar_na_retirada;
  assert v.expira_em is null and v.janela is null and cardinality(v.etiquetas)=1;
  assert not separacao_loja_disponivel();
  assert (select saldo=3 and reservado=2 from saldo_central where sku='teste:8');
  begin
    perform solicitar_separacao_loja(familia,telefone,pedido);
    assert false;
  exception when unique_violation then null; end;
  begin
    perform solicitar_separacao_loja(outra,telefone,base||jsonb_build_object('venda',gen_random_uuid()));
    assert false;
  exception when raise_exception then null; end;
  cobranca:=jsonb_build_object('venda',venda_id,'quantidade',1);
  begin
    perform operar_ponto('conferir',caixa,'',true,cobranca);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('cancelar',outra,'',false,cobranca);
    assert false;
  exception when raise_exception then null; end;
  painel:=painel_operacao(bancada,'producao','fila',1);
  assert painel#>>'{pedidos,0,id}'=venda_id::text and painel#>>'{pedidos,0,pagar_na_retirada}'='true';
  assert operar_expedicao(bancada,'producao','{"acao":"assumir","quantidade":1,"canal":"loja"}')=1;
  select * into strict v from venda_ponto where id=venda_id;
  acao:=jsonb_build_object('acao','separar','venda',v.id,'posicao','A-3','lote',v.lote,
    'etiquetas',v.etiquetas,'contagem','{"teste:8":2}'::jsonb);
  begin
    perform operar_expedicao(bancada,'producao',acao||'{"contagem":{"teste:8":1}}',loja);
    assert false;
  exception when raise_exception then null; end;
  assert not exists(select from aviso_ponto where venda=v.id);
  perform operar_expedicao(bancada,'producao',acao,loja);
  assert (select estado='pagamento' and pago is null and etapa='pronto' from venda_ponto where id=v.id);
  assert pedidos_gestao('retirada',null,1)#>>'{vendas,0,posicao}'='A-3';
  select * into strict aviso from obter_avisos_ponto() a where a.venda=v.id;
  assert aviso.sacola and aviso.parametros=array[left(v.id::text,8),'Rua Teste'];
  assert not exists(select from obter_avisos_ponto() a where a.venda=v.id);
  assert localizar_retirada(v.retirada) is null;
  retirada:=jsonb_build_object('acao','retirar','venda',v.id,'codigo',v.retirada,'etiquetas',v.etiquetas);
  begin
    perform operar_expedicao(caixa,'balcao',retirada);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('pagar',caixa,'',true,cobranca);
    assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('conferir',caixa,'',true,cobranca);
  begin
    perform operar_ponto('conferir',admin,'',true,cobranca);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('pagar',admin,'',true,cobranca);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('cancelar',familia,'',false,cobranca);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('cancelar',admin,'',true,cobranca||'{"devolvido":"sim","etapa":"pronto"}');
    assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('pagar',caixa,'',true,cobranca);
  assert (select estado='disponivel' and pago is not null and etapa='pronto' and etiquetas=v.etiquetas
    and posicao='A-3' and conferencia_por=caixa from venda_ponto where id=v.id);
  assert (select saldo=3 and reservado=0 from saldo_central where sku='teste:8');
  assert not separacao_loja_disponivel();
  assert localizar_retirada(v.retirada)->>'posicao'='A-3';
  begin
    perform operar_ponto('pagar',caixa,'',true,cobranca);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_expedicao(caixa,'balcao',retirada||jsonb_build_object('etiquetas',array[gen_random_uuid()]));
    assert false;
  exception when raise_exception then null; end;
  perform operar_expedicao(caixa,'balcao',retirada);
  begin
    perform operar_expedicao(caixa,'balcao',retirada);
    assert false;
  exception when raise_exception then null; end;
  assert separacao_loja_disponivel();
  assert (select count(*)=1 from aviso_ponto where venda=v.id);
  assert (select count(*)=1 from evento_operacao where venda=v.id and evento_operacao.acao='pagar');

  -- Desistência enquanto a sacola está guardada. Nem a posição nem o saldo
  -- são liberados até a gestão atestar a devolução das unidades.
  venda_id:=gen_random_uuid();
  pedido:=base||jsonb_build_object('venda',venda_id);
  perform solicitar_separacao_loja(familia,telefone,pedido);
  perform operar_expedicao(bancada,'producao','{"acao":"assumir","quantidade":1}');
  select * into strict v from venda_ponto where id=venda_id;
  acao:=acao||jsonb_build_object('venda',v.id,'lote',v.lote,'etiquetas',v.etiquetas);
  perform operar_expedicao(bancada,'producao',acao,loja);
  perform operar_ponto('cancelar',familia,'',false,pedido);
  assert (select saldo=1 and reservado=2 from saldo_central where sku='teste:8');
  assert not separacao_loja_disponivel();
  assert pedidos_gestao('devolucoes',null,1)#>>'{vendas,0,id}'=v.id::text;
  assert not exists(select from obter_avisos_ponto() a where a.venda=v.id);
  begin
    perform operar_ponto('conferir',caixa,'',true,pedido);
    assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_ponto('cancelar',admin,'',true,pedido||'{"devolvido":"sim","etapa":"fila"}');
    assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('cancelar',admin,'',true,pedido||'{"devolvido":"sim","etapa":"pronto"}');
  assert (select estado='cancelado' and posicao is null from venda_ponto where id=v.id);
  assert (select saldo=3 and reservado=0 from saldo_central where sku='teste:8');
  pedido:=base||jsonb_build_object('venda',gen_random_uuid());
  perform solicitar_separacao_loja(familia,telefone,pedido);
  perform operar_ponto('cancelar',familia,'',false,pedido);
  assert (select saldo=3 and reservado=0 from saldo_central where sku='teste:8');
  assert separacao_loja_disponivel();
end $$;
rollback;
