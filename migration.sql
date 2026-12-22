create table if not exists workspace(owner text primary key, data jsonb not null, revision int not null default 0);
create table if not exists chunks(owner text,batch text,part int,rows jsonb not null,primary key(owner,batch,part));
create table if not exists jobs(id uuid primary key,owner text not null,work text not null,payload jsonb,status text default 'pending',lease timestamptz,attempt int default 0,reason text,unique(owner,work));
create index if not exists queue on jobs(owner,status);
create table if not exists usage(owner text, id uuid,day date default current_date,provider text,amount numeric,actual numeric,primary key(owner,id));
create table if not exists resume_vectors(owner text, version text, ordinal integer, excerpt text not null, weights jsonb not null, primary key(owner,version,ordinal));

create table if not exists mail_agents(
 owner text not null,
 id uuid not null,
 name text not null,
 model text not null,
 encrypted_key text,
 revision integer not null default 1,
 primary key(owner,id)
);
create unique index if not exists agent_names on mail_agents(owner,lower(name));
create table if not exists agent_admin(
 owner text primary key,
 password_hash text not null
);


-- Register the original Windows credential by reference. Its secret stays under DPAPI.
with legacy as (
  insert into mail_agents(owner,id,name,model)
  select owner,gen_random_uuid(),'Personal',data->'profile'->>'routerModel'
  from workspace where owner='local-private' and data->'profile'->>'routerModel' is not null
  and not exists(select 1 from mail_agents where owner='local-private')
  returning owner,id
)
update workspace w set data=jsonb_set(data #- '{profile,routerModel}','{profile,agentId}',to_jsonb(legacy.id::text)),revision=revision+1
from legacy where w.owner=legacy.owner;

alter table mail_agents add column if not exists retry_after timestamptz;
