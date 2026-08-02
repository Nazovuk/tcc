create table if not exists public.ai_provider_credentials (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('gemini', 'openai')),
  encrypted_api_key text not null,
  encryption_iv text not null,
  encryption_tag text not null,
  model text not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, provider)
);

alter table public.ai_provider_credentials enable row level security;
revoke all privileges on table public.ai_provider_credentials from anon, authenticated;

drop trigger if exists ai_provider_credentials_updated_at on public.ai_provider_credentials;
create or replace function public.set_ai_provider_credentials_updated_at() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;
create trigger ai_provider_credentials_updated_at
before update on public.ai_provider_credentials
for each row execute function public.set_ai_provider_credentials_updated_at();
