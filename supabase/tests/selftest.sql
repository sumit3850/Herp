-- ═══════════════════════════════════════════════════════════════════════════
-- HerpWatch — end-to-end database self-test
--
-- Paste into Supabase → SQL Editor → Run (after setup.sql). It shows one row per
-- check with ok = true/false.
--
-- It creates temporary test accounts (field user, reviewer, admin, blocked user),
-- acts as each of them, as a signed-out visitor and as the payment server, through
-- every flow the apps use — and then ROLLS EVERYTHING BACK. Nothing it creates is
-- kept; your real data is never modified.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.hw_selftest()
returns table(area text, test text, ok boolean, detail text)
language plpgsql as $$
declare
  r jsonb := '[]';
  n2 int;
  F  uuid := '00000000-0000-4000-8000-00000000f001';  -- field user
  RV uuid := '00000000-0000-4000-8000-00000000f002';  -- reviewer
  AD uuid := '00000000-0000-4000-8000-00000000f003';  -- admin
  BL uuid := '00000000-0000-4000-8000-00000000f004';  -- blocked
  DU uuid := '00000000-0000-4000-8000-00000000f005';  -- same username as F
  T1 uuid := '00000000-0000-4000-8000-0000000a0001';  -- field user's checklist
  T2 uuid := '00000000-0000-4000-8000-0000000a0002';  -- admin's checklist
  S1 uuid := '00000000-0000-4000-8000-0000000b0001';
  RS uuid := '00000000-0000-4000-8000-0000000c0001';
  g_pack text; g_region text; other_sp text; sens_sp text; any_sp text; extra_sp text;
  n bigint; v text; b boolean; j jsonb;
  T11 uuid := '00000000-0000-4000-8000-0000000a0011';  -- field user's road survey checklist (v11)
  vu_sp text; ok_sp text; n3 bigint;   -- v12
  R2 uuid := '00000000-0000-4000-8000-00000000f006';  -- (v13) second reviewer
  OB uuid := '00000000-0000-4000-8000-00000000f007';  -- (v13) plain observer
  M1 uuid := '00000000-0000-4000-8000-000000130001'; M2 uuid := '00000000-0000-4000-8000-000000130002'; M3 uuid := '00000000-0000-4000-8000-000000130003';
  ph_sp text; other_reg text;
  T14 uuid := '00000000-0000-4000-8000-000000140001'; c14 uuid;   -- (v14) shared checklist
  claims_anon constant text := '{"role":"anon"}';
begin
  begin  -- everything below is undone by the exception at the end
    -- ── fixtures (as the database owner) ────────────────────────────────────
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    select c.region_code, s.pack_id into g_region, g_pack
      from public.checklist c join public.species s on s.id = c.species_id
      where c.region_code like '%-%' group by 1, 2 order by count(*) desc limit 1;
    -- (v12) the two fixture species need a single reviewer: not sensitive, not CR/EN/VU
    select id into other_sp from public.species where pack_id <> g_pack and not sensitive and iucn not in ('CR','EN','VU') limit 1;
    select id into sens_sp from public.species where sensitive limit 1;
    select id into any_sp from public.species where not sensitive and iucn not in ('CR','EN','VU') limit 1;
    select s.id into extra_sp from public.species s where not exists (select 1 from public.checklist c where c.region_code = g_region and c.species_id = s.id) limit 1;
    r := r || jsonb_build_object('a','0 setup','t','catalogue present (species, checklist, a region+pack to test with)','ok', any_sp is not null and g_region is not null,'d', format('testing with %s pack in %s', g_pack, g_region));

    insert into auth.users (id, email, raw_user_meta_data, aud, role) values
      (F,  'hwtest.field@example.invalid',  jsonb_build_object('username','hwtest_field','full_name','Test Field','home_region', g_region), 'authenticated','authenticated'),
      (RV, 'hwtest.review@example.invalid', '{"username":"hwtest_rev"}', 'authenticated','authenticated'),
      (AD, 'hwtest.admin@example.invalid',  '{"username":"hwtest_admin"}', 'authenticated','authenticated'),
      (BL, 'hwtest.block@example.invalid',  '{"username":"hwtest_block"}', 'authenticated','authenticated'),
      (DU, 'hwtest.dup@example.invalid',    '{"username":"hwtest_field"}', 'authenticated','authenticated');

    select count(*) into n from public.profiles where id in (F, RV, AD, BL, DU);
    r := r || jsonb_build_object('a','1 accounts','t','sign-up creates a profile for every account','ok', n = 5,'d', n || ' of 5');
    select username into v from public.profiles where id = DU;
    r := r || jsonb_build_object('a','1 accounts','t','taken username never blocks sign-up','ok', v is not null and v <> 'hwtest_field','d', 'second "hwtest_field" became ' || coalesce(v, 'NULL'));
    select home_region into v from public.profiles where id = F;
    r := r || jsonb_build_object('a','1 accounts','t','home state saved from sign-up','ok', v = g_region,'d', coalesce(v, 'NULL'));
    select email into v from public.profiles where id = F;
    r := r || jsonb_build_object('a','1 accounts','t','profile stores the login e-mail (one account for app + dashboard)','ok', v = 'hwtest.field@example.invalid','d', coalesce(v, 'NULL'));

    update public.profiles set role = 'reviewer' where id = RV;
    -- the test admin is made platform owner for the duration of the test (rolled back afterwards)
    delete from public.platform_owner; insert into public.platform_owner (user_id) values (AD);
    update public.profiles set role = 'reviewer' where role = 'admin' and id <> AD;
    update public.profiles set role = 'admin' where id = AD;
    update public.profiles set status = 'blocked' where id = BL;
    select count(*) into n from public.audit_log where tbl = 'profiles' and row_key in (RV::text, AD::text, BL::text);
    r := r || jsonb_build_object('a','1 accounts','t','role/status changes are written to the audit log','ok', n >= 3,'d', n || ' entries');

    insert into public.trips (id, user_id, region_code, protocol, started_at) values (T2, AD, g_region, 'stationary', now() - interval '1 day');

    -- ── signed-out visitor ───────────────────────────────────────────────────
    perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    select count(*) into n from public.species_index;  r := r || jsonb_build_object('a','2 visitor','t','free species index is readable','ok', n > 0,'d', n || ' species');
    select count(*) into n from public.species;        r := r || jsonb_build_object('a','2 visitor','t','paid field-guide content is hidden','ok', n = 0,'d', n || ' rows visible');
    select count(*) into n from public.checklist;      r := r || jsonb_build_object('a','2 visitor','t','core checklists are readable','ok', n > 0,'d', n || ' entries');
    select count(*) into n from public.profiles;       r := r || jsonb_build_object('a','2 visitor','t','no user profiles are visible','ok', n = 0,'d', n || ' rows');
    select (public.public_stats() ? 'totals') into b;   r := r || jsonb_build_object('a','2 visitor','t','website report statistics work','ok', b,'d', '');
    begin
      insert into public.trips (id, user_id, started_at) values (gen_random_uuid(), F, now());
      r := r || jsonb_build_object('a','2 visitor','t','cannot submit records without signing in','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','2 visitor','t','cannot submit records without signing in','ok', true,'d', sqlerrm); end;
    insert into public.feedback (name, r_overall, comment, page) values ('hwtest visitor', 5, 'great app', 'selftest');
    r := r || jsonb_build_object('a','2 visitor','t','can send feedback without an account','ok', true,'d', '');
    select count(*) into n from public.feedback;
    r := r || jsonb_build_object('a','2 visitor','t','cannot read anyone''s feedback','ok', n = 0,'d', n || ' visible');
    begin
      insert into public.feedback (name, r_overall) values ('x', 9);
      r := r || jsonb_build_object('a','2 visitor','t','invalid ratings are rejected','ok', false,'d', 'rating 9 accepted');
    exception when others then r := r || jsonb_build_object('a','2 visitor','t','invalid ratings are rejected','ok', true,'d', sqlerrm); end;
    reset role;

    -- ── field user ───────────────────────────────────────────────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    select count(*) into n from public.profiles;
    r := r || jsonb_build_object('a','3 field user','t','sees only their own profile','ok', n = 1,'d', n || ' visible');
    begin
      update public.profiles set role = 'admin' where id = F;
      r := r || jsonb_build_object('a','3 field user','t','cannot make themselves admin','ok', false,'d', 'role changed');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot make themselves admin','ok', true,'d', sqlerrm); end;
    update public.profiles set full_name = 'Test Field Renamed' where id = F;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('a','3 field user','t','can edit their own name','ok', n = 1,'d', '');

    insert into public.trips (id, user_id, region_code, protocol, started_at, ended_at, duration_min, distance_km, observers, complete, track, lat, lng)
    values (T1, F, g_region, 'traveling', now() - interval '2 hours', now() - interval '1 hour', 60, 2.4, 1, true, '[[11.6,92.7],[11.61,92.71]]', 11.6, 92.7);
    insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code, review_status)
    values (S1, T1, F, any_sp, 2, 11.6012, 92.7034, g_region, 'verified');
    select review_status into v from public.sightings where id = S1;
    r := r || jsonb_build_object('a','3 field user','t','can submit a checklist with sightings','ok', v is not null,'d', '');
    r := r || jsonb_build_object('a','3 field user','t','cannot self-accept: new sightings are always pending','ok', v = 'pending','d', 'stored as ' || coalesce(v, 'NULL'));
    begin
      insert into public.sightings (id, trip_id, user_id, species_id, count, region_code) values (gen_random_uuid(), null, AD, any_sp, 1, g_region);
      r := r || jsonb_build_object('a','3 field user','t','cannot submit records as someone else','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot submit records as someone else','ok', true,'d', sqlerrm); end;
    begin
      insert into public.sightings (id, trip_id, user_id, species_id, count, region_code) values (gen_random_uuid(), T2, F, any_sp, 1, g_region);
      r := r || jsonb_build_object('a','3 field user','t','cannot add records to another person''s checklist','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot add records to another person''s checklist','ok', true,'d', sqlerrm); end;
    begin
      insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code) values (gen_random_uuid(), T1, F, any_sp, 1, 123.4, 92.7, g_region);
      r := r || jsonb_build_object('a','3 field user','t','impossible coordinates are rejected','ok', false,'d', 'lat 123.4 accepted');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','impossible coordinates are rejected','ok', true,'d', sqlerrm); end;
    select count(*) into n from public.trips where user_id = AD;
    r := r || jsonb_build_object('a','3 field user','t','cannot see other people''s checklists','ok', n = 0,'d', n || ' visible');
    select count(*) into n from public.profiles where id <> F;
    r := r || jsonb_build_object('a','3 field user','t','cannot see anyone else''s profile (e-mail, phone, name)','ok', n = 0,'d', n || ' visible');
    select (select count(*) from public.sightings where user_id <> F) + (select count(*) from public.track_points where user_id <> F) + (select count(*) from public.photos where user_id <> F) into n;
    r := r || jsonb_build_object('a','3 field user','t','cannot see anyone else''s observations, GPS tracks or photos','ok', n = 0,'d', n || ' visible');
    begin
      insert into public.trips (id, user_id, started_at) values (gen_random_uuid(), AD, now());
      r := r || jsonb_build_object('a','3 field user','t','cannot save a record under someone else''s name','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot save a record under someone else''s name','ok', true,'d', sqlerrm); end;
    insert into public.roadkill_surveys (id, user_id, region_code, mode, road_name, road_type, started_at, ended_at, distance_km, track)
    values (RS, F, g_region, 'car', 'Test Road', 'highway', now() - interval '3 hours', now() - interval '2 hours', 12.5, '[[11.6,92.7],[11.7,92.75]]');
    insert into public.roadkill_records (id, survey_id, user_id, species_id, pack, count, lat, lng, region_code, condition)
    values (gen_random_uuid(), RS, F, any_sp, g_pack, 1, 11.65, 92.72, g_region, 'fresh');
    select count(*) into n from public.roadkill_records where survey_id = RS;
    r := r || jsonb_build_object('a','3 field user','t','can log a road-kill survey with records','ok', n = 1,'d', '');
    select count(*) into n from public.species_full;
    r := r || jsonb_build_object('a','3 field user','t','no paid content before buying a pack','ok', n = 0,'d', n || ' visible');
    select count(*), count(distinct coalesce(nullif(p.taxon_group, ''), p.pack_id)) into n, n2 from public.species_preview(g_region) p;
    r := r || jsonb_build_object('a','3 field user','t','free preview: first 3 species of each group in a region','ok', n > 0 and n <= 3 * n2,'d', n || ' species in ' || n2 || ' groups');
    begin
      insert into public.entitlements (user_id, pack_id, region_code) values (F, g_pack, 'IN');
      r := r || jsonb_build_object('a','3 field user','t','cannot give themselves a pack','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot give themselves a pack','ok', true,'d', sqlerrm); end;
    begin
      perform public.grant_pack(F, g_pack, 'IN', 365);
      r := r || jsonb_build_object('a','3 field user','t','cannot call the admin grant function','ok', false,'d', 'granted');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot call the admin grant function','ok', true,'d', sqlerrm); end;
    begin
      insert into public.checklist (region_code, species_id) values (g_region, extra_sp);
      r := r || jsonb_build_object('a','3 field user','t','cannot edit core checklists','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot edit core checklists','ok', true,'d', sqlerrm); end;
    begin
      perform public.request_access('admin', '');
      r := r || jsonb_build_object('a','3 field user','t','cannot request the Admin role','ok', false,'d', 'request accepted');
    exception when others then r := r || jsonb_build_object('a','3 field user','t','cannot request the Admin role','ok', true,'d', sqlerrm); end;
    select public.is_admin() into b;
    r := r || jsonb_build_object('a','3 field user','t','is not Admin','ok', not b,'d', '');
    insert into public.track_points (session_id, user_id, t, lat, lng, accuracy_m) values (T1, F, now() - interval '100 minutes', 11.6, 92.7, 8), (T1, F, now() - interval '99 minutes', 11.601, 92.701, 7);
    select count(*) into n from public.track_points where session_id = T1;
    r := r || jsonb_build_object('a','3 field user','t','session GPS track points are stored','ok', n = 2,'d', n || ' points');
    insert into public.photos (id, sighting_id, user_id, url, feature) values (gen_random_uuid(), S1, F, 'https://example.invalid/p.jpg', 'dorsal');
    select count(*) into n from public.photos where sighting_id = S1;
    r := r || jsonb_build_object('a','3 field user','t','photos attach to an observation','ok', n = 1,'d', '');
    insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code, privacy, evidence, observed_at)
    values ('00000000-0000-4000-8000-0000000b0009', null, F, any_sp, 1, 11.62, 92.71, g_region, 'private', 'shed_skin', now() - interval '3 hours');
    r := r || jsonb_build_object('a','3 field user','t','can add an observation without a session (indirect evidence: shed skin)','ok', true,'d', '');
    perform public.request_access('reviewer', 'I run night walks in this state');
    select count(*) into n from public.access_requests where user_id = F and status = 'pending';
    r := r || jsonb_build_object('a','3 field user','t','can request reviewer access','ok', n = 1,'d', '');
    select count(*) into n from public.audit_log;
    r := r || jsonb_build_object('a','3 field user','t','cannot read the audit log','ok', n = 0,'d', n || ' visible');
    reset role;

    -- ── blocked user ─────────────────────────────────────────────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', BL, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', BL::text, true);
    set local role authenticated;
    begin
      insert into public.trips (id, user_id, started_at) values (gen_random_uuid(), BL, now());
      r := r || jsonb_build_object('a','4 blocked user','t','blocked accounts cannot submit','ok', false,'d', 'insert succeeded');
    exception when others then r := r || jsonb_build_object('a','4 blocked user','t','blocked accounts cannot submit','ok', true,'d', sqlerrm); end;
    reset role;

    -- ── admin ────────────────────────────────────────────────────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', AD::text, true);
    set local role authenticated;
    select count(*) into n from public.profiles where id in (F, RV, AD, BL, DU);
    r := r || jsonb_build_object('a','5 admin','t','sees all users','ok', n = 5,'d', n || ' of 5 test users');
    perform public.grant_pack(F, g_pack, g_region, 365);
    r := r || jsonb_build_object('a','5 admin','t','can grant a pack','ok', true,'d', g_pack || ' @ ' || g_region);
    if extra_sp is not null then
      insert into public.checklist (region_code, species_id, status) values (g_region, extra_sp, 'vagrant');
      update public.checklist set status = 'introduced' where region_code = g_region and species_id = extra_sp;
      delete from public.checklist where region_code = g_region and species_id = extra_sp;
      get diagnostics n = row_count;
      r := r || jsonb_build_object('a','5 admin','t','can add, re-status and remove checklist species','ok', n = 1,'d', extra_sp || ' in ' || g_region);
      select count(*) into n from public.audit_log where tbl = 'checklist' and actor = AD and row_key = g_region || ':' || extra_sp;
      r := r || jsonb_build_object('a','5 admin','t','checklist edits are audited (who/what/when)','ok', n = 3,'d', n || ' entries');
    end if;
    update public.species set common_name = common_name where id = any_sp;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('a','5 admin','t','can edit species','ok', n = 1,'d', '');
    select count(*) into n from public.trips where id = T1;
    r := r || jsonb_build_object('a','5 admin','t','sees every submitted checklist','ok', n = 1,'d', '');
    begin
      update public.profiles set role = 'admin' where id = RV;
      r := r || jsonb_build_object('a','5 admin','t','even the Admin cannot create a second Admin','ok', false,'d', 'second admin created');
    exception when others then r := r || jsonb_build_object('a','5 admin','t','even the Admin cannot create a second Admin','ok', true,'d', sqlerrm); end;
    begin
      update public.profiles set status = 'blocked' where id = AD;
      r := r || jsonb_build_object('a','5 admin','t','the owner account cannot be suspended from the app','ok', false,'d', 'suspended');
    exception when others then r := r || jsonb_build_object('a','5 admin','t','the owner account cannot be suspended from the app','ok', true,'d', sqlerrm); end;
    perform public.decide_access((select id from public.access_requests where user_id = F and status = 'pending'), true);
    select role into v from public.profiles where id = F;
    r := r || jsonb_build_object('a','5 admin','t','approving a request grants the role','ok', v = 'reviewer','d', 'field user is now ' || coalesce(v, '?'));
    perform set_config('hw.role_change_ok', '', true);
    update public.profiles set role = 'user' where id = F;   -- back to a plain field user for the next tests
    insert into public.reviewer_submissions (submitted_by, kind, region_code, payload, note) values (AD, 'regional_checklist', g_region, jsonb_build_object('add', jsonb_build_array(jsonb_build_object('species_id', other_sp, 'status', 'vagrant'))), 'test');
    perform public.decide_submission((select id from public.reviewer_submissions where kind = 'regional_checklist' and submitted_by = AD), true, 'ok');
    select status into v from public.checklist where region_code = g_region and species_id = other_sp;
    r := r || jsonb_build_object('a','5 admin','t','approving a regional checklist proposal applies it','ok', v = 'vagrant','d', coalesce(v, 'not applied'));
    select count(*) into n from public.feedback where page = 'selftest';
    r := r || jsonb_build_object('a','5 admin','t','can read feedback','ok', n = 1,'d', n || ' test feedback');
    select count(*) into n from public.audit_log;
    r := r || jsonb_build_object('a','5 admin','t','can read the audit log','ok', n > 0,'d', n || ' entries');
    reset role;

    -- ── field user again: pack unlocked ──────────────────────────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    select count(*), bool_and(pack_id = g_pack) into n, b from public.species_full;
    r := r || jsonb_build_object('a','6 purchase','t','granted pack unlocks exactly that pack in that region','ok', n > 0 and b,'d', n || ' species unlocked');
    select count(*) into n from public.species_full where id = other_sp;
    r := r || jsonb_build_object('a','6 purchase','t','other packs stay locked','ok', n = 0,'d', '');
    reset role;

    -- ── reviewer ─────────────────────────────────────────────────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', RV::text, true);
    set local role authenticated;
    select count(*) into n from public.sightings where id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','sees submissions from every observer','ok', n = 1,'d', '');
    perform public.review_observation(S1, 'verify', null, 'Clear photo of the dorsal pattern');
    select reviewed_by = RV and reviewed_at is not null and review_status = 'verified' into b from public.sightings where id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','verifying stores status, reviewer and date','ok', coalesce(b, false),'d', '');
    perform public.review_observation(S1, 'reidentify', other_sp, 'Scale count fits the other species');
    select species_id = other_sp and original_species_id = any_sp into b from public.sightings where id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','re-identification keeps the observer''s original ID','ok', coalesce(b, false),'d', any_sp || ' → ' || other_sp);
    select count(*) into n from public.observation_reviews where sighting_id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','every review step is kept in the history','ok', n = 2,'d', n || ' history entries');
    begin
      perform public.review_observation(S1, 'reject', null, '');
      r := r || jsonb_build_object('a','7 reviewer','t','rejections must explain why','ok', false,'d', 'empty reason accepted');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','rejections must explain why','ok', true,'d', sqlerrm); end;
    select count(*) into n from public.sightings where id = '00000000-0000-4000-8000-0000000b0009';
    r := r || jsonb_build_object('a','7 reviewer','t','reviewers can see private observations to verify them','ok', n = 1,'d', '');
    begin
      update public.sightings set user_id = RV where id = S1;
      r := r || jsonb_build_object('a','7 reviewer','t','nobody can move a record to another account','ok', false,'d', 'owner changed');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','nobody can move a record to another account','ok', true,'d', sqlerrm); end;
    delete from public.sightings where id = '00000000-0000-4000-8000-0000000b0009';
    get diagnostics n = row_count;
    r := r || jsonb_build_object('a','7 reviewer','t','reviewers cannot delete observers'' records (Admin only)','ok', n = 0,'d', n || ' deleted');
    if extra_sp is not null then
      insert into public.checklist (region_code, species_id, status) values (g_region, extra_sp, 'native') on conflict (region_code, species_id) do update set status = excluded.status;
      r := r || jsonb_build_object('a','7 reviewer','t','can add species to a regional checklist','ok', true,'d', extra_sp);
      delete from public.checklist where region_code = g_region and species_id = extra_sp;
      get diagnostics n = row_count;
      r := r || jsonb_build_object('a','7 reviewer','t','cannot delete checklist entries (Admin only)','ok', n = 0,'d', n || ' rows deleted');
    end if;
    update public.species set distribution = distribution || ' (checked)' where id = any_sp;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('a','7 reviewer','t','can update distribution / conservation notes','ok', n = 1,'d', '');
    begin
      update public.species set scientific_name = 'Wrongus wrongus' where id = any_sp;
      r := r || jsonb_build_object('a','7 reviewer','t','cannot change names/taxonomy directly','ok', false,'d', 'renamed');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','cannot change names/taxonomy directly','ok', true,'d', sqlerrm); end;
    insert into public.reviewer_submissions (submitted_by, kind, species_id, payload, note)
    values (RV, 'species_update', any_sp, '{"changes":{"authority":"(Test, 2026)"}}', 'author citation');
    r := r || jsonb_build_object('a','7 reviewer','t','can propose a taxonomy correction','ok', true,'d', '');
    begin
      perform public.decide_submission((select id from public.reviewer_submissions where submitted_by = RV limit 1), true, '');
      r := r || jsonb_build_object('a','7 reviewer','t','cannot approve their own proposals','ok', false,'d', 'approved');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','cannot approve their own proposals','ok', true,'d', sqlerrm); end;
    begin
      update public.profiles set role = 'reviewer' where id = F;
      get diagnostics n = row_count;
      r := r || jsonb_build_object('a','7 reviewer','t','cannot assign roles','ok', n = 0,'d', n || ' rows changed');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','cannot assign roles','ok', true,'d', sqlerrm); end;
    begin
      update public.profiles set role = 'admin' where id = F;
      get diagnostics n = row_count;
      r := r || jsonb_build_object('a','7 reviewer','t','cannot change user roles','ok', n = 0,'d', n || ' rows changed');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','cannot change user roles','ok', true,'d', sqlerrm); end;
    reset role;

    -- ── field user edits an accepted record → back to review ─────────────────
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    update public.sightings set notes = notes where id = S1;      -- what a re-sync does
    select review_status into v from public.sightings where id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','re-syncing an unchanged record keeps it verified','ok', v = 'verified','d', v);
    begin
      delete from public.sightings where id = S1;
      r := r || jsonb_build_object('a','7 reviewer','t','observers cannot delete verified records','ok', false,'d', 'deleted');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','observers cannot delete verified records','ok', true,'d', sqlerrm); end;
    perform public.review_observation(S1, 'comment', null, 'Thanks, I have more photos');
    r := r || jsonb_build_object('a','7 reviewer','t','observer can reply in the review history','ok', true,'d', '');
    begin
      perform public.review_observation(S1, 'verify', null, '');
      r := r || jsonb_build_object('a','7 reviewer','t','observers cannot verify records','ok', false,'d', 'verified');
    exception when others then r := r || jsonb_build_object('a','7 reviewer','t','observers cannot verify records','ok', true,'d', sqlerrm); end;
    update public.sightings set count = 3 where id = S1;
    select review_status, original_species_id = any_sp into v, b from public.sightings where id = S1;
    r := r || jsonb_build_object('a','7 reviewer','t','a real edit sends the record back to review (original ID still kept)','ok', v = 'pending' and b,'d', v);
    delete from public.sightings where id = '00000000-0000-4000-8000-0000000b0009';
    get diagnostics n = row_count;
    r := r || jsonb_build_object('a','7 reviewer','t','observers can delete their own unverified records','ok', n = 1,'d', '');
    reset role;

    -- ── payment server (Edge Function with the service-role key) ─────────────
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform set_config('request.jwt.claim.sub', '', true);
    set local role service_role;
    insert into public.orders (id, user_id, items, amount_paise, status) values ('order_hwtest_1', F, jsonb_build_array(jsonb_build_object('pack', g_pack, 'region', 'IN', 'paise', 100, 'days', 365)), 100, 'paid');
    insert into public.entitlements (user_id, pack_id, region_code, source, order_id, payment_ref, valid_until)
    values (F, g_pack, 'IN', 'razorpay', 'order_hwtest_1', 'pay_hwtest_1', now() + interval '365 days');
    r := r || jsonb_build_object('a','8 payments','t','payment webhook can record orders and grant packs','ok', true,'d', '');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    select count(*) into n from public.entitlements where user_id = F;
    r := r || jsonb_build_object('a','8 payments','t','buyer sees their packs (grant + purchase)','ok', n = 2,'d', n || ' packs');
    select count(*) into n from public.orders;
    r := r || jsonb_build_object('a','8 payments','t','buyer sees only their own orders','ok', n = 1,'d', n || ' visible');
    reset role;

    -- ── public map privacy ───────────────────────────────────────────────────
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    if sens_sp is not null then
      insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code) values (gen_random_uuid(), T1, F, sens_sp, 1, 11.6789, 92.7123, g_region);
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      select count(*) into n from public.public_points() p where p.species_id = sens_sp and p.lat = 11.7 and p.lng = 92.7;
      r := r || jsonb_build_object('a','9 privacy','t','sensitive species are blurred to ~10 km on public maps','ok', n >= 1,'d', '11.6789, 92.7123 → 11.7, 92.7');
      select count(*) into n from public.public_points() p where p.lat = 11.6789;
      r := r || jsonb_build_object('a','9 privacy','t','exact coordinates never reach the public','ok', n = 0,'d', '');
      reset role;
    end if;

    -- ── privacy: private / restricted observations never appear publicly ─────
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code, privacy) values
      ('00000000-0000-4000-8000-0000000b00a1', T1, F, any_sp, 1, 11.5555, 92.6666, g_region, 'private'),
      ('00000000-0000-4000-8000-0000000b00a2', T1, F, any_sp, 1, 11.5556, 92.6667, g_region, 'restricted');
    perform set_config('request.jwt.claims', claims_anon, true);
    set local role anon;
    select count(*) into n from public.public_observations() o where o.id in ('00000000-0000-4000-8000-0000000b00a1', '00000000-0000-4000-8000-0000000b00a2');
    r := r || jsonb_build_object('a','9 privacy','t','private and restricted observations stay off the public map','ok', n = 0,'d', n || ' leaked');
    begin
      select count(*) into n from public.public_leaderboard(null, null, null, 50);
      r := r || jsonb_build_object('a','9 privacy','t','leaderboard is public (species counts only, no locations)','ok', true,'d', n || ' recorders');
    exception when others then r := r || jsonb_build_object('a','9 privacy','t','leaderboard is public','ok', false,'d', sqlerrm); end;
    -- S1 (public) is ~3 km from this point: found although a tiny radius is asked for (it is raised to 5 km)
    select count(*) into n from public.nearby_species(11.6282, 92.7034, 0.01, 3650) ns where ns.species_id = other_sp;   -- S1 was re-identified as other_sp
    select sensitive into b from public.species_index where id = other_sp;
    r := r || jsonb_build_object('a','9 privacy','t','"likely species nearby" works without exposing locations (radius at least 5 km)','ok', n = case when b then 0 else 1 end,'d', n || ' found');
    reset role;
    -- ── species media: reviewers add photos / videos / papers; users can't ─────
    perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', RV::text, true);
    set local role authenticated;
    begin
      insert into public.species_media (species_id, kind, url, title, added_by) values
        (any_sp, 'image', 'https://example.org/a.jpg', 'Adult, dorsal', RV),
        (any_sp, 'paper', 'https://doi.org/10.0000/test', 'A new record', RV);
      r := r || jsonb_build_object('a','11 media','t','reviewers add photos, videos and research papers to species','ok', true,'d', '');
    exception when others then r := r || jsonb_build_object('a','11 media','t','reviewers add photos, videos and research papers to species','ok', false,'d', sqlerrm); end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    begin
      insert into public.species_media (species_id, kind, url, added_by) values (any_sp, 'image', 'https://example.org/b.jpg', F);
      r := r || jsonb_build_object('a','11 media','t','observers cannot add species media','ok', false,'d', 'insert allowed');
    exception when insufficient_privilege then r := r || jsonb_build_object('a','11 media','t','observers cannot add species media','ok', true,'d', ''); end;
    reset role;
    perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    select count(*) filter (where kind = 'paper'), count(*) filter (where kind = 'image') into n, n2 from public.species_media where species_id = any_sp and url like 'https://%example.org%' or (species_id = any_sp and url like 'https://doi.org/10.0000/test');
    r := r || jsonb_build_object('a','11 media','t','research papers are public; photos follow the pack rules','ok', n = 1 and n2 = (case when public.in_any_preview(any_sp) then 1 else 0 end),'d', n || ' paper, ' || n2 || ' photo visible (preview species: ' || public.in_any_preview(any_sp) || ')');
    reset role;
    -- ── reviewer descriptions: shown only once the Admin approves ─────────────
    perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', RV::text, true);
    set local role authenticated;
    insert into public.species_notes (species_id, author_id, body) values (any_sp, RV, 'A slender, glossy snake of evergreen forest; active at night along streams.');
    begin
      update public.species_notes set status = 'approved' where species_id = any_sp and author_id = RV;
      r := r || jsonb_build_object('a','12 descriptions','t','reviewers cannot approve their own description','ok', false,'d', 'approved');
    exception when others then r := r || jsonb_build_object('a','12 descriptions','t','reviewers cannot approve their own description','ok', true,'d', sqlerrm); end;
    reset role;
    perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    select count(*) into n from public.species_notes where species_id = any_sp and body like 'A slender, glossy%';
    r := r || jsonb_build_object('a','12 descriptions','t','a description is hidden until approved','ok', n = 0,'d', n || ' visible');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', AD::text, true);
    set local role authenticated;
    update public.species_notes set status = 'approved' where species_id = any_sp and author_id = RV;
    reset role;
    perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    select count(*) into n from public.species_notes where species_id = any_sp and body like 'A slender, glossy%' and author_name <> '';
    r := r || jsonb_build_object('a','12 descriptions','t','approved descriptions are public, with the author''s username','ok', n = 1,'d', '');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', F::text, true);
    set local role authenticated;
    begin
      insert into public.species_notes (species_id, author_id, body) values (any_sp, F, 'Observers cannot publish species descriptions directly.');
      r := r || jsonb_build_object('a','12 descriptions','t','only reviewers write descriptions','ok', false,'d', 'insert allowed');
    exception when insufficient_privilege then r := r || jsonb_build_object('a','12 descriptions','t','only reviewers write descriptions','ok', true,'d', ''); end;
    -- ── rescue log: private to the rescuer ────────────────────────────────────
    insert into public.rescues (id, user_id, species_text, situation, outcome) values ('00000000-0000-4000-8000-0000000d0001', F, 'Test snake', 'inside a house', 'released');
    select count(*) into n from public.rescues where id = '00000000-0000-4000-8000-0000000d0001';
    r := r || jsonb_build_object('a','13 rescues','t','a rescuer can log a rescue','ok', n = 1,'d', '');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', BL, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', BL::text, true);
    set local role authenticated;
    select count(*) into n from public.rescues where id = '00000000-0000-4000-8000-0000000d0001';
    r := r || jsonb_build_object('a','13 rescues','t','nobody else can see someone''s rescues','ok', n = 0,'d', n || ' visible');
    reset role;
    update public.platform_settings set value = 'false' where key = 'require_packs';
    perform set_config('request.jwt.claims', json_build_object('sub', BL, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', BL::text, true);
    set local role authenticated;
    select count(*) into n from public.species_full;
    r := r || jsonb_build_object('a','9 privacy','t','Admin setting can open full species pages to all users','ok', n > 0,'d', n || ' visible');
    reset role;

    -- ── self-repair + live updates ───────────────────────────────────────────
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    delete from public.profiles where id = DU;
    perform set_config('request.jwt.claims', json_build_object('sub', DU, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', DU::text, true);
    set local role authenticated;
    select (public.ensure_profile()).id = DU into b;
    begin
      select count(*) into n from public.list_packs();
      select code into v from public.list_packs() limit 1;
      r := r || jsonb_build_object('a','10 platform','t','packs: regions with a published checklist are listed, A&N first','ok', n > 0 and v = 'IN-AN','d', n || ' packs, first ' || coalesce(v, '-'));
      select count(*) into n from public.pack_entries('IN-AN') e where e.n is not null;
      r := r || jsonb_build_object('a','10 platform','t','packs: a pack comes back numbered in checklist order','ok', n > 0,'d', n || ' entries');
    exception when others then r := r || jsonb_build_object('a','10 platform','t','packs','ok', false,'d', sqlerrm); end;
    r := r || jsonb_build_object('a','10 platform','t','missing profile is repaired on sign-in','ok', coalesce(b, false),'d', '');
    reset role;
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
      select count(*) into n from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename in ('checklist', 'species', 'pack_prices');
      r := r || jsonb_build_object('a','10 platform','t','checklist/species/price edits stream live to the app','ok', n = 3,'d', n || ' of 3 tables in realtime');
    end if;
    select count(*) into n from storage.buckets where id in ('photos', 'species');
    r := r || jsonb_build_object('a','10 platform','t','photo storage buckets exist','ok', n = 2,'d', n || ' of 2');

    -- ── friends, bookmarks, rough dates (v10) ────────────────────────────────
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, privacy, review_status, observed_at)
        values ('00000000-0000-4000-8000-0000000d0001', RV, any_sp, 1, 11.62, 92.72, g_region, 'public', 'pending', now() - interval '3 hours'),
               ('00000000-0000-4000-8000-0000000d0002', RV, any_sp, 1, 11.63, 92.73, g_region, 'private', 'pending', now() - interval '2 hours');
      insert into public.trips (id, user_id, region_code, protocol, status, started_at) values ('00000000-0000-4000-8000-0000000a0009', RV, g_region, 'incidental', 'active', now() - interval '30 minutes');
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      select public.follow_user('HWTEST_REV') into v;
      r := r || jsonb_build_object('a','11 friends','t','follow a recorder by username','ok', v = 'hwtest_rev','d', coalesce(v, 'NULL'));
      begin perform public.follow_user('hwtest_field_nobody_has_this'); r := r || jsonb_build_object('a','11 friends','t','unknown username is refused','ok', false,'d', 'followed');
      exception when others then r := r || jsonb_build_object('a','11 friends','t','unknown username is refused','ok', true,'d', sqlerrm); end;
      begin insert into public.follows (follower, followee) values (RV, F); r := r || jsonb_build_object('a','11 friends','t','cannot make someone else follow','ok', false,'d', 'inserted');
      exception when others then r := r || jsonb_build_object('a','11 friends','t','cannot make someone else follow','ok', true,'d', sqlerrm); end;
      select count(*), bool_and(username = 'hwtest_rev' and place <> '') into n, b from public.friends_latest(50);
      r := r || jsonb_build_object('a','11 friends','t','friends'' latest: public records only, with a coarse place and username','ok', n = 1 and b,'d', n || ' rows');
      select lifer into b from public.friends_latest(50) limit 1;
      r := r || jsonb_build_object('a','11 friends','t','a friend''s first record of a species is marked as a lifer','ok', coalesce(b, false),'d', '');
      select count(*) into n from public.friends_active_trips();
      r := r || jsonb_build_object('a','11 friends','t','active trips stay hidden until you follow each other','ok', n = 0,'d', n || ' visible');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      perform public.follow_user('hwtest_field');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      select count(*) into n from public.friends_active_trips();
      r := r || jsonb_build_object('a','11 friends','t','friends who follow each other see an active trip','ok', n = 1,'d', n || ' visible');
      select mutual into b from public.my_following() where username = 'hwtest_rev';
      r := r || jsonb_build_object('a','11 friends','t','following list shows who follows back','ok', coalesce(b, false),'d', '');
      insert into public.wishlist (user_id, species_id) values (F, any_sp);
      select count(*) into n from public.wishlist;
      r := r || jsonb_build_object('a','11 friends','t','bookmarks: own wish list','ok', n = 1,'d', n || ' rows');
      begin insert into public.wishlist (user_id, species_id) values (RV, any_sp); r := r || jsonb_build_object('a','11 friends','t','bookmarks: cannot write someone else''s list','ok', false,'d', 'inserted');
      exception when others then r := r || jsonb_build_object('a','11 friends','t','bookmarks: cannot write someone else''s list','ok', true,'d', sqlerrm); end;
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, privacy, observed_at, date_precision)
        values ('00000000-0000-4000-8000-0000000d0003', F, any_sp, 1, 11.64, 92.74, g_region, 'public', '2019-01-01', 'year');
      select count(*) into n from public.public_observations(null, null, null, null, null, null, 5000) where id = '00000000-0000-4000-8000-0000000d0003';
      r := r || jsonb_build_object('a','11 friends','t','rough dates: a year-only record is saved but kept off the public map','ok', n = 0,'d', n || ' on the map');
      begin insert into public.sightings (id, user_id, species_id, count, date_precision) values (gen_random_uuid(), F, any_sp, 1, 'week');
        r := r || jsonb_build_object('a','11 friends','t','rough dates: only day, month, year or none','ok', false,'d', 'week accepted');
      exception when others then r := r || jsonb_build_object('a','11 friends','t','rough dates: only day, month, year or none','ok', true,'d', sqlerrm); end;
      perform public.unfollow_user('hwtest_rev');
      select count(*) into n from public.friends_latest(50);
      r := r || jsonb_build_object('a','11 friends','t','unfollow removes their records from Home','ok', n = 0,'d', n || ' rows');
      reset role;
    exception when others then reset role; r := r || jsonb_build_object('a','11 friends','t','friends','ok', false,'d', sqlerrm); end;

    -- ── user management and road-kill report (v11) ───────────────────────────
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      -- the field user's 10 km road checklist with 3 road-killed animals (2 records), and one incidental road-kill;
      -- with the 12.5 km logger survey above (1 carcass): 22.5 km, 4 kills on surveys → 17.78 per 100 km
      insert into public.trips (id, user_id, region_code, protocol, survey_type, status, started_at, ended_at, distance_km)
        values (T11, F, g_region, 'traveling', 'road', 'completed', now() - interval '5 hours', now() - interval '4 hours', 10);
      insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, region_code, mortality, observed_at) values
        ('00000000-0000-4000-8000-0000000e0001', T11, F, any_sp, 1, 11.6612, 92.7301, g_region, 'roadkill', now() - interval '270 minutes'),
        ('00000000-0000-4000-8000-0000000e0002', T11, F, other_sp, 2, 11.6618, 92.7305, g_region, 'roadkill', now() - interval '260 minutes'),
        ('00000000-0000-4000-8000-0000000e0003', null, F, any_sp, 1, 11.70, 92.80, g_region, 'roadkill', now() - interval '1 hour');

      -- signed-out visitor
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      begin perform public.roadkill_report(g_region, null, null); r := r || jsonb_build_object('a','14 road-kill report','t','visitors cannot run the road-kill report','ok', false,'d', 'report returned');
      exception when others then r := r || jsonb_build_object('a','14 road-kill report','t','visitors cannot run the road-kill report','ok', true,'d', sqlerrm); end;
      begin perform * from public.admin_users(); r := r || jsonb_build_object('a','15 users','t','visitors cannot list users','ok', false,'d', 'listed');
      exception when others then r := r || jsonb_build_object('a','15 users','t','visitors cannot list users','ok', true,'d', sqlerrm); end;
      reset role;

      -- field user
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      select public.roadkill_report(g_region, null, null) into j;
      r := r || jsonb_build_object('a','14 road-kill report','t','survey km = logger surveys + road / road-kill checklists','ok', (j->'totals'->>'km')::numeric = 22.5 and (j->'totals'->>'surveys')::int = 2,'d', (j->'totals'->>'km') || ' km on ' || (j->'totals'->>'surveys') || ' surveys');
      r := r || jsonb_build_object('a','14 road-kill report','t','kills per 100 km count only kills on surveys','ok', (j->'totals'->>'kills_on_surveys')::int = 4 and (j->'totals'->>'incidental_kills')::int = 1 and (j->'totals'->>'per_100km')::numeric = 17.78,'d', (j->'totals'->>'kills_on_surveys') || ' on surveys, ' || (j->'totals'->>'incidental_kills') || ' incidental, ' || coalesce(j->'totals'->>'per_100km', 'null') || ' /100 km');
      r := r || jsonb_build_object('a','14 road-kill report','t','breakdowns by group, species, month and road, and ~1 km hotspots','ok', jsonb_array_length(j->'by_group') > 0 and jsonb_array_length(j->'by_species') >= 2 and jsonb_array_length(j->'by_month') > 0 and jsonb_array_length(j->'by_road') = 2 and jsonb_array_length(j->'hotspots') >= 2,'d', jsonb_array_length(j->'by_species') || ' species, ' || jsonb_array_length(j->'hotspots') || ' hotspot cells');
      r := r || jsonb_build_object('a','14 road-kill report','t','observers get a report of their own records only, without exact points','ok', j->>'scope' = 'own' and jsonb_typeof(j->'points') is distinct from 'array','d', 'scope ' || (j->>'scope'));
      begin perform * from public.admin_users(); r := r || jsonb_build_object('a','15 users','t','observers cannot list users','ok', false,'d', 'listed');
      exception when others then r := r || jsonb_build_object('a','15 users','t','observers cannot list users','ok', true,'d', sqlerrm); end;
      begin perform public.admin_overview(); r := r || jsonb_build_object('a','15 users','t','observers cannot read the dashboard overview','ok', false,'d', 'returned');
      exception when others then r := r || jsonb_build_object('a','15 users','t','observers cannot read the dashboard overview','ok', true,'d', sqlerrm); end;
      perform public.touch_last_seen();
      reset role;
      select last_seen_at is not null into b from public.profiles where id = F;
      r := r || jsonb_build_object('a','15 users','t','"last active" is stamped for the signed-in user','ok', coalesce(b, false),'d', '');

      -- reviewer
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      select public.roadkill_report(g_region, null, null) into j;
      r := r || jsonb_build_object('a','14 road-kill report','t','reviewers see everyone''s road-kills with exact points','ok', j->>'scope' = 'all' and jsonb_array_length(j->'points') >= 4 and (j->'totals'->>'km')::numeric >= 22.5,'d', jsonb_array_length(j->'points') || ' points');
      begin perform * from public.admin_users(); r := r || jsonb_build_object('a','15 users','t','reviewers cannot list users (Admin only)','ok', false,'d', 'listed');
      exception when others then r := r || jsonb_build_object('a','15 users','t','reviewers cannot list users (Admin only)','ok', true,'d', sqlerrm); end;
      begin perform public.admin_set_user_role(F, 'reviewer'); r := r || jsonb_build_object('a','15 users','t','reviewers cannot assign roles through the user functions','ok', false,'d', 'assigned');
      exception when others then r := r || jsonb_build_object('a','15 users','t','reviewers cannot assign roles through the user functions','ok', true,'d', sqlerrm); end;
      select (public.admin_overview()->>'awaiting_review')::int into n;
      r := r || jsonb_build_object('a','15 users','t','reviewers see the overview (counts only)','ok', n >= 1,'d', n || ' awaiting review');
      reset role;

      -- admin
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      select count(*) into n from public.admin_users() u where u.id in (F, RV, AD, BL);
      r := r || jsonb_build_object('a','15 users','t','Admin lists every account','ok', n = 4,'d', n || ' of 4 test users');
      select u.checklists = 2 and u.roadkills = 4 and u.full_name = 'Test Field Renamed' and u.last_active_at is not null into b from public.admin_users() u where u.id = F;
      r := r || jsonb_build_object('a','15 users','t','per-user counts: checklists, road-kills, last active','ok', coalesce(b, false),'d', '');
      select count(*) filter (where u.id = RV), count(*) filter (where u.id = F) into n, n2 from public.admin_users(p_role => 'reviewer') u;
      r := r || jsonb_build_object('a','15 users','t','filter by role','ok', n = 1 and n2 = 0,'d', '');
      select count(*) filter (where u.id = F) into n from public.admin_users(p_active_days => 1) u;
      select count(*) filter (where u.id = F) into n2 from public.admin_users(p_active_days => -1) u;
      r := r || jsonb_build_object('a','15 users','t','filter by recent activity (active / inactive)','ok', n = 1 and n2 = 0,'d', '');
      begin perform public.admin_set_user_status(F, 'blocked', ''); r := r || jsonb_build_object('a','15 users','t','a suspension needs a reason','ok', false,'d', 'suspended without a reason');
      exception when others then r := r || jsonb_build_object('a','15 users','t','a suspension needs a reason','ok', true,'d', sqlerrm); end;
      perform public.admin_set_user_status(F, 'blocked', 'Repeated fake records');
      select u.status = 'blocked' and u.suspended_reason = 'Repeated fake records' into b from public.admin_users() u where u.id = F;
      r := r || jsonb_build_object('a','15 users','t','Admin suspends an account with a reason','ok', coalesce(b, false),'d', '');
      begin perform public.admin_set_user_status(AD, 'blocked', 'test'); r := r || jsonb_build_object('a','15 users','t','the owner cannot be suspended through the user functions','ok', false,'d', 'suspended');
      exception when others then r := r || jsonb_build_object('a','15 users','t','the owner cannot be suspended through the user functions','ok', true,'d', sqlerrm); end;
      begin perform public.admin_set_user_role(RV, 'admin'); r := r || jsonb_build_object('a','15 users','t','the Admin role can never be assigned','ok', false,'d', 'assigned');
      exception when others then r := r || jsonb_build_object('a','15 users','t','the Admin role can never be assigned','ok', true,'d', sqlerrm); end;
      perform public.admin_set_user_note(F, 'Met at the Port Blair workshop');
      select public.admin_user_detail(F) into j;
      r := r || jsonb_build_object('a','15 users','t','user detail: recent records and the history of actions','ok', jsonb_array_length(j->'observations') >= 3 and jsonb_array_length(j->'checklists') = 2 and jsonb_array_length(j->'history') >= 2 and j->'profile'->>'admin_note' = 'Met at the Port Blair workshop','d', jsonb_array_length(j->'history') || ' history entries');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      begin
        insert into public.trips (id, user_id, started_at) values (gen_random_uuid(), F, now());
        r := r || jsonb_build_object('a','15 users','t','a suspended account cannot submit','ok', false,'d', 'insert succeeded');
      exception when others then r := r || jsonb_build_object('a','15 users','t','a suspended account cannot submit','ok', true,'d', sqlerrm); end;
      select count(*) into n from public.user_moderation;
      r := r || jsonb_build_object('a','15 users','t','users never see Admin notes or moderation rows','ok', n = 0,'d', n || ' visible');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      perform public.admin_set_user_status(F, 'approved', '');
      perform public.admin_set_user_role(F, 'reviewer');
      select u.status = 'approved' and u.suspended_reason = '' and u.role = 'reviewer' into b from public.admin_users() u where u.id = F;
      r := r || jsonb_build_object('a','15 users','t','reinstate clears the suspension; Reviewer can be assigned','ok', coalesce(b, false),'d', '');
      perform public.admin_set_user_role(F, 'user');
      select count(*) into n from public.audit_log where tbl = 'user_moderation' and row_key = F::text;
      r := r || jsonb_build_object('a','15 users','t','suspensions, reinstatements and notes are audited','ok', n >= 3,'d', n || ' entries');
      select (public.admin_overview()->>'users')::int into n;
      r := r || jsonb_build_object('a','15 users','t','overview counts users','ok', n >= 4,'d', n || ' users');
      reset role;
    exception when others then reset role; r := r || jsonb_build_object('a','15 users','t','user management','ok', false,'d', sqlerrm); end;

    -- ── privacy and integrity hardening (v11) ────────────────────────────────
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, privacy, observed_at, date_precision) values
        ('00000000-0000-4000-8000-0000000f0001', RV, other_sp, 1, 11.65, 92.75, g_region, 'restricted', now() - interval '1 hour', 'day'),
        ('00000000-0000-4000-8000-0000000f0002', F, any_sp, 1, 11.4321, 92.9876, g_region, 'public', '2018-01-01', 'none');
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      begin
        insert into public.photos (id, sighting_id, user_id, url) values (gen_random_uuid(), '00000000-0000-4000-8000-0000000d0001', F, 'https://example.invalid/x.jpg');
        r := r || jsonb_build_object('a','16 hardening','t','photos cannot be attached to someone else''s observation','ok', false,'d', 'attached');
      exception when others then r := r || jsonb_build_object('a','16 hardening','t','photos cannot be attached to someone else''s observation','ok', true,'d', sqlerrm); end;
      begin
        insert into public.photos (id, sighting_id, user_id, url) values (gen_random_uuid(), S1, F, 'javascript:alert(1)');
        r := r || jsonb_build_object('a','16 hardening','t','photo URLs must be https','ok', false,'d', 'accepted');
      exception when others then r := r || jsonb_build_object('a','16 hardening','t','photo URLs must be https','ok', true,'d', sqlerrm); end;
      begin
        update public.sightings set photos = '["data:image/png;base64,AAAA"]' where id = S1;
        r := r || jsonb_build_object('a','16 hardening','t','observation photo lists accept https URLs only','ok', false,'d', 'accepted');
      exception when others then r := r || jsonb_build_object('a','16 hardening','t','observation photo lists accept https URLs only','ok', true,'d', sqlerrm); end;
      perform public.follow_user('hwtest_rev');
      select species into n from public.my_following() where username = 'hwtest_rev';
      r := r || jsonb_build_object('a','16 hardening','t','following list counts only public records','ok', n = 1,'d', n || ' species');
      perform public.unfollow_user('hwtest_rev');
      reset role;
      perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
      set local role anon;
      select count(*) into n from public.public_points() p where p.kind = 'sighting' and p.lat in (11.43, 11.4) and p.lng in (92.99, 93.0);
      r := r || jsonb_build_object('a','16 hardening','t','undated / year-only records stay off the public map points','ok', n = 0,'d', n || ' points');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      begin
        update public.sightings set lat = 11.0, privacy = 'public' where id = S1;
        r := r || jsonb_build_object('a','16 hardening','t','reviewers cannot change location or privacy of others'' records','ok', false,'d', 'changed');
      exception when others then r := r || jsonb_build_object('a','16 hardening','t','reviewers cannot change location or privacy of others'' records','ok', true,'d', sqlerrm); end;
      begin
        update public.trips set distance_km = 99 where id = T1;
        r := r || jsonb_build_object('a','16 hardening','t','reviewers cannot edit others'' checklists','ok', false,'d', 'changed');
      exception when others then r := r || jsonb_build_object('a','16 hardening','t','reviewers cannot edit others'' checklists','ok', true,'d', sqlerrm); end;
      perform public.review_observation(S1, 'verify', null, 'Confirmed again');
      select review_status into v from public.sightings where id = S1;
      r := r || jsonb_build_object('a','16 hardening','t','reviewers can still review others'' records','ok', v = 'verified','d', v);
      reset role;
    exception when others then reset role; r := r || jsonb_build_object('a','16 hardening','t','hardening','ok', false,'d', sqlerrm); end;

    -- ── v12: sensitive-species policy, Darwin Core export, review flags, two reviewers, taxonomy ──
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      select s.id into vu_sp from public.species s join public.checklist c on c.species_id = s.id and c.region_code = g_region
       where s.iucn = 'VU' and s.sensitive_override is null and s.published order by s.id limit 1;
      if vu_sp is null then select s.id into vu_sp from public.species s where s.iucn = 'VU' and s.sensitive_override is null order by s.id limit 1; end if;
      select s.id into ok_sp from public.species s join public.checklist c on c.species_id = s.id and c.region_code = g_region
       where not s.sensitive and s.iucn not in ('CR','EN','VU') order by s.id limit 1;
      insert into public.species (id, pack_id, common_name, scientific_name, family, iucn) values
        ('hwtest-flag-sp', g_pack, 'Test Flag Skink', 'Testus flagus', 'Testidae', 'LC'),
        ('hwtest-merge-a', g_pack, 'Old Name Gecko', 'Oldus nomen', 'Testidae', 'LC'),
        ('hwtest-merge-b', g_pack, 'New Name Gecko', 'Novus nomen', 'Testidae', 'LC'),
        ('hwtest-trade', g_pack, 'Trade Test Turtle', 'Mercator testudo', 'Testidae', 'LC');
      insert into public.checklist (region_code, species_id) values (g_region, 'hwtest-merge-a');

      -- 17a sensitivity
      select sensitive into b from public.species where id = vu_sp;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','IUCN CR/EN/VU species are sensitive automatically','ok', coalesce(b, false),'d', coalesce(vu_sp, 'no VU species'));
      update public.species set trade_risk = true where id = 'hwtest-trade';
      select sensitive into b from public.species where id = 'hwtest-trade';
      r := r || jsonb_build_object('a','17 v12 sensitive','t','trade-risk species are sensitive automatically','ok', coalesce(b, false),'d', '');

      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      begin
        update public.species set sensitive = false where id = vu_sp;
        r := r || jsonb_build_object('a','17 v12 sensitive','t','reviewers cannot override sensitivity','ok', false,'d', 'changed');
      exception when others then r := r || jsonb_build_object('a','17 v12 sensitive','t','reviewers cannot override sensitivity','ok', true,'d', sqlerrm); end;
      update public.species set iucn = 'EN' where id = 'hwtest-flag-sp';
      select sensitive into b from public.species where id = 'hwtest-flag-sp';
      r := r || jsonb_build_object('a','17 v12 sensitive','t','a reviewer''s IUCN update makes the species sensitive','ok', coalesce(b, false),'d', '');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      update public.species set iucn = 'LC' where id = 'hwtest-flag-sp';
      perform public.admin_set_sensitivity(vu_sp, false, false);
      select not sensitive and sensitive_override = false into b from public.species where id = vu_sp;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','the Admin can override (not sensitive)','ok', coalesce(b, false),'d', '');
      perform public.admin_set_sensitivity(vu_sp, false, null);
      update public.species set sensitive = true where id = 'hwtest-merge-b';          -- ticking the box in the dashboard
      select sensitive and sensitive_override into b from public.species where id = 'hwtest-merge-b';
      update public.species set sensitive = false where id = 'hwtest-merge-b';         -- unticking: back to automatic
      select b and not sensitive and sensitive_override is null into b from public.species where id = 'hwtest-merge-b';
      r := r || jsonb_build_object('a','17 v12 sensitive','t','ticking "sensitive" stores an Admin override; unticking returns to automatic','ok', coalesce(b, false),'d', '');
      select count(*) into n from public.species_sensitivity_list() where id = vu_sp and sensitive and reason like 'IUCN%' and two_reviewers;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','sensitivity list gives the reason and the two-reviewer rule','ok', n = 1,'d', '');
      insert into public.platform_settings (key, value) values ('hwtest_key', '1') on conflict (key) do update set value = excluded.value;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','the Admin can save platform settings','ok', true,'d', '');
      reset role;

      -- public pages: coarsening and embargo (as the owner: fixtures)
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, privacy, observed_at, review_status, location_name, notes) values
        ('00000000-0000-4000-8000-000000120001', F, vu_sp, 1, 11.6789, 92.7123, g_region, 'public', now() - interval '2 days', 'verified', 'Secret Creek', 'under the bridge'),
        ('00000000-0000-4000-8000-000000120002', F, vu_sp, 1, 11.5432, 92.6543, g_region, 'public', now() - interval '90 days', 'verified', 'Old Creek', '');
      update public.platform_settings set value = '2' where key = 'sensitive_blur_decimals';
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      select count(*) into n from public.public_points() p where p.species_id = vu_sp and p.lat = 11.7 and p.lng = 92.7;
      select count(*) into n2 from public.public_observations() o where o.id = '00000000-0000-4000-8000-000000120001' and o.lat = 11.7 and o.location_name = '' and o.notes = '' and not o.precise;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','automatically sensitive species are generalised to 0.1° on public pages (even if a finer setting is saved)','ok', n >= 1 and n2 = 1,'d', n || ' points, ' || n2 || ' observations');
      select count(*) into n from public.public_points() p where p.species_id = vu_sp and p.lat in (11.6789, 11.68);
      r := r || jsonb_build_object('a','17 v12 sensitive','t','no finer public point for a sensitive species','ok', n = 0,'d', n || ' points');
      reset role;
      update public.platform_settings set value = '30' where key = 'sensitive_embargo_days';
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      select count(*) into n from public.public_observations() o where o.id = '00000000-0000-4000-8000-000000120001';
      select count(*) into n2 from public.public_observations() o where o.id = '00000000-0000-4000-8000-000000120002';
      select count(*) into n3 from public.public_points() p where p.species_id = vu_sp and p.lat = 11.7 and p.lng = 92.7;
      r := r || jsonb_build_object('a','17 v12 sensitive','t','embargo: recent records of sensitive species stay off public pages; older ones show','ok', n = 0 and n2 = 1 and n3 = 0,'d', n || ' recent / ' || n2 || ' older');
      reset role;
      update public.platform_settings set value = '0' where key = 'sensitive_embargo_days';
      update public.platform_settings set value = '1' where key = 'sensitive_blur_decimals';

      -- 17b Darwin Core export
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into public.trips (id, user_id, region_code, protocol, survey_type, started_at, ended_at, duration_min, distance_km, observers, complete, status, lat, lng, location_name)
      values ('00000000-0000-4000-8000-000000120a01', F, g_region, 'traveling', 'night', '2025-03-10 19:00+05:30', '2025-03-10 21:00+05:30', 120, 1.5, 2, true, 'completed', 11.61, 92.71, 'Chidiyatapu trail'),
             ('00000000-0000-4000-8000-000000120a02', F, g_region, 'traveling', 'night', '2025-03-11 19:00+05:30', '2025-03-11 21:00+05:30', 60, 1, 1, true, 'completed', 11.62, 92.72, 'Private garden');
      insert into public.sightings (id, trip_id, user_id, species_id, count, lat, lng, accuracy_m, region_code, privacy, observed_at, date_precision, review_status, mortality, location_name, notes) values
        ('00000000-0000-4000-8000-000000120101', '00000000-0000-4000-8000-000000120a01', F, any_sp, 2, 11.612345, 92.712345, 8, g_region, 'public', '2025-03-10 19:30+05:30', 'day', 'verified', 'roadkill', 'Chidiyatapu trail', 'on the road'),
        ('00000000-0000-4000-8000-000000120102', '00000000-0000-4000-8000-000000120a01', F, any_sp, 1, 11.623456, 92.723456, 5, g_region, 'restricted', '2025-03-10 20:00+05:30', 'day', 'verified', '', 'Hidden pond', 'near my house'),
        ('00000000-0000-4000-8000-000000120103', '00000000-0000-4000-8000-000000120a02', F, any_sp, 1, 11.62, 92.72, 5, g_region, 'private', '2025-03-11 20:00+05:30', 'day', 'verified', '', '', ''),
        ('00000000-0000-4000-8000-000000120104', null, F, ok_sp, 1, 11.63, 92.73, 5, g_region, 'public', '2025-03-12 10:00+05:30', 'day', 'pending', '', '', ''),
        ('00000000-0000-4000-8000-000000120105', null, F, any_sp, 1, null, null, null, g_region, 'public', '2019-06-15 12:00+05:30', 'month', 'verified', '', '', ''),
        ('00000000-0000-4000-8000-000000120106', null, F, any_sp, 1, null, null, null, g_region, 'public', '2012-06-15 12:00+05:30', 'year', 'verified', '', '', ''),
        ('00000000-0000-4000-8000-000000120107', null, F, any_sp, 1, null, null, null, g_region, 'public', '2010-06-15 12:00+05:30', 'none', 'verified', '', '', '');
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      begin
        perform * from public.dwc_occurrences();
        r := r || jsonb_build_object('a','17 v12 dwc','t','observers cannot run the Darwin Core export','ok', false,'d', 'allowed');
      exception when others then r := r || jsonb_build_object('a','17 v12 dwc','t','observers cannot run the Darwin Core export','ok', true,'d', sqlerrm); end;
      update public.profiles set data_license = 'CC0' where id = F;
      begin
        update public.profiles set data_license = 'GPL' where id = F;
        r := r || jsonb_build_object('a','17 v12 dwc','t','only CC0 / CC-BY / CC-BY-NC licences','ok', false,'d', 'GPL accepted');
      exception when others then r := r || jsonb_build_object('a','17 v12 dwc','t','only CC0 / CC-BY / CC-BY-NC licences','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      begin
        perform * from public.dwc_events();
        r := r || jsonb_build_object('a','17 v12 dwc','t','visitors cannot run the Darwin Core export','ok', false,'d', 'allowed');
      exception when others then r := r || jsonb_build_object('a','17 v12 dwc','t','visitors cannot run the Darwin Core export','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      select to_jsonb(o) into j from public.dwc_occurrences(g_region, false, '2025-03-01', '2025-03-31', 5000, 0) o where o."occurrenceID" = 'urn:uuid:00000000-0000-4000-8000-000000120101';
      r := r || jsonb_build_object('a','17 v12 dwc','t','occurrence row: IDs, basis, ISO date with time, taxonomy, count','ok',
        j->>'eventID' = 'urn:uuid:00000000-0000-4000-8000-000000120a01' and j->>'basisOfRecord' = 'HumanObservation' and j->>'eventDate' = '2025-03-10T19:30+05:30'
        and j->>'kingdom' = 'Animalia' and j->>'taxonRank' = 'species' and (j->>'individualCount')::int = 2 and j->>'occurrenceStatus' = 'present' and j->>'countryCode' = 'IN'
        and j->>'geodeticDatum' = 'WGS84' and (j->>'decimalLatitude')::float8 = 11.612345 and j->>'scientificName' is not null, 'd', coalesce(j->>'eventDate', 'missing'));
      r := r || jsonb_build_object('a','17 v12 dwc','t','recordedBy / rightsHolder are the username; licence is the recorder''s choice','ok',
        j->>'recordedBy' = 'hwtest_field' and j->>'rightsHolder' = 'hwtest_field' and j->>'license' like '%publicdomain/zero%' and j::text not like '%example.invalid%' and j::text not like '%Test Field%', 'd', coalesce(j->>'license', ''));
      r := r || jsonb_build_object('a','17 v12 dwc','t','effort and protocol from the checklist; road-kill in the remarks','ok',
        j->>'samplingProtocol' like 'Night herping%complete checklist%' and j->>'samplingEffort' like '120 minutes; 1.5_ km; 2 observers' and j->>'occurrenceRemarks' like '%road-kill%' and j->>'vitality' = 'dead', 'd', coalesce(j->>'samplingEffort', ''));
      select to_jsonb(o) into j from public.dwc_occurrences(g_region) o where o."occurrenceID" = 'urn:uuid:00000000-0000-4000-8000-000000120102';
      r := r || jsonb_build_object('a','17 v12 dwc','t','restricted records: 0.1° coordinates, larger uncertainty, locality and notes withheld, dataGeneralizations','ok',
        (j->>'decimalLatitude')::float8 = 11.6 and (j->>'decimalLongitude')::float8 = 92.7 and (j->>'coordinateUncertaintyInMeters')::int >= 7850
        and j->>'locality' is null and coalesce(j->>'occurrenceRemarks', '') not like '%house%' and j->>'dataGeneralizations' like '%0.1 degree%', 'd', coalesce(j->>'dataGeneralizations', 'missing'));
      select count(*) into n from public.dwc_occurrences() o where o."occurrenceID" in ('urn:uuid:00000000-0000-4000-8000-000000120103', 'urn:uuid:00000000-0000-4000-8000-000000120107');
      r := r || jsonb_build_object('a','17 v12 dwc','t','private and undated records are never exported','ok', n = 0,'d', n || ' exported');
      select count(*) into n from public.dwc_occurrences() o where o."occurrenceID" = 'urn:uuid:00000000-0000-4000-8000-000000120104';
      select count(*) into n2 from public.dwc_occurrences(null, true) o where o."occurrenceID" = 'urn:uuid:00000000-0000-4000-8000-000000120104';
      r := r || jsonb_build_object('a','17 v12 dwc','t','pending records only when asked for (verified + pending)','ok', n = 0 and n2 = 1,'d', n || ' / ' || n2);
      select string_agg(o."eventDate", ',' order by o."eventDate") into v from public.dwc_occurrences() o
       where o."occurrenceID" in ('urn:uuid:00000000-0000-4000-8000-000000120105', 'urn:uuid:00000000-0000-4000-8000-000000120106');
      r := r || jsonb_build_object('a','17 v12 dwc','t','rough dates follow date_precision (YYYY-MM, YYYY)','ok', v = '2012,2019-06','d', coalesce(v, 'none'));
      select count(*) into n from public.dwc_occurrences() o where o."scientificName" = (select scientific_name from public.species where id = vu_sp)
         and o."decimalLatitude"::numeric <> round(o."decimalLatitude"::numeric, 1);
      r := r || jsonb_build_object('a','17 v12 dwc','t','sensitive species are generalised in the export too','ok', n = 0,'d', n || ' precise rows');
      select to_jsonb(e) into j from public.dwc_events(g_region) e where e."eventID" = 'urn:uuid:00000000-0000-4000-8000-000000120a01';
      select count(*) into n from public.dwc_events() e where e."eventID" = 'urn:uuid:00000000-0000-4000-8000-000000120a02';
      r := r || jsonb_build_object('a','17 v12 dwc','t','complete checklists become events (interval date, effort); lists with private records are left out','ok',
        j->>'eventDate' = '2025-03-10T19:00+05:30/2025-03-10T21:00+05:30' and j->>'sampleSizeUnit' = 'minute' and (j->>'decimalLatitude')::float8 = 11.6 and n = 0, 'd', coalesce(j->>'eventDate', 'missing'));
      reset role;

      -- 17c review flags
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, observed_at, review_status)
        select ('00000000-0000-4000-8000-0000001202' || lpad(i::text, 2, '0'))::uuid, F, 'hwtest-flag-sp', 1, 11.6, 92.7, g_region, ('2025-03-' || lpad(i::text, 2, '0') || ' 10:00+05:30')::timestamptz, 'verified'
        from generate_series(1, 12) i;
      insert into public.sightings (id, user_id, species_id, count, lat, lng, region_code, observed_at, review_status) values
        ('00000000-0000-4000-8000-000000120301', F, 'hwtest-flag-sp', 1, 11.6, 92.7, g_region, '2025-09-10 10:00+05:30', 'pending'),
        ('00000000-0000-4000-8000-000000120302', F, 'hwtest-flag-sp', 60, 11.6, 92.7, g_region, '2025-03-20 10:00+05:30', 'pending'),
        ('00000000-0000-4000-8000-000000120303', F, any_sp, 1, 20.0, 80.0, g_region, '2025-03-20 10:00+05:30', 'pending'),
        ('00000000-0000-4000-8000-000000120304', F, vu_sp, 1, 11.6, 92.7, g_region, '2025-03-20 10:00+05:30', 'pending'),
        ('00000000-0000-4000-8000-000000120305', F, any_sp, 1, 11.6, 92.7, g_region, '1850-03-20 10:00+05:30', 'pending');
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      select coalesce(jsonb_object_agg(f.sighting_id::text, to_jsonb(f.flags)), '{}') into j from public.review_flags('pending', g_region) f;
      r := r || jsonb_build_object('a','17 v12 flags','t','species not on the region''s checklist is flagged','ok', coalesce(j->'00000000-0000-4000-8000-000000120301' ? 'not_on_checklist', false),'d', coalesce((j->'00000000-0000-4000-8000-000000120301')::text, 'none'));
      r := r || jsonb_build_object('a','17 v12 flags','t','month never recorded before (≥ 10 records) is flagged; usual month is not','ok',
        coalesce(j->'00000000-0000-4000-8000-000000120301' ? 'outside_months', false) and not coalesce(j->'00000000-0000-4000-8000-000000120302' ? 'outside_months', false),'d', '');
      r := r || jsonb_build_object('a','17 v12 flags','t','much higher count than usual is flagged','ok', coalesce(j->'00000000-0000-4000-8000-000000120302' ? 'high_count', false),'d', coalesce((j->'00000000-0000-4000-8000-000000120302')::text, 'none'));
      r := r || jsonb_build_object('a','17 v12 flags','t','location far from the pack''s islands / districts is flagged','ok', coalesce(j->'00000000-0000-4000-8000-000000120303' ? 'far_from_region', false),'d', coalesce((j->'00000000-0000-4000-8000-000000120303')::text, 'none'));
      r := r || jsonb_build_object('a','17 v12 flags','t','sensitive / threatened species without a photo is flagged','ok', coalesce(j->'00000000-0000-4000-8000-000000120304' ? 'rare_no_photo', false),'d', coalesce((j->'00000000-0000-4000-8000-000000120304')::text, 'none'));
      r := r || jsonb_build_object('a','17 v12 flags','t','a date before 1900 is flagged','ok', coalesce(j->'00000000-0000-4000-8000-000000120305' ? 'bad_date', false),'d', '');
      r := r || jsonb_build_object('a','17 v12 flags','t','an ordinary record carries no flag','ok', not (j ? '00000000-0000-4000-8000-000000120104'),'d', coalesce((j->'00000000-0000-4000-8000-000000120104')::text, 'no flags'));
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      begin
        perform * from public.review_flags();
        r := r || jsonb_build_object('a','17 v12 flags','t','observers cannot list the review flags','ok', false,'d', 'allowed');
      exception when others then r := r || jsonb_build_object('a','17 v12 flags','t','observers cannot list the review flags','ok', true,'d', sqlerrm); end;
      select 'high_count' = any(public.sighting_flags('00000000-0000-4000-8000-000000120302')) into b;
      r := r || jsonb_build_object('a','17 v12 flags','t','observers see the flags of their own record','ok', coalesce(b, false),'d', '');
      reset role;

      -- 17d two-reviewer agreement (record 120304: a VU species)
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      perform public.review_observation('00000000-0000-4000-8000-000000120304', 'verify', null, '');
      select review_status = 'pending' and first_verified_by = RV into b from public.sightings where id = '00000000-0000-4000-8000-000000120304';
      r := r || jsonb_build_object('a','17 v12 two reviewers','t','threatened species: the first verification waits for a second reviewer','ok', coalesce(b, false),'d', '');
      begin
        perform public.review_observation('00000000-0000-4000-8000-000000120304', 'verify', null, '');
        r := r || jsonb_build_object('a','17 v12 two reviewers','t','the same reviewer cannot verify twice','ok', false,'d', 'verified');
      exception when others then r := r || jsonb_build_object('a','17 v12 two reviewers','t','the same reviewer cannot verify twice','ok', true,'d', sqlerrm); end;
      begin
        update public.sightings set review_status = 'verified' where id = '00000000-0000-4000-8000-000000120304';
        r := r || jsonb_build_object('a','17 v12 two reviewers','t','a direct status change cannot skip the second reviewer','ok', false,'d', 'verified');
      exception when others then r := r || jsonb_build_object('a','17 v12 two reviewers','t','a direct status change cannot skip the second reviewer','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      perform public.review_observation('00000000-0000-4000-8000-000000120304', 'verify', null, 'Agree');
      select review_status = 'verified' and first_verified_by = RV and reviewed_by = AD into b from public.sightings where id = '00000000-0000-4000-8000-000000120304';
      select count(*) into n from public.observation_reviews where sighting_id = '00000000-0000-4000-8000-000000120304' and action = 'verify';
      r := r || jsonb_build_object('a','17 v12 two reviewers','t','a second, different reviewer makes it verified (both steps in the history)','ok', coalesce(b, false) and n = 2,'d', n || ' verifications');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      update public.sightings set count = 2, first_verified_by = F where id = '00000000-0000-4000-8000-000000120304';
      select review_status = 'pending' and first_verified_by is null into b from public.sightings where id = '00000000-0000-4000-8000-000000120304';
      r := r || jsonb_build_object('a','17 v12 two reviewers','t','an observer''s edit re-opens review and clears the first verification','ok', coalesce(b, false),'d', '');

      -- 17e taxonomy: original name, synonyms, merge / split
      insert into public.sightings (id, user_id, species_id, count, region_code, observed_at) values ('00000000-0000-4000-8000-000000120401', F, 'hwtest-merge-a', 1, g_region, now() - interval '1 day');
      update public.sightings set notes = 'seen well' where id = '00000000-0000-4000-8000-000000120401';
      select original_scientific_name = 'Oldus nomen' and taxonomy_version is not distinct from coalesce((select nullif(pack_note, '') from public.regions where code = g_region), nullif(public.setting('taxonomy_version') #>> '{}', ''))
        into b from public.sightings where id = '00000000-0000-4000-8000-000000120401';
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','each record keeps the name it was entered as and the checklist version','ok', coalesce(b, false),'d', '');
      begin
        insert into public.species_synonyms (synonym, species_id) values ('Fakeus synonymus', any_sp);
        r := r || jsonb_build_object('a','17 v12 taxonomy','t','observers cannot add synonyms','ok', false,'d', 'added');
      exception when others then r := r || jsonb_build_object('a','17 v12 taxonomy','t','observers cannot add synonyms','ok', true,'d', sqlerrm); end;
      begin
        perform public.admin_retaxon('hwtest-merge-a', 'hwtest-merge-b');
        r := r || jsonb_build_object('a','17 v12 taxonomy','t','observers cannot merge species','ok', false,'d', 'merged');
      exception when others then r := r || jsonb_build_object('a','17 v12 taxonomy','t','observers cannot merge species','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', claims_anon, true);
      set local role anon;
      select count(*) into n from public.species_synonyms;
      select count(*) into n2 from public.resolve_species_name('ingerana  charlesdarwini') x where x.species_id = 'minervarya-charlesdarwini';
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','GBIF-check synonyms are seeded and resolve to the pack name','ok',
        n >= 3 and (n2 = 1 or not exists (select 1 from public.species_index where id = 'minervarya-charlesdarwini')),'d', n || ' synonyms');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      begin
        perform public.admin_retaxon('hwtest-merge-a', 'hwtest-merge-b');
        r := r || jsonb_build_object('a','17 v12 taxonomy','t','reviewers cannot merge species (Admin only)','ok', false,'d', 'merged');
      exception when others then r := r || jsonb_build_object('a','17 v12 taxonomy','t','reviewers cannot merge species (Admin only)','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      select public.admin_retaxon('hwtest-merge-a', 'hwtest-merge-b', 'merge', null, 'Revision 2026') into j;
      select species_id = 'hwtest-merge-b' and original_species_id = 'hwtest-merge-a' and original_scientific_name = 'Oldus nomen' into b from public.sightings where id = '00000000-0000-4000-8000-000000120401';
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','merge moves the records and keeps the original identification','ok', coalesce(b, false) and (j->>'observations')::int = 1,'d', j::text);
      select count(*) into n from public.observation_reviews where sighting_id = '00000000-0000-4000-8000-000000120401' and action = 'taxon_change' and to_species_id = 'hwtest-merge-b';
      select count(*) into n2 from public.audit_log where tbl = 'species' and action = 'MERGE' and row_key = 'hwtest-merge-a';
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','merge is written to the review history and the audit log','ok', n = 1 and n2 = 1,'d', n || ' / ' || n2);
      select (select count(*) from public.species_synonyms where synonym = 'Oldus nomen' and species_id = 'hwtest-merge-b') = 1
         and (select not published from public.species where id = 'hwtest-merge-a')
         and exists (select 1 from public.checklist where region_code = g_region and species_id = 'hwtest-merge-b')
         and not exists (select 1 from public.checklist where species_id = 'hwtest-merge-a') into b;
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','merge: old name becomes a synonym, old species unpublished, checklists follow','ok', coalesce(b, false),'d', '');
      select public.admin_retaxon('hwtest-merge-b', 'hwtest-flag-sp', 'split', 'IN-AN-NI', '') into j;
      select species_id = 'hwtest-merge-b' into b from public.sightings where id = '00000000-0000-4000-8000-000000120401';
      r := r || jsonb_build_object('a','17 v12 taxonomy','t','split moves only the records inside the chosen region','ok', coalesce(b, false) and (j->>'observations')::int = 0,'d', j::text);
      reset role;
    exception when others then reset role; r := r || jsonb_build_object('a','17 v12','t','v12 checks','ok', false,'d', sqlerrm); end;

    -- ── v13: reviewer reference photos (cover, pack coverage, own-only edits, storage) ──
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      insert into auth.users (id, email, raw_user_meta_data, aud, role) values
        (R2, 'hwtest.review2@example.invalid', '{"username":"hwtest_rev2"}', 'authenticated', 'authenticated'),
        (OB, 'hwtest.obs@example.invalid', '{"username":"hwtest_obs"}', 'authenticated', 'authenticated');
      update public.profiles set role = 'reviewer' where id = R2;
      update public.profiles set role = 'user' where id = OB;
      select c.species_id into ph_sp from public.checklist c where c.region_code = g_region order by c.species_id limit 1;
      select code into other_reg from public.regions where code <> g_region order by code limit 1;
      -- reviewer 1 adds two photos
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      begin
        insert into public.species_media (id, species_id, kind, url, storage_path, credit, license, added_by) values
          (M1, ph_sp, 'image', 'https://example.org/v13-1.webp', ph_sp || '/v13-1.webp', 'Test Reviewer', 'CC BY 4.0', RV),
          (M3, ph_sp, 'image', 'https://example.org/v13-3.webp', '', 'Test Reviewer', 'CC BY 4.0', RV);
        r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer uploads reference photos with credit and licence','ok', true,'d', '');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer uploads reference photos with credit and licence','ok', false,'d', sqlerrm); end;
      reset role;
      -- reviewer 2 adds a photo and makes it the cover
      perform set_config('request.jwt.claims', json_build_object('sub', R2, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', R2::text, true);
      set local role authenticated;
      begin
        insert into public.species_media (id, species_id, kind, url, credit, added_by, is_cover) values (M2, ph_sp, 'image', 'https://example.org/v13-2.webp', 'Second Reviewer', R2, true);
        r := r || jsonb_build_object('a','18 v13 photos','t','any other reviewer can add photos too (and mark their own as cover)','ok', true,'d', '');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','any other reviewer can add photos too (and mark their own as cover)','ok', false,'d', sqlerrm); end;
      begin
        insert into public.species_media (species_id, kind, url, added_by) values (ph_sp, 'image', 'https://example.org/v13-x.webp', RV);
        r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer cannot upload in another reviewer''s name','ok', false,'d', 'inserted');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer cannot upload in another reviewer''s name','ok', true,'d', sqlerrm); end;
      reset role;
      -- reviewer 1 cannot edit or delete reviewer 2's photo, but can edit and delete their own
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      update public.species_media set credit = 'Stolen' where id = M2; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer cannot edit another reviewer''s photo','ok', n = 0,'d', n || ' rows changed');
      delete from public.species_media where id = M2; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer cannot delete another reviewer''s photo','ok', n = 0,'d', n || ' rows deleted');
      update public.species_media set sort = 5, credit = 'T. Reviewer' where id = M1; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer reorders and edits the credit of their own photo','ok', n = 1,'d', n || ' rows changed');
      delete from public.species_media where id = M3; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','a reviewer deletes their own photo','ok', n = 1,'d', n || ' rows deleted');
      -- one cover per species: reviewer 1 makes their photo the cover, reviewer 2's flag is cleared
      update public.species_media set is_cover = true where id = M1; get diagnostics n = row_count;
      reset role;
      select count(*) into n2 from public.species_media where species_id = ph_sp and is_cover;
      select is_cover into b from public.species_media where id = M1;
      r := r || jsonb_build_object('a','18 v13 photos','t','one cover per species: a new cover replaces the old one','ok', n = 1 and n2 = 1 and coalesce(b, false),'d', n2 || ' cover(s)');
      begin
        insert into public.species_media (species_id, kind, url, added_by, is_cover) values (ph_sp, 'image', 'https://example.org/v13-y.webp', AD, true),
                                                                                       (ph_sp, 'image', 'https://example.org/v13-z.webp', AD, true);
        select count(*) into n2 from public.species_media where species_id = ph_sp and is_cover;
        r := r || jsonb_build_object('a','18 v13 photos','t','two covers in one statement still leave exactly one','ok', n2 = 1,'d', n2 || ' cover(s)');
        delete from public.species_media where url in ('https://example.org/v13-y.webp', 'https://example.org/v13-z.webp');
        update public.species_media set is_cover = true where id = M1;
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','two covers in one statement still leave exactly one','ok', false,'d', sqlerrm); end;
      begin
        insert into public.species_media (species_id, kind, url, added_by, is_cover) values (ph_sp, 'video', 'https://example.org/v13.mp4', AD, true);
        r := r || jsonb_build_object('a','18 v13 photos','t','only a photo can be the cover','ok', false,'d', 'video accepted as cover');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','only a photo can be the cover','ok', true,'d', sqlerrm); end;
      -- the Admin can set any photo as cover and edit anyone's
      perform set_config('request.jwt.claims', json_build_object('sub', AD, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', AD::text, true);
      set local role authenticated;
      update public.species_media set is_cover = true, license = 'CC BY-NC 4.0' where id = M2; get diagnostics n = row_count;
      reset role;
      select (select is_cover from public.species_media where id = M2) and not (select is_cover from public.species_media where id = M1) into b;
      r := r || jsonb_build_object('a','18 v13 photos','t','the Admin can choose any photo as cover and edit any photo','ok', n = 1 and coalesce(b, false),'d', n || ' rows changed');
      -- observers cannot add photos or change the cover
      perform set_config('request.jwt.claims', json_build_object('sub', OB, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', OB::text, true);
      set local role authenticated;
      begin
        insert into public.species_media (species_id, kind, url, added_by) values (ph_sp, 'image', 'https://example.org/v13-obs.webp', OB);
        r := r || jsonb_build_object('a','18 v13 photos','t','observers cannot add reference photos','ok', false,'d', 'inserted');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','observers cannot add reference photos','ok', true,'d', sqlerrm); end;
      update public.species_media set is_cover = true where id = M1; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','observers cannot change the cover','ok', n = 0,'d', n || ' rows changed');
      reset role;
      -- a photo meant for another pack only
      insert into public.species_media (species_id, kind, url, added_by, pack_code) values (ph_sp, 'image', 'https://example.org/v13-other.webp', R2, other_reg);
      -- pack coverage, as a signed-out visitor
      perform set_config('request.jwt.claims', claims_anon, true); perform set_config('request.jwt.claim.sub', '', true);
      set local role anon;
      select p.photos, p.cover_url = 'https://example.org/v13-2.webp' and p.cover_credit = 'Second Reviewer' into n, b from public.pack_photos(g_region) p where p.species_id = ph_sp;
      select count(*) into n2 from public.pack_photos(g_region);
      reset role;
      select count(*) into n3 from public.species_media where species_id = ph_sp and kind = 'image' and (pack_code is null or pack_code = g_region);
      r := r || jsonb_build_object('a','18 v13 photos','t','pack coverage: photo count and cover per species, open to everyone','ok',
        n = n3 and coalesce(b, false) and n2 = (select count(*) from public.checklist where region_code = g_region),
        'd', n || ' photos (expected ' || n3 || '), ' || n2 || ' species');
      select exists (select 1 from public.species_media where url = 'https://example.org/v13-other.webp' and (pack_code is null or pack_code = g_region)) into b;
      r := r || jsonb_build_object('a','18 v13 photos','t','a photo for another pack only is not counted in this pack','ok', not b and n3 = n,'d', '');
      -- audit
      select count(*) filter (where action = 'INSERT' and row_key = M1::text), count(*) filter (where action = 'DELETE' and row_key = M3::text) into n, n2
        from public.audit_log where tbl = 'species_media';
      r := r || jsonb_build_object('a','18 v13 photos','t','every photo upload and delete is in the audit log','ok', n = 1 and n2 = 1,'d', n || ' upload, ' || n2 || ' delete');
      -- storage: reviewers delete only their own files in the species bucket
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      begin
        insert into storage.objects (bucket_id, name, owner) values ('species', ph_sp || '/hwtest-v13.webp', RV);
        r := r || jsonb_build_object('a','18 v13 photos','t','storage: reviewers upload to the species bucket','ok', true,'d', '');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','storage: reviewers upload to the species bucket','ok', false,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', R2, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', R2::text, true);
      set local role authenticated;
      delete from storage.objects where bucket_id = 'species' and name = ph_sp || '/hwtest-v13.webp'; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','storage: a reviewer cannot delete another reviewer''s file','ok', n = 0,'d', n || ' deleted');
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', OB, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', OB::text, true);
      set local role authenticated;
      begin
        insert into storage.objects (bucket_id, name, owner) values ('species', ph_sp || '/hwtest-v13-obs.webp', OB);
        r := r || jsonb_build_object('a','18 v13 photos','t','storage: observers cannot upload species photos','ok', false,'d', 'uploaded');
      exception when others then r := r || jsonb_build_object('a','18 v13 photos','t','storage: observers cannot upload species photos','ok', true,'d', sqlerrm); end;
      reset role;
      perform set_config('request.jwt.claims', json_build_object('sub', RV, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', RV::text, true);
      set local role authenticated;
      delete from storage.objects where bucket_id = 'species' and name = ph_sp || '/hwtest-v13.webp'; get diagnostics n = row_count;
      r := r || jsonb_build_object('a','18 v13 photos','t','storage: a reviewer deletes their own file','ok', n = 1,'d', n || ' deleted');
      reset role;
    exception when others then reset role; r := r || jsonb_build_object('a','18 v13','t','v13 checks','ok', false,'d', sqlerrm); end;


    -- ── v14: share a checklist with co-observers ──
    begin
      reset role;
      perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
      update public.profiles set status = 'approved' where id in (OB, R2);
      perform set_config('request.jwt.claims', json_build_object('sub', OB, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', OB::text, true);
      set local role authenticated;
      insert into public.trips (id, user_id, region_code, started_at, duration_min, observers) values (T14, OB, g_region, now() - interval '2 hours', 60, 1);
      insert into public.sightings (id, trip_id, user_id, species_id, species_text, count, lat, lng) values
        (gen_random_uuid(), T14, OB, any_sp, '', 3, 11.6, 92.7), (gen_random_uuid(), T14, OB, null, 'unidentified skink', 1, 11.6, 92.7);
      select jsonb_object_agg(x.username, x.result) into j from public.share_checklist(T14, array['hwtest_rev2', '@HWTEST_REV2', 'no_such_user_x', 'hwtest_obs']) x;
      r := r || jsonb_build_object('a','19 v14 share','t','the owner shares a checklist by username (unknown names and self are reported, not added)','ok',
        j->>'hwtest_rev2' in ('added','already') and j->>'no_such_user_x' = 'not_found' and j->>'hwtest_obs' = 'self','d', j::text);
      reset role;
      select observers into n from public.trips where id = T14;
      r := r || jsonb_build_object('a','19 v14 share','t','co-observers count as observers','ok', n = 2,'d', n || ' observers');
      -- someone else cannot share it
      perform set_config('request.jwt.claims', json_build_object('sub', F, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', F::text, true);
      set local role authenticated;
      begin
        perform public.share_checklist(T14, array['hwtest_rev2']);
        r := r || jsonb_build_object('a','19 v14 share','t','only the owner can share a checklist','ok', false,'d', 'shared');
      exception when others then r := r || jsonb_build_object('a','19 v14 share','t','only the owner can share a checklist','ok', true,'d', sqlerrm); end;
      select count(*) into n from public.shared_with_me('pending');
      r := r || jsonb_build_object('a','19 v14 share','t','people it was not shared with see no invitation','ok', n = 0,'d', n || ' rows');
      begin
        perform public.accept_shared_checklist(T14);
        r := r || jsonb_build_object('a','19 v14 share','t','people it was not shared with cannot accept it','ok', false,'d', 'accepted');
      exception when others then r := r || jsonb_build_object('a','19 v14 share','t','people it was not shared with cannot accept it','ok', true,'d', sqlerrm); end;
      reset role;
      -- the co-observer sees it and accepts: their own copy
      perform set_config('request.jwt.claims', json_build_object('sub', R2, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', R2::text, true);
      set local role authenticated;
      select count(*), max(jsonb_array_length(species)) into n, n2 from public.shared_with_me('pending') where trip_id = T14;
      r := r || jsonb_build_object('a','19 v14 share','t','the co-observer sees the invitation with its species','ok', n = 1 and n2 = 2,'d', n || ' / ' || n2);
      c14 := public.accept_shared_checklist(T14);
      select count(*) into n from public.trips where id = c14 and user_id = R2 and shared_from = T14;
      select count(*) into n2 from public.sightings where trip_id = c14 and user_id = R2 and review_status = 'pending';
      r := r || jsonb_build_object('a','19 v14 share','t','accepting makes the co-observer''s own copy (checklist + observations, pending review)','ok', n = 1 and n2 = 2,'d', n || ' trip, ' || n2 || ' obs');
      r := r || jsonb_build_object('a','19 v14 share','t','accepting twice does not copy twice','ok', public.accept_shared_checklist(T14) = c14,'d', '');
      begin
        update public.trips set notes = 'hijack' where id = T14; get diagnostics n = row_count;
        r := r || jsonb_build_object('a','19 v14 share','t','the co-observer cannot change the owner''s checklist','ok', n = 0,'d', n || ' rows');
      exception when others then r := r || jsonb_build_object('a','19 v14 share','t','the co-observer cannot change the owner''s checklist','ok', true,'d', sqlerrm); end;
      reset role;
      select count(*) into n from public.sightings where trip_id = T14 and user_id = OB;
      r := r || jsonb_build_object('a','19 v14 share','t','the owner''s records stay theirs','ok', n = 2,'d', n || ' obs');
    exception when others then reset role; r := r || jsonb_build_object('a','19 v14','t','v14 checks','ok', false,'d', sqlerrm); end;

    raise exception 'HW_SELFTEST_DONE';
  exception when others then
    if sqlerrm <> 'HW_SELFTEST_DONE' then
      r := r || jsonb_build_object('a','!! error','t','test run stopped unexpectedly','ok', false,'d', sqlerrm);
    end if;
  end;
  return query select x->>'a', x->>'t', (x->>'ok')::boolean, x->>'d' from jsonb_array_elements(r) x;
end $$;
revoke all on function public.hw_selftest() from public, anon, authenticated;

select * from public.hw_selftest();
