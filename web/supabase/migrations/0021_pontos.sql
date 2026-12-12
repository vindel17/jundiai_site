-- Acesso apenas no servidor. A sessão verificada fornece o uid e o perfil.
create table public.ponto (
 id uuid primary key default gen_random_uuid(),
 dono uuid not null unique, telefone text not null,
 nome text not null, bairro text not null, endereco text not null, horario text not null,
 amostras text not null default '',
 estado text not null default 'cadastro' check (estado in ('cadastro','ativo','saida','inativo')),
 criado timestamptz not null default now()
);

create table public.saldo_central (
 sku text primary key, saldo int not null check(saldo >= 0)
);

create table public.venda_ponto (
 id uuid primary key, ponto uuid not null references public.ponto,
 familia uuid not null, telefone text not null, aluno text not null, escola text not null,
 itens jsonb not null, total int not null check(total > 0), indicada boolean not null,
 estado text not null default 'pagamento' check(estado in ('pagamento','rota','disponivel','entregue','cancelado')),
 criado timestamptz not null default now(), pago timestamptz, entregue timestamptz,
 pacotes uuid[] not null default '{}', recebidos uuid[] not null default '{}',
 retirada text not null default upper(left(replace(gen_random_uuid()::text,'-',''),10)) unique,
 comissao int generated always as
 (case when estado <> 'entregue' then 0 when indicada then round(total * 0.05)::int else 400 * cardinality(pacotes) end) stored
);
create index on public.venda_ponto(ponto,estado);
create index on public.venda_ponto(familia,criado);

create table public.troca_ponto (
 id uuid primary key default gen_random_uuid(), venda uuid not null references public.venda_ponto,
 ponto uuid not null references public.ponto, familia uuid not null, descricao text not null,
 codigo text not null default upper(left(replace(gen_random_uuid()::text,'-',''),10)) unique,
 estado text not null default 'solicitada' check(estado in ('solicitada','recebida','concluida','cancelada')),
 criado timestamptz not null default now()
);
create unique index troca_aberta on public.troca_ponto(venda) where estado in ('solicitada','recebida');

create table public.aviso_ponto (
 id uuid primary key default gen_random_uuid(), telefone text not null,
 sku text, venda uuid unique references public.venda_ponto,
 parametros text[] not null, criado timestamptz not null default now(),
 tentativa timestamptz, enviado timestamptz,
 check ((sku is null) <> (venda is null))
);
create unique index espera_unica on public.aviso_ponto(telefone,sku) where enviado is null;

alter table public.ponto enable row level security;
alter table public.saldo_central enable row level security;
alter table public.venda_ponto enable row level security;
alter table public.troca_ponto enable row level security;
alter table public.aviso_ponto enable row level security;
revoke all on public.ponto,public.saldo_central,public.venda_ponto,public.troca_ponto,public.aviso_ponto from public,anon,authenticated;
grant select,insert,update on public.ponto,public.saldo_central,public.venda_ponto,public.troca_ponto,public.aviso_ponto to service_role;

-- A trava do ponto serializa saída, venda, recebimento e troca.
create function public.operar_ponto(acao text, uid_atual uuid, fone text, gestor boolean, dados jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare
 p ponto;
 v venda_ponto;
 linha jsonb;
 alvo uuid := (dados->>'ponto')::uuid;
 venda_id uuid := (dados->>'venda')::uuid;
 etiqueta uuid := (dados->>'etiqueta')::uuid;
 n int := (dados->>'quantidade')::int;
begin
 if acao='cadastro' then
  insert into ponto(dono,telefone,nome,bairro,endereco,horario)
  values(uid_atual,fone,dados->>'nome',dados->>'bairro',dados->>'endereco',dados->>'horario')
  on conflict(dono) do update set nome=excluded.nome,bairro=excluded.bairro,endereco=excluded.endereco,
   horario=excluded.horario,telefone=excluded.telefone,estado='cadastro',amostras='' where ponto.estado='inativo';
  if found then return; end if;
 elsif gestor and acao='estoque' then
  insert into saldo_central values(dados->>'sku',n)
  on conflict(sku) do update set saldo=excluded.saldo where saldo_central.saldo=(dados->>'anterior')::int;
  if not found then raise exception 'Saldo alterado. Atualize a página.'; end if;
  return;
 elsif acao='aviso' then
  if exists(select from saldo_central where sku=dados->>'sku' and saldo>0) then
   raise exception 'Peça disponível. Atualize a página.';
  end if;
  insert into aviso_ponto(telefone,sku,parametros) values(fone,dados->>'sku',array[dados->>'peca',dados->>'tamanho']) on conflict do nothing;
  return;
 end if;

 select * into strict p from ponto where id=alvo for update;
 if acao='sair' and p.dono=uid_atual and p.estado in ('ativo','cadastro') then
  update ponto set estado=case when exists(select from venda_ponto where ponto=alvo and estado not in ('entregue','cancelado'))
   or exists(select from troca_ponto where ponto=alvo and estado in ('solicitada','recebida'))
   then 'saida' else 'inativo' end where id=alvo;
  return;
 elsif gestor and acao='ativar' and p.estado in ('cadastro','ativo') then
  update ponto set estado='ativo',amostras=dados->>'amostras' where id=alvo;
  return;
 elsif gestor and acao='encerrar' and p.estado='saida'
  and not exists(select from venda_ponto where ponto=alvo and estado not in ('entregue','cancelado'))
  and not exists(select from troca_ponto where ponto=alvo and estado in ('solicitada','recebida')) then
  update ponto set estado='inativo' where id=alvo;
  return;
 elsif acao='pedido' and p.estado='ativo' then
  for linha in select * from jsonb_array_elements(dados->'itens') loop
   if not exists(select from saldo_central where sku=linha->>'sku' and saldo >= (linha->>'qty')::int) then
    raise exception 'Saldo insuficiente. Confira as peças e quantidades.';
   end if;
  end loop;
  insert into venda_ponto(id,ponto,familia,telefone,aluno,escola,itens,total,indicada)
  values(venda_id,alvo,uid_atual,fone,dados->>'aluno',dados->>'escola',dados->'itens',(dados->>'total')::int,
   (dados->>'indicada')::boolean and p.dono<>uid_atual);
  return;
 elsif acao='trocar' and p.estado='ativo' and exists(select from venda_ponto where id=venda_id and familia=uid_atual and estado='entregue') then
  insert into troca_ponto(venda,ponto,familia,descricao) values(venda_id,alvo,uid_atual,dados->>'descricao');
  return;
 elsif acao='receberTroca' and p.dono=uid_atual then
  update troca_ponto set estado='recebida' where venda=venda_id and ponto=alvo and codigo=dados->>'codigo' and estado='solicitada';
 elsif acao='concluir' and gestor then
  update troca_ponto set estado='concluida' where ponto=alvo and venda=venda_id and estado='recebida';
 elsif acao='desistir' and (gestor or exists(select from venda_ponto where id=venda_id and familia=uid_atual)) then
  update troca_ponto set estado='cancelada' where ponto=alvo and venda=venda_id and estado='solicitada';
 elsif acao='cancelar' then
  update venda_ponto set estado='cancelado' where id=venda_id and ponto=alvo and estado='pagamento' and (gestor or familia=uid_atual);
 elsif acao='pagar' and gestor and n between 1 and 100 then
  select * into strict v from venda_ponto where id=venda_id and ponto=alvo and estado='pagamento' for update;
  for linha in select * from jsonb_array_elements(v.itens) order by 1 loop
   update saldo_central set saldo=saldo-(linha->>'qty')::int where sku=linha->>'sku' and saldo >= (linha->>'qty')::int;
   if not found then raise exception 'Estoque insuficiente para confirmar o pagamento.'; end if;
  end loop;
  update venda_ponto set estado='rota',pago=now(),pacotes=array(select gen_random_uuid() from generate_series(1,n)) where id=venda_id;
 elsif acao='entrada' and p.dono=uid_atual then
  update venda_ponto set recebidos=array_append(recebidos,etiqueta),
   estado=case when cardinality(recebidos)+1=cardinality(pacotes) then 'disponivel' else 'rota' end
   where ponto=alvo and estado='rota' and etiqueta=any(pacotes) and not etiqueta=any(recebidos) returning * into v;
  if not found then raise exception 'QR inválido para este ponto ou já registrado.'; end if;
  if v.estado='disponivel' then
   insert into aviso_ponto(telefone,venda,parametros) values(v.telefone,v.id,array[left(v.id::text,8),p.nome,p.endereco,p.horario,v.retirada]);
  end if;
  return;
 elsif acao='entregar' and p.dono=uid_atual then
  update venda_ponto set estado='entregue',entregue=now() where id=venda_id and ponto=alvo and retirada=dados->>'codigo' and estado='disponivel';
 else
  raise exception 'Operação indisponível para este ponto.';
 end if;
 if not found then raise exception 'Confira o código e a situação do pedido.'; end if;
end $$;

create function public.obter_avisos_ponto() returns setof public.aviso_ponto
language sql set search_path=public,pg_temp as $$
 update aviso_ponto set tentativa=now() where id in (
  select a.id from aviso_ponto a where a.enviado is null
  and (a.tentativa is null or a.tentativa < now()-interval '5 minutes')
  and (a.venda is not null and exists(select from venda_ponto v where v.id=a.venda and v.estado='disponivel')
   or exists(select from saldo_central s where s.sku=a.sku and s.saldo>0))
  order by a.tentativa nulls first,(a.venda is null),a.criado limit 15 for update skip locked
 ) returning *;
$$;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb),public.obter_avisos_ponto() from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb),public.obter_avisos_ponto() to service_role;
