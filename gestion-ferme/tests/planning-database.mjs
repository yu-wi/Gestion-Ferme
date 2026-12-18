// Test PostgreSQL isolé. Voir supabase/README.md pour l'installation de PGlite hors du dépôt.
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const modulePath = process.env.PGLITE_MODULE_PATH;
if (!modulePath)
  throw new Error(
    'Définissez PGLITE_MODULE_PATH vers @electric-sql/pglite/dist/index.js (installation de test hors dépôt).',
  );
const { PGlite } = await import(pathToFileURL(modulePath).href);
import fs from 'node:fs';
const pg = new PGlite();
try {
  await pg.exec(
    `create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create table app_profiles(user_id uuid,display_name text, username text,role text,is_active boolean);
    create table evenements(id uuid primary key,title text,start timestamp,"end" timestamp,category text);
    create table dashboard_tasks(id uuid primary key default gen_random_uuid(),status text);
    create table sica_delivery_schedule(lot_id uuid unique,delivery_date date);
    create table app_settings(key text,category text,value text);
    insert into evenements(id,title) values(gen_random_uuid(),'Ancien');`,
  );
  for (const f of ['journal-modifications', 'planning-operationnel', 'planning-operationnel'])
    await pg.exec(fs.readFileSync(new URL('../supabase/' + f + '.sql', import.meta.url), 'utf8'));
  await pg.exec(
    `insert into evenements(id,planning_key,planning) values(gen_random_uuid(),'sica-12345678-0000-0000-0000-123456789abc-livraison','{"schedule":"2026-03-01"}');
    update evenements set planning='{"schedule":"2026-03-04","note":"report"}' where planning_key is not null;
    insert into dashboard_tasks(status)values('todo');
    update dashboard_tasks set status='done';
    insert into app_settings(key,category,value) values ('planning_buildings','planning','{}');`,
  );
  assert.equal(
    (await pg.query('select delivery_date::text d from sica_delivery_schedule')).rows[0].d,
    '2026-03-04',
  );
  assert.equal((await pg.query("select planning->>'status' s from dashboard_tasks")).rows[0].s, 'Réalisé');
  assert.equal(
    (await pg.query('select title from evenements where planning is null')).rows[0].title,
    'Ancien',
  );
  assert.equal((await pg.query('select * from audit_events')).rows.length, 7);
  console.log('SQL OK');
} catch (e) {
  console.log(e.message, e.detail);
  process.exitCode = 1;
}
await pg.close();
