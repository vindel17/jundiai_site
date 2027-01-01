begin;
do $$
declare r record; d date='2027-01-01'; h text=repeat('a',32);
begin
  if has_table_privilege('authenticated','public.procura_peca','select') or
     has_function_privilege('anon','public.resumo_procura(date,date,text)','execute') or
     has_function_privilege('authenticated','public.registrar_procura(date,text,text,jsonb)','execute') then
     raise exception 'Coleta acessível sem equipe'; end if;
  perform registrar_procura(d,h,'site','[{"sku":"calca:16","qtd":1,"falta":1}]');
  perform registrar_procura(d,h,'site','[{"sku":"calca:16","qtd":3,"falta":2}]');
  perform registrar_procura(d,h,'whatsapp','[{"sku":"calca:16","qtd":3,"falta":0}]');
  perform registrar_procura(d+1,h,'site','[{"sku":"calca:16","qtd":3,"falta":null}]');
  perform registrar_procura(d,repeat('b',32),'pdv','[{"sku":"calca:16","qtd":3,"falta":2}]');
  select * into strict r from resumo_procura(d,d+1) where sku='calca:16';
  assert (r.consultas,r.pecas,r.faltaram,r.zerado,r.parcial,r.desconhecido)=(3,9,4,1,1,1);
  select * into strict r from resumo_procura(d,d,'site') where sku='calca:16';
  assert (r.consultas,r.pecas,r.faltaram,r.zerado)=(1,3,2,1);
  begin
    perform registrar_procura(d,h,'site','[{"sku":"calca:18","qtd":3,"falta":1}]');
    raise exception 'Tamanho fora da grade aceito';
  exception when check_violation then null; end;
end $$;
rollback;
