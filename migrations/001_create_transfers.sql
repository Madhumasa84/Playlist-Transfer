create table if not exists transfers (
  id text primary key,
  created_at timestamptz not null default now(),
  payload jsonb not null
);

create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
