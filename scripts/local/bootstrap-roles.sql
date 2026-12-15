-- LOCAL DEVELOPMENT / TEST ONLY.
-- Recreates the roles and default grants that a hosted Supabase project already has,
-- so migrations and access-control tests behave here as they will on Supabase.
-- Note the hosted default: new tables in `public` are granted to anon/authenticated.
-- Our migrations must therefore revoke explicitly; the tests prove they do.
\set ON_ERROR_STOP on
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password :'authenticator_pw';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login createrole noinherit password :'auth_admin_pw';
grant supabase_auth_admin to postgres;
