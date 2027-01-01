-- Run after partner.sql. Use confirmed email accounts.
begin;
create schema if not exists cut_private;
revoke all on schema cut_private from public, anon, authenticated;
create table cut_private.invitations (
  sender uuid primary key references auth.users(id) on delete cascade,
  recipient text not null,
  code text not null,
  expires timestamptz not null,
  attempts int not null default 0
);
revoke all on cut_private.invitations from public, anon, authenticated;

create function public.invite_partner(recipient_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  address text := lower(trim(recipient_email));
  pin text;
begin
  if me is null or not exists(select 1 from auth.users where id=me and email_confirmed_at is not null
    and lower(email) <> address) or length(address)>254 or position('@' in address)<2 then
    raise exception 'Check the account and partner email.';
  end if;
  lock table public.partner_pairs in share row exclusive mode;
  if exists(select 1 from public.partner_pairs where me in (first_user,second_user)) then
    raise exception 'Already paired.';
  end if;
  pin := lpad(((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 1000000))::text,6,'0');
  insert into cut_private.invitations(sender,recipient,code,expires)
    values(me,address,pin,now()+interval '10 minutes')
    on conflict(sender) do update set recipient=excluded.recipient, code=excluded.code, expires=excluded.expires, attempts=0;
  return pin;
end;
$$;

create function public.accept_partner(inviter_email text, invitation_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  address text;
  invitation cut_private.invitations%rowtype;
begin
  select lower(email) into address from auth.users where id=me and email_confirmed_at is not null;
  if address is null then return false; end if;
  lock table public.partner_pairs in share row exclusive mode;
  select i.* into invitation from cut_private.invitations i join auth.users u on i.sender=u.id
    where lower(u.email)=lower(trim(inviter_email)) and u.email_confirmed_at is not null
    and i.sender<>me and i.recipient=address and i.expires>now() and i.attempts<5 for update of i;
  if not found then return false; end if;
  if invitation.code is distinct from invitation_code then
    update cut_private.invitations set attempts=attempts+1 where sender=invitation.sender;
    return false;
  end if;
  if exists(select 1 from public.partner_pairs where me in (first_user,second_user)
    or invitation.sender in (first_user,second_user)) then return false; end if;
  insert into public.partner_pairs(first_user,second_user) values(invitation.sender,me);
  delete from cut_private.invitations where sender in (me,invitation.sender);
  return true;
end;
$$;
revoke all on function public.invite_partner(text), public.accept_partner(text,text) from public, anon;
grant execute on function public.invite_partner(text), public.accept_partner(text,text) to authenticated;
commit;
