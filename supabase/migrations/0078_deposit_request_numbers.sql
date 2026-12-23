-- Each house starts its deposit numbering at 1. Existing requests receive
-- permanent numbers in chronological order, with a stable tie-breaker.
alter table public.deposit_requests add column request_number bigint;
with numbered as (
  select id, row_number() over (partition by casino_id order by created_at, id) as request_number
  from public.deposit_requests
)
update public.deposit_requests d
set request_number = n.request_number
from numbered n where d.id = n.id;

alter table public.deposit_requests
  alter column request_number set not null,
  add constraint deposit_request_number_positive check (request_number > 0),
  add constraint deposit_request_number_house_unique unique (casino_id, request_number);

create table public.house_deposit_number_counters (
  casino_id uuid primary key references public.casinos(id),
  last_number bigint not null check (last_number > 0)
);
alter table public.house_deposit_number_counters enable row level security;
revoke all on public.house_deposit_number_counters from public, anon, authenticated, service_role;

insert into public.house_deposit_number_counters(casino_id, last_number)
select casino_id, max(request_number) from public.deposit_requests group by casino_id;

create function public.assign_deposit_request_number()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.casino_id is distinct from old.casino_id or new.request_number is distinct from old.request_number then
      raise exception 'El número de carga no se puede modificar';
    end if;
    return new;
  end if;
  -- An idempotent retry of an existing request retains its number.
  select d.request_number into new.request_number
  from public.deposit_requests d where d.id = new.id and d.casino_id = new.casino_id;
  if found then return new; end if;

  insert into public.house_deposit_number_counters as c(casino_id,last_number)
    values(new.casino_id,1)
    on conflict(casino_id) do update set last_number=c.last_number+1
    returning last_number into new.request_number;
  return new;
end;
$$;
revoke all on function public.assign_deposit_request_number() from public, anon, authenticated, service_role;
create trigger assign_deposit_request_number before insert or update of request_number,casino_id
  on public.deposit_requests for each row execute function public.assign_deposit_request_number();
