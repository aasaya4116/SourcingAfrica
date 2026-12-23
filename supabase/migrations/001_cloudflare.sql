-- Run once in the correct Supabase project before deploying the Cloudflare Worker.
-- The Worker uses the service-role key; browser clients never query these tables directly.

create table if not exists public.briefings (
  id bigserial primary key,
  title text not null,
  payload_json text not null,
  article_ids_json text not null default '[]',
  generated_at timestamptz not null default now()
);

create index if not exists idx_briefings_generated
  on public.briefings (generated_at desc);

create table if not exists public.push_subscriptions (
  id bigserial primary key,
  user_id text not null,
  endpoint text unique not null,
  subscription_json text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_user
  on public.push_subscriptions (user_id);

alter table public.articles enable row level security;
alter table public.meta enable row level security;
alter table public.briefings enable row level security;
alter table public.push_subscriptions enable row level security;
