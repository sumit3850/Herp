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
  claims_anon constant text := '{"role":"anon"}';
begin
  begin  -- everything below is undone by the exception at the end
    -- ── fixtures (as the database owner) ────────────────────────────────────
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    select c.region_code, s.pack_id into g_region, g_pack
      from public.checklist c join public.species s on s.id = c.species_id
      where c.region_code like '%-%' group by 1, 2 order by count(*) desc limit 1;
    select id into other_sp from public.species where pack_id <> g_pack limit 1;
    select id into sens_sp from public.species where sensitive limit 1;
    select id into any_sp from public.species limit 1;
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
