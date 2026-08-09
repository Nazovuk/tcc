-- Enforce the RPC-only mutation boundary after the domain-revision application
-- release is active. Keeping this separate avoids breaking the previous client
-- during the additive migration-before-deploy window.

revoke insert, update, delete on table public.cloud_user_state from authenticated;
grant select on table public.cloud_user_state to authenticated;

revoke insert, update, delete on table public.workout_sessions, public.exercise_results from authenticated;
grant select on table public.workout_sessions, public.exercise_results to authenticated;
