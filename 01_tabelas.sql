-- Controle de gastos: tabelas e seguranca
-- Rode no Supabase: SQL Editor > New query > colar > Run

create table if not exists public.gastos (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null unique,              -- criado no app; evita duplicar no reenvio
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  texto_original text not null,                     -- frase digitada, ex: "30 mercado"
  valor          numeric(12,2),                     -- preenchido pelo app ou pelo Kiro
  categoria      text,
  descricao      text,
  data_gasto     date,
  estado         text not null default 'bruto'
                 check (estado in ('bruto','pronto','erro')),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create index if not exists gastos_user_data_idx on public.gastos (user_id, data_gasto);
create index if not exists gastos_estado_idx    on public.gastos (user_id, estado);

-- Seguranca: cada pessoa so ve e mexe nos proprios gastos
alter table public.gastos enable row level security;

drop policy if exists gastos_select on public.gastos;
drop policy if exists gastos_insert on public.gastos;
drop policy if exists gastos_update on public.gastos;
drop policy if exists gastos_delete on public.gastos;

create policy gastos_select on public.gastos for select to authenticated using (user_id = auth.uid());
create policy gastos_insert on public.gastos for insert to authenticated with check (user_id = auth.uid());
create policy gastos_update on public.gastos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy gastos_delete on public.gastos for delete to authenticated using (user_id = auth.uid());

-- Permissao de API (so para quem fez login; anonimo nao tem nada)
grant select, insert, update, delete on public.gastos to authenticated;

-- Atualiza a data de alteracao sozinho
create or replace function public.set_atualizado_em() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em = now();
  return new;
end $$;

drop trigger if exists gastos_atualizado on public.gastos;
create trigger gastos_atualizado before update on public.gastos
for each row execute function public.set_atualizado_em();

-- Relatorio: total por mes e categoria (so gastos prontos)
create or replace view public.gastos_por_mes with (security_invoker = true) as
select date_trunc('month', data_gasto)::date as mes,
       categoria,
       sum(valor) as total,
       count(*)   as qtd
from public.gastos
where estado = 'pronto'
group by 1, 2;

grant select on public.gastos_por_mes to authenticated;
