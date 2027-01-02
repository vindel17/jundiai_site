-- Só em banco de ensaio com as migrações até 0028. Não envia mensagens.
begin;
set local role service_role;
do $$
declare
  familia_id uuid:=gen_random_uuid(); outra uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid();
  pessoa uuid:=gen_random_uuid(); caixa uuid:=gen_random_uuid(); parceiro uuid:=gen_random_uuid();
  fone text:='5511999991234'; rid uuid:=gen_random_uuid(); local_id uuid:=gen_random_uuid();
  tamanhos jsonb:='{"curta":"6","longa":null,"calca":"8","blusa":"4","inferior":"P"}';
  loja jsonb:='{"nome":"Teste","endereco":"Rua de teste","horario":"Ver loja"}';
  endereco jsonb:='{"cep":"13200000","destinatario":"Teste","logradouro":"Rua Teste","numero":"1","bairro":"Centro","cidade":"Jundiaí","uf":"SP"}';
  base jsonb:='{"itens":[{"sku":"ensaio:6","qty":2}],"total":1234,"escola":"EMEB","aluno":"Teste"}';
  dia date:=current_date+3; horarios jsonb; primeiro uuid; segundo uuid; v public.venda_ponto; w public.venda_ponto;
  d jsonb; dados jsonb; painel jsonb; volumes uuid[]; novo uuid;
begin
  assert not has_function_privilege('anon','public.opcoes_operacao(text,uuid)','execute');
  assert not has_function_privilege('authenticated','public.operar_expedicao(uuid,text,jsonb,jsonb)','execute');
  assert not has_function_privilege('service_role','public.operar_ponto_0024(text,uuid,text,boolean,jsonb,jsonb)','execute');
  assert not has_table_privilege('authenticated','public.revisao_kit','select');
  assert not has_function_privilege('authenticated','public.receber_remessa(uuid,text,uuid,jsonb)','execute');
  assert not has_table_privilege('service_role','public.evento_operacao','update');
  insert into public.reserva_familia(telefone,codigo_indicacao) values('+'||fone,'T' || rid);
  insert into public.reserva(id,telefone,origem_canal,escola,aluno_nome,kit,tamanho_curta)
    values(rid,'+'||fone,'direto','Original','Aluno A','masculino','4');
  insert into public.ponto(id,dono,telefone,nome,bairro,endereco,horario,estado,diario,capacidade)
    values(local_id,parceiro,'11999','Ponto teste','Centro','Rua','Dia','ativo',2,3);
  perform operar_ponto('estoque',admin_id,'',true,'{"sku":"ensaio:6","anterior":0,"quantidade":30}');
  perform operar_ponto('abrir_estoque',admin_id,'',true,'{}');
  begin
    perform salvar_revisao_kit(rid,outra,'5511999999876',0,tamanhos,'loja',null);
    assert false;
  exception when raise_exception then null; end;
  assert salvar_revisao_kit(rid,familia_id,'551199991234',0,tamanhos,'loja',null)=1;
  assert salvar_revisao_kit(rid,familia_id,fone,0,tamanhos,'loja',null)=1; -- repetição após queda
  begin
    perform salvar_revisao_kit(rid,familia_id,fone,0,tamanhos,'casa',null);
    assert false;
  exception when raise_exception then null; end;
  assert (select tamanho_curta='4' from reserva where id=rid);
  horarios:=jsonb_build_object('acao','criar_janelas','dia',dia,'inicio','08:00','fim','09:00','minutos',30,'limite',1,'canal','loja');
  assert gerir_agenda(admin_id,horarios)=2;
  begin
    perform gerir_agenda(admin_id,horarios||'{"inicio":"08:15","fim":"08:45"}');
    assert false;
  exception when raise_exception then null; end;
  perform gerir_agenda(admin_id,horarios||'{"canal":"casa","minutos":60}');
  perform gerir_agenda(admin_id,horarios||jsonb_build_object('canal','ponto','ponto',local_id,'minutos',60,'limite',2));
  perform gerir_agenda(admin_id,'{"acao":"agenda","ativa":true}');
  assert jsonb_array_length(painel_agenda(dia)->'janelas')=4;
  primeiro:=(opcoes_operacao('loja',null)#>>'{janelas,0,id}')::uuid;
  segundo:=(opcoes_operacao('loja',null)#>>'{janelas,1,id}')::uuid;
  d:=base||jsonb_build_object('canal','loja','reservaId',rid,'versao',1,'venda',gen_random_uuid(),'janela',primeiro);
  begin
    perform criar_pedido_operacao(familia_id,fone,d-'janela'); assert false;
  exception when raise_exception then null; end;
  begin
    perform criar_pedido_operacao(familia_id,fone,d||'{"versao":0}'); assert false;
  exception when raise_exception then null; end;
  perform criar_pedido_operacao(familia_id,fone,d);
  assert (select aluno='Aluno A' and escola='Original' and etapa='aguarda' from venda_ponto where reserva_id=rid);
  begin
    update reserva set status='cancelada' where id=rid; assert false;
  exception when raise_exception then null; end;
  begin
    perform criar_pedido_operacao(outra,fone,d-'reservaId'||jsonb_build_object('venda',gen_random_uuid())); assert false;
  exception when raise_exception then null; end;
  assert (select reservado=2 from saldo_central where sku='ensaio:6');
  assert jsonb_array_length(opcoes_operacao('loja',null)->'janelas')=1;
  assert operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":10}')=0;
  perform operar_ponto('cancelar',familia_id,fone,false,d);
  assert jsonb_array_length(opcoes_operacao('loja',null)->'janelas')=2;
  d:=d||jsonb_build_object('venda',gen_random_uuid());
  perform criar_pedido_operacao(familia_id,fone,d);
  update venda_ponto set expira_em=now()-interval '1 min' where id=(d->>'venda')::uuid;
  perform expirar_estoque();
  assert jsonb_array_length(opcoes_operacao('loja',null)->'janelas')=2;
  d:=d||jsonb_build_object('venda',gen_random_uuid());
  perform criar_pedido_operacao(familia_id,fone,d);
  perform operar_ponto('pagar',admin_id,'',true,d||'{"quantidade":1}');
  begin
    perform operar_ponto('finalizar_direto',admin_id,'',true,d); assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_expedicao(caixa,'balcao','{"acao":"assumir","quantidade":1}'); assert false;
  exception when raise_exception then null; end;
  assert operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":10}')=1;
  assert operar_expedicao(admin_id,'admin','{"acao":"assumir","quantidade":10}')=0;
  select * into strict v from venda_ponto where id=(d->>'venda')::uuid;
  assert v.etapa='separacao' and cardinality(v.pacotes)=0 and cardinality(v.etiquetas)=1;
  painel:=painel_operacao(pessoa,'producao','meu',1);
  assert painel->>'total'='1' and position(v.retirada in painel::text)=0 and position(fone in painel::text)=0;
  dados:=jsonb_build_object('venda',v.id,'lote',v.lote,'etiquetas',v.etiquetas,'acao','separar','posicao','A-12','contagem','{"ensaio:6":2}'::jsonb);
  begin
    perform operar_expedicao(admin_id,'admin',dados,loja); assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_expedicao(pessoa,'producao',dados||'{"contagem":{"ensaio:6":1}}',loja); assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_expedicao(pessoa,'producao',dados||'{"etiquetas":[]}',loja); assert false;
  exception when raise_exception then null; end;
  perform operar_expedicao(pessoa,'producao',dados,loja);
  assert (select count(*)=1 from aviso_ponto where venda=v.id);
  assert localizar_retirada(v.retirada)->>'posicao'='A-12' and localizar_retirada('FFFFFFFFFF') is null;
  begin
    perform remarcar_retirada(outra,v.id,primeiro,segundo); assert false;
  exception when raise_exception then null; end;
  perform remarcar_retirada(familia_id,v.id,primeiro,segundo);
  assert (opcoes_operacao('loja',null)#>>'{janelas,0,id}')::uuid=primeiro;
  dados:=jsonb_build_object('acao','retirar','venda',v.id,'codigo',v.retirada,'etiquetas',v.etiquetas);
  begin
    perform operar_expedicao(caixa,'balcao',dados||'{"codigo":"0000000000"}'); assert false;
  exception when raise_exception then null; end;
  begin
    perform operar_expedicao(caixa,'balcao',dados||jsonb_build_object('etiquetas',array[gen_random_uuid()])); assert false;
  exception when raise_exception then null; end;
  perform operar_expedicao(caixa,'balcao',dados);
  assert localizar_retirada(v.retirada) is null;
  begin
    perform operar_expedicao(caixa,'balcao',dados); assert false;
  exception when raise_exception then null; end;
  assert (select etapa='entregue' and comissao=0 from venda_ponto where id=v.id);
  assert jsonb_array_length(opcoes_operacao('loja',null)->'janelas')=1; -- atendimento consumiu vaga


  -- Parceiro: ocupa duas vagas e exige saída e as duas entradas.
  d:=base||jsonb_build_object('canal','ponto','ponto',local_id,'venda',gen_random_uuid(),
    'janela',opcoes_operacao('ponto',local_id)#>>'{janelas,0,id}');
  perform criar_pedido_operacao(familia_id,fone,d);
  begin
    perform operar_ponto('pagar',admin_id,'',true,d||'{"quantidade":3}'); assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('pagar',admin_id,'',true,d||'{"quantidade":2}');
  assert opcoes_operacao('ponto',local_id)->>'disponivel'='false';
  perform operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":1}');
  select * into strict v from venda_ponto where id=(d->>'venda')::uuid;
  volumes:=v.pacotes;
  assert volumes=v.etiquetas and cardinality(volumes)=2;
  begin
    perform operar_ponto('entrada',parceiro,'11999',false,d||jsonb_build_object('etiqueta',volumes[1])); assert false;
  exception when raise_exception then null; end;
  dados:=jsonb_build_object('venda',v.id,'lote',v.lote,'etiquetas',volumes,'acao','separar','contagem','{"ensaio:6":2}'::jsonb);
  perform operar_expedicao(pessoa,'producao',dados);
  begin
    perform operar_expedicao(pessoa,'producao',dados||jsonb_build_object('acao','despachar','etiquetas',array[volumes[1],volumes[1]]));
    assert false;
  exception when raise_exception then null; end;
  perform operar_expedicao(pessoa,'producao',dados||'{"acao":"despachar"}');
  begin
    perform receber_remessa(outra,'5511888888888',local_id,to_jsonb(volumes));
    assert false;
  exception when raise_exception then null; end;
  begin
    perform receber_remessa(parceiro,'11999',local_id,jsonb_build_array(volumes[1],volumes[1]));
    assert false;
  exception when raise_exception then null; end;
  begin
    perform receber_remessa(parceiro,'11999',local_id,jsonb_build_array(volumes[1],volumes[2],gen_random_uuid()));
    assert false;
  exception when raise_exception then assert sqlerrm like 'Confira a etiqueta 3%'; end;
  assert (select cardinality(recebidos)=0 and etapa='transito' from venda_ponto where id=v.id);
  assert not exists(select from aviso_ponto where venda=v.id);
  -- Reverte apenas o sucesso da remessa para também testar a entrega em dois momentos.
  begin
    assert receber_remessa(parceiro,'11999',local_id,to_jsonb(volumes))=2;
    assert (select etapa='pronto' and cardinality(recebidos)=2 from venda_ponto where id=v.id);
    assert (select count(*)=1 from aviso_ponto where venda=v.id);
    raise sqlstate 'UZ001';
  exception when sqlstate 'UZ001' then null; end;
  perform operar_ponto('entrada',parceiro,'11999',false,d||jsonb_build_object('etiqueta',volumes[1]));
  assert not exists(select from aviso_ponto where venda=v.id);
  begin
    perform receber_remessa(parceiro,'11999',local_id,to_jsonb(volumes)); assert false;
  exception when raise_exception then assert sqlerrm like 'Confira a etiqueta 1%'; end;
  assert receber_remessa(parceiro,'11999',local_id,jsonb_build_array(volumes[2]))=1;
  assert (select count(*)=1 from aviso_ponto where venda=v.id);
  assert localizar_no_ponto(outra,'5511888888888',local_id,v.retirada) is null;
  assert localizar_no_ponto(parceiro,'11999',local_id,v.retirada)->>'volumes'='2';
  begin
    perform operar_ponto('entregar',parceiro,'11999',false,d||jsonb_build_object('codigo',v.retirada));
    assert false;
  exception when raise_exception then null; end;
  perform operar_ponto('entregar',parceiro,'11999',false,d||jsonb_build_object('codigo',v.retirada,'etiquetas',volumes));
  assert (select etapa='entregue' and comissao=800 from venda_ponto where id=v.id);

  -- Casa: impedimento, recuperação pela gestão e reentrega com protocolo novo.
  d:=base||jsonb_build_object('canal','casa','venda',gen_random_uuid(),
    'janela',opcoes_operacao('casa',null)#>>'{janelas,0,id}');
  perform criar_pedido_operacao(familia_id,fone,d,endereco);
  perform operar_ponto('pagar',admin_id,'',true,d||'{"quantidade":1}');
  perform operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":10}');
  select * into strict v from venda_ponto where id=(d->>'venda')::uuid;
  perform operar_expedicao(admin_id,'admin',jsonb_build_object('acao','devolver','lote',v.lote));
  perform operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":10}');
  select * into strict w from venda_ponto where id=v.id;
  assert w.lote<>v.lote;
  dados:=jsonb_build_object('venda',v.id,'lote',w.lote,'acao','impedimento','motivo','avaria');
  perform operar_expedicao(pessoa,'producao',dados);
  perform operar_expedicao(admin_id,'admin',dados||'{"acao":"reabrir"}');
  perform operar_expedicao(pessoa,'producao','{"acao":"assumir","quantidade":10}');
  select * into strict v from venda_ponto where id=(d->>'venda')::uuid;
  dados:=jsonb_build_object('venda',v.id,'lote',v.lote,'etiquetas',v.etiquetas,'acao','separar','contagem','{"ensaio:6":2}'::jsonb);
  perform operar_expedicao(pessoa,'producao',dados);
  assert painel_operacao(pessoa,'producao','expedicao',1)#>>'{pedidos,0,endereco,cep}'='13200000';
  perform operar_expedicao(pessoa,'producao',dados||'{"acao":"despachar","transporte":"Frota","rastreio":"R01"}');
  perform operar_expedicao(pessoa,'producao',dados||'{"acao":"falhou","motivo":"ausente","rastreio":"R01"}');
  perform operar_expedicao(admin_id,'admin',dados||'{"acao":"reabrir"}');
  perform operar_expedicao(pessoa,'producao',dados||'{"acao":"despachar","transporte":"Frota","rastreio":"R02"}');
  begin
    perform operar_expedicao(pessoa,'producao',dados||'{"acao":"entregar_casa","comprovado":"sim","rastreio":"R01"}');
    assert false;
  exception when raise_exception then null; end;
  perform operar_expedicao(pessoa,'producao',dados||'{"acao":"entregar_casa","comprovado":"sim","rastreio":"R02"}');
  assert (select estado='entregue' and comissao=0 from venda_ponto where id=v.id);
  assert not exists(select from aviso_ponto where venda=v.id);
  assert (select saldo=24 and reservado=0 from saldo_central where sku='ensaio:6');
  assert painel_operacao(admin_id,'admin','fila',1)#>>'{resumo,entregues}'='3';
end $$;
rollback;

-- Uma rota nunca pode baixar parcialmente pedidos de outro bairro, de outra
-- janela, sem etiqueta ou já despachados por outra pessoa.
begin;
set local role service_role;
do $$
declare
  chefe uuid:=gen_random_uuid(); operador uuid:=gen_random_uuid(); v public.venda_ponto;
  endereco jsonb:='{"cep":"13200000","destinatario":"Teste","logradouro":"Rua Teste","numero":"1","bairro":"Centro","cidade":"Jundiaí","uf":"SP"}';
  dados jsonb; x int; grupo jsonb:='[]'; saida jsonb; painel jsonb; id_pedido uuid; itens jsonb;
begin
  assert not has_function_privilege('anon','public.despachar_rota(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.localizar_no_ponto(uuid,text,uuid,text)','execute');
  perform operar_ponto('estoque',chefe,'',true,'{"sku":"blusa:8","anterior":0,"quantidade":30}');
  perform operar_ponto('abrir_estoque',chefe,'',true,'{}');
  for x in 1..28 loop
    id_pedido:=gen_random_uuid();
    dados:=jsonb_build_object('venda',id_pedido,'itens','[{"sku":"blusa:8","qty":1}]'::jsonb,
      'escola','Escola','aluno','Teste','canal','casa','total',9715);
    perform criar_pedido_operacao(gen_random_uuid(),'5500900000000',dados,
      case when x=3 then endereco||'{"bairro":"Vila de teste"}' else endereco end);
    if x<=3 then
      perform operar_ponto('pagar',chefe,'',true,dados||'{"quantidade":1}');
      perform operar_expedicao(operador,'producao','{"acao":"assumir","quantidade":1}');
      select * into strict v from venda_ponto where id=id_pedido;
      perform operar_expedicao(operador,'producao',jsonb_build_object('acao','separar','venda',v.id,'lote',v.lote,
        'contagem','{"blusa:8":1}'::jsonb,'etiquetas',v.etiquetas));
      grupo:=grupo||jsonb_build_array(jsonb_build_object('venda',v.id,'etiquetas',v.etiquetas));
    end if;
  end loop;
  painel:=pedidos_gestao('todos',null,1);
  assert painel->>'total'='28' and painel->>'aguardando'='25' and jsonb_array_length(painel->'vendas')=25;
  assert painel#>'{vendas,0,retirada}' is null;
  assert jsonb_array_length(pedidos_gestao('todos',null,2)->'vendas')=3;
  assert pedidos_gestao('pagamento',id_pedido::text,1)->>'total'='1';
  saida:=jsonb_build_object('pedidos',grupo,'transporte','Exemplo','rastreio','Rota teste');
  begin
    perform despachar_rota(operador,'producao',saida); assert false;
  exception when raise_exception then null; end;
  saida:=jsonb_set(saida,'{pedidos}',grupo-2);
  begin
    perform despachar_rota(operador,'balcao',saida); assert false;
  exception when raise_exception then null; end;
  begin
    perform despachar_rota(operador,'producao',jsonb_set(saida,'{pedidos,1,etiquetas}',grupo#>'{0,etiquetas}'));
    assert false;
  exception when raise_exception then null; end;
  assert (select count(*)=3 from venda_ponto where etapa='expedicao');
  assert despachar_rota(operador,'producao',saida)=2;
  assert (select count(*)=2 from venda_ponto where etapa='transito');
  assert (select count(distinct detalhe->>'viagem')=1 from evento_operacao where acao='rota');
  begin
    perform despachar_rota(operador,'producao',saida); assert false;
  exception when raise_exception then null; end;
end $$;
rollback;
