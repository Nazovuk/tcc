-- Add the bounded one-day reschedule domain to the existing cloud CAS RPC.
-- This is additive: no table, row, grant or direct-DML policy is changed.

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
      'body-goal', 'user-profile', 'initial-assessment', 'equipment-profiles',
      'visual-progress', 'ai-coach-preferences', 'schedule'
    )
      and (candidate.domain not like 'settings:%' or length(candidate.domain) <= length('settings:'))
  ) then
    raise exception 'Unsupported cloud state domain.' using errcode = '22023';
  end if;

  select cus.state_payload, cus.state_domain_revisions
  into v_payload, v_revisions
  from public.cloud_user_state as cus
  where cus.user_id = v_user_id
  for update;

  if not found then
    insert into public.cloud_user_state as cus (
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
    returning cus.state_payload, cus.state_domain_revisions into v_payload, v_revisions;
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
    elsif v_domain = 'initial-assessment' then
      v_payload := jsonb_set(v_payload, '{initialAssessment}', v_value, true);
    elsif v_domain = 'equipment-profiles' then
      v_payload := jsonb_set(v_payload, '{equipmentProfiles}', v_value, true);
    elsif v_domain = 'visual-progress' then
      v_payload := jsonb_set(v_payload, '{visualProgress}', v_value, true);
    elsif v_domain = 'ai-coach-preferences' then
      v_payload := jsonb_set(v_payload, '{aiCoachPreferences}', v_value, true);
    elsif v_domain = 'schedule' then
      v_payload := jsonb_set(v_payload, '{workoutReschedules}', v_value, true);
    end if;

    v_revisions := jsonb_set(v_revisions, array[v_domain], to_jsonb(v_current + 1), true);
    v_applied := array_append(v_applied, v_domain);
  end loop;

  if cardinality(v_applied) > 0 then
    update public.cloud_user_state as cus
    set state_payload = v_payload,
        state_domain_revisions = v_revisions,
        cloud_schema_version = greatest(cus.cloud_schema_version, 2),
        migration_status = 'complete',
        last_successful_sync_at = coalesce(p_last_successful_sync_at, timezone('utc'::text, now()))
    where cus.user_id = v_user_id;
  end if;

  applied_domains := v_applied;
  conflict_domains := v_conflicts;
  state_domain_revisions := v_revisions;
  return next;
end;
$$;

revoke all on function public.apply_cloud_state_patch(jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.apply_cloud_state_patch(jsonb, jsonb, timestamptz) to authenticated;
