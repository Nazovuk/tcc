-- V1.1 multi-device cloud conflict policy.
-- Completed workout history remains append-only; this migration only narrows
-- mutable cloud_user_state writes to explicit, server-revisioned domains.

alter table public.cloud_user_state
  add column if not exists state_domain_revisions jsonb not null default '{}'::jsonb;

alter table public.body_measurements
  add column if not exists measurement_payload jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cloud_user_state_domain_revisions_object'
      and conrelid = 'public.cloud_user_state'::regclass
  ) then
    alter table public.cloud_user_state
      add constraint cloud_user_state_domain_revisions_object
      check (jsonb_typeof(state_domain_revisions) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'body_measurements_payload_object'
      and conrelid = 'public.body_measurements'::regclass
  ) then
    alter table public.body_measurements
      add constraint body_measurements_payload_object
      check (jsonb_typeof(measurement_payload) = 'object');
  end if;
end $$;

-- Existing state remains readable. New writes initialise a revision only for
-- domains actually changed, so this backfill is safe for already-synced users.
update public.cloud_user_state
set state_domain_revisions = '{}'::jsonb
where state_domain_revisions is null
   or jsonb_typeof(state_domain_revisions) <> 'object';

create or replace function public.apply_cloud_state_patch(
  p_patch jsonb,
  p_expected_revisions jsonb,
  p_last_successful_sync_at timestamptz default null
)
returns table (
  applied_domains text[],
  conflict_domains text[],
  state_domain_revisions jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_payload jsonb;
  v_revisions jsonb;
  v_domain text;
  v_value jsonb;
  v_expected_text text;
  v_current_text text;
  v_expected bigint;
  v_current bigint;
  v_setting_key text;
  v_applied text[] := array[]::text[];
  v_conflicts text[] := array[]::text[];
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_patch, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_expected_revisions, '{}'::jsonb)) <> 'object' then
    raise exception 'Cloud patch must be an object.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(p_patch) as candidate(domain)
    where candidate.domain not in (
      'schema', 'programme', 'progression', 'exercise-notes', 'deload-dates',
      'body-goal', 'user-profile', 'visual-progress', 'ai-coach-preferences'
    )
      and (candidate.domain not like 'settings:%' or length(candidate.domain) <= length('settings:'))
  ) then
    raise exception 'Unsupported cloud state domain.' using errcode = '22023';
  end if;

  select state_payload, state_domain_revisions
  into v_payload, v_revisions
  from public.cloud_user_state
  where user_id = v_user_id
  for update;

  if not found then
    insert into public.cloud_user_state (
      user_id,
      migration_status,
      cloud_schema_version,
      state_payload,
      state_domain_revisions,
      last_successful_sync_at
    ) values (
      v_user_id,
      'complete',
      2,
      '{}'::jsonb,
      '{}'::jsonb,
      p_last_successful_sync_at
    )
    returning state_payload, state_domain_revisions into v_payload, v_revisions;
  end if;

  v_payload := coalesce(v_payload, '{}'::jsonb);
  v_revisions := case when jsonb_typeof(v_revisions) = 'object' then v_revisions else '{}'::jsonb end;

  for v_domain, v_value in select key, value from jsonb_each(coalesce(p_patch, '{}'::jsonb)) loop
    v_expected_text := p_expected_revisions ->> v_domain;
    v_current_text := v_revisions ->> v_domain;
    v_expected := case when coalesce(v_expected_text, '') ~ '^[0-9]+$' then v_expected_text::bigint else 0 end;
    v_current := case when coalesce(v_current_text, '') ~ '^[0-9]+$' then v_current_text::bigint else 0 end;

    if v_expected <> v_current then
      v_conflicts := array_append(v_conflicts, v_domain);
      continue;
    end if;

    if v_domain = 'schema' then
      v_payload := jsonb_set(v_payload, '{schemaVersion}', v_value, true);
    elsif v_domain = 'programme' then
      if jsonb_typeof(v_value) <> 'object' or not (v_value ? 'programmes') or not (v_value ? 'activeProgrammeId') then
        raise exception 'Programme patch is incomplete.' using errcode = '22023';
      end if;
      v_payload := jsonb_set(v_payload, '{programmes}', v_value -> 'programmes', true);
      v_payload := jsonb_set(v_payload, '{activeProgrammeId}', v_value -> 'activeProgrammeId', true);
    elsif v_domain like 'settings:%' then
      v_setting_key := substring(v_domain from length('settings:') + 1);
      v_payload := jsonb_set(v_payload, array['settings', v_setting_key], v_value, true);
    elsif v_domain = 'progression' then
      v_payload := jsonb_set(v_payload, '{progression}', v_value, true);
    elsif v_domain = 'exercise-notes' then
      v_payload := jsonb_set(v_payload, '{exerciseNotes}', v_value, true);
    elsif v_domain = 'deload-dates' then
      v_payload := jsonb_set(v_payload, '{deloadDates}', v_value, true);
    elsif v_domain = 'body-goal' then
      v_payload := jsonb_set(v_payload, '{bodyGoal}', v_value, true);
    elsif v_domain = 'user-profile' then
      v_payload := jsonb_set(v_payload, '{userProfile}', v_value, true);
    elsif v_domain = 'visual-progress' then
      v_payload := jsonb_set(v_payload, '{visualProgress}', v_value, true);
    elsif v_domain = 'ai-coach-preferences' then
      v_payload := jsonb_set(v_payload, '{aiCoachPreferences}', v_value, true);
    end if;

    v_revisions := jsonb_set(v_revisions, array[v_domain], to_jsonb(v_current + 1), true);
    v_applied := array_append(v_applied, v_domain);
  end loop;

  if cardinality(v_applied) > 0 then
    update public.cloud_user_state
    set state_payload = v_payload,
        state_domain_revisions = v_revisions,
        cloud_schema_version = greatest(cloud_schema_version, 2),
        migration_status = 'complete',
        last_successful_sync_at = coalesce(p_last_successful_sync_at, timezone('utc'::text, now()))
    where user_id = v_user_id;
  end if;

  applied_domains := v_applied;
  conflict_domains := v_conflicts;
  state_domain_revisions := v_revisions;
  return next;
end;
$$;

revoke all on function public.apply_cloud_state_patch(jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.apply_cloud_state_patch(jsonb, jsonb, timestamptz) to authenticated;

create or replace function public.append_cloud_workout_history(
  p_sessions jsonb,
  p_results jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_session jsonb;
  v_result jsonb;
  v_source_session_id uuid;
  v_session_id uuid;
  v_session_ids jsonb := '{}'::jsonb;
  v_completed_at timestamptz;
  v_existing_client_result_id text;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_sessions, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_results, '[]'::jsonb)) <> 'array' then
    raise exception 'Cloud history input must use arrays.' using errcode = '22023';
  end if;

  for v_session in select value from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) loop
    v_source_session_id := (v_session ->> 'id')::uuid;
    v_completed_at := nullif(v_session ->> 'completed_at', '')::timestamptz;

    -- Lock the logical programme-day identity even when no row exists yet.
    -- This closes the concurrent first-insert race between stale devices.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        v_user_id::text || ':' || (v_session ->> 'template_id') || ':' || (v_session ->> 'workout_date'),
        0
      )
    );

    select id into v_session_id
    from public.workout_sessions
    where user_id = v_user_id
      and template_id = v_session ->> 'template_id'
      and workout_date = (v_session ->> 'workout_date')::date
    order by created_at asc
    limit 1
    for update;

    if not found then
      v_session_id := v_source_session_id;
      insert into public.workout_sessions (
        id, user_id, client_id, template_id, workout_date, readiness,
        completed, session_payload, completed_at
      ) values (
        v_session_id, v_user_id, v_session ->> 'client_id', v_session ->> 'template_id',
        (v_session ->> 'workout_date')::date, coalesce(v_session -> 'readiness', '{}'::jsonb),
        coalesce((v_session ->> 'completed')::boolean, false),
        coalesce(v_session -> 'session_payload', '{}'::jsonb), v_completed_at
      );
    else
      update public.workout_sessions
      set completed = completed or coalesce((v_session ->> 'completed')::boolean, false),
          completed_at = case
            when v_completed_at is null then completed_at
            when completed_at is null then v_completed_at
            else greatest(completed_at, v_completed_at)
          end
      where id = v_session_id;
    end if;

    v_session_ids := jsonb_set(v_session_ids, array[v_source_session_id::text], to_jsonb(v_session_id::text), true);
  end loop;

  for v_result in select value from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    v_session_id := nullif(v_session_ids ->> (v_result ->> 'session_id'), '')::uuid;
    if v_session_id is null then
      raise exception 'Cloud result references an unknown session.' using errcode = '22023';
    end if;

    select client_result_id into v_existing_client_result_id
    from public.exercise_results
      where user_id = v_user_id
        and session_id = v_session_id
        and exercise_id = v_result ->> 'exercise_id'
      order by created_at asc
      limit 1
      for update;

    if not found then
      insert into public.exercise_results (
        id, user_id, session_id, client_result_id, exercise_id, legacy_exercise_id,
        result_status, target_weight_kg, next_weight_kg, completed_at, result_payload
      ) values (
        (v_result ->> 'id')::uuid, v_user_id, v_session_id, v_result ->> 'client_result_id',
        v_result ->> 'exercise_id', nullif(v_result ->> 'legacy_exercise_id', ''),
        v_result ->> 'result_status', (v_result ->> 'target_weight_kg')::numeric,
        (v_result ->> 'next_weight_kg')::numeric, (v_result ->> 'completed_at')::timestamptz,
        coalesce(v_result -> 'result_payload', '{}'::jsonb)
      );
    elsif v_existing_client_result_id = v_result ->> 'client_result_id' then
      update public.exercise_results
      set result_status = v_result ->> 'result_status',
          target_weight_kg = (v_result ->> 'target_weight_kg')::numeric,
          next_weight_kg = (v_result ->> 'next_weight_kg')::numeric,
          completed_at = (v_result ->> 'completed_at')::timestamptz,
          result_payload = coalesce(v_result -> 'result_payload', '{}'::jsonb)
      where user_id = v_user_id
        and session_id = v_session_id
        and client_result_id = v_existing_client_result_id;
    end if;
  end loop;
end;
$$;

revoke all on function public.append_cloud_workout_history(jsonb, jsonb) from public, anon;
grant execute on function public.append_cloud_workout_history(jsonb, jsonb) to authenticated;
