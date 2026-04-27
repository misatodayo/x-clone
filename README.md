# つぶやき (X-clone)

X（旧Twitter）風のシンプルな投稿サイト。Supabase 認証 + 投稿 + タイムライン。

## 構成

- フロント: Vite + Vanilla JS（依存は `@supabase/supabase-js` のみ）
- バック: Supabase（Auth + Postgres + Row Level Security）
- ホスト: Vercel

## ローカル開発

```sh
npm install
cp .env.example .env.local
# .env.local に Supabase の URL と anon key を記入
npm run dev
```

## 環境変数

| 名前 | 用途 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase プロジェクトの URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase の anon (public) key |

`.env.local` は `.gitignore` 済み。**絶対にコミットしないでください。**

Vercel では「Project Settings → Environment Variables」に同じ名前で設定。

## Supabase スキーマ

```sql
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) <= 280),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)));
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.posts enable row level security;
alter table public.profiles enable row level security;

create policy "posts_select_all"  on public.posts for select using (true);
create policy "posts_insert_self" on public.posts for insert with check (auth.uid() = user_id);
create policy "profiles_select_all"  on public.profiles for select using (true);
create policy "profiles_update_self" on public.profiles for update using (auth.uid() = id);
```
