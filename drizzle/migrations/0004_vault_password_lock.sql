CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- One vault password per person. Only the functions below touch this table.
CREATE TABLE public.vault_locks (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- A short-lived pass, given to one sign-in session after the right password. An open page keeps renewing it.
CREATE TABLE public.vault_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vault_unlocks_user_session_idx ON public.vault_unlocks (user_id, session_id);

REVOKE ALL ON public.vault_locks, public.vault_unlocks FROM anon, authenticated;
GRANT ALL ON public.vault_locks, public.vault_unlocks TO service_role;
ALTER TABLE public.vault_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_unlocks ENABLE ROW LEVEL SECURITY;

-- True when the caller has no vault password, or this session holds a live pass.
CREATE FUNCTION public.vault_is_open()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.vault_locks l WHERE l.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.vault_unlocks u
      WHERE u.user_id = auth.uid()
        AND u.session_id = (auth.jwt() ->> 'session_id')
        AND u.expires_at > now()
    );
$$;

CREATE FUNCTION public.vault_has_password()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.vault_locks l WHERE l.user_id = auth.uid());
$$;

-- bcrypt reads at most 72 bytes, so longer passwords are refused instead of silently cut.
CREATE FUNCTION public.vault_password_ok(_password text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT _password IS NOT NULL AND char_length(_password) >= 8 AND octet_length(_password) <= 72;
$$;

-- Counts the try first, then compares, under a row lock: parallel guesses cannot slip past the limit.
CREATE FUNCTION public.vault_check_password(_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _limit constant integer := 5;
  _window constant interval := interval '15 minutes';
  _row public.vault_locks;
BEGIN
  UPDATE public.vault_locks l SET
    attempts = CASE WHEN l.window_start < now() - _window THEN 1 ELSE l.attempts + 1 END,
    window_start = CASE WHEN l.window_start < now() - _window OR l.attempts = 0 THEN now() ELSE l.window_start END
  WHERE l.user_id = auth.uid()
  RETURNING * INTO _row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_set');
  END IF;
  IF _row.attempts > _limit THEN
    RETURN jsonb_build_object('status', 'blocked', 'retry_seconds',
      greatest(1, ceil(extract(epoch FROM _row.window_start + _window - now())))::integer);
  END IF;
  IF _password IS NULL OR _row.password_hash <> extensions.crypt(_password, _row.password_hash) THEN
    RETURN jsonb_build_object('status', 'wrong', 'attempts_left', _limit - _row.attempts);
  END IF;
  UPDATE public.vault_locks SET attempts = 0 WHERE user_id = _row.user_id;
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

CREATE FUNCTION public.vault_grant_unlock()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _session text := auth.jwt() ->> 'session_id';
  _id uuid;
BEGIN
  IF auth.uid() IS NULL OR _session IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  DELETE FROM public.vault_unlocks WHERE user_id = auth.uid() AND expires_at <= now();
  INSERT INTO public.vault_unlocks (user_id, session_id, expires_at)
  VALUES (auth.uid(), _session, now() + interval '15 minutes')
  RETURNING id INTO _id;
  RETURN jsonb_build_object('status', 'ok', 'unlock_id', _id);
END;
$$;

CREATE FUNCTION public.set_vault_password(_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF NOT public.vault_password_ok(_password) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  INSERT INTO public.vault_locks (user_id, password_hash)
  VALUES (auth.uid(), extensions.crypt(_password, extensions.gen_salt('bf', 11)))
  ON CONFLICT (user_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'already_set');
  END IF;
  RETURN public.vault_grant_unlock();
END;
$$;

CREATE FUNCTION public.unlock_vault(_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _result jsonb := public.vault_check_password(_password);
BEGIN
  IF _result ->> 'status' <> 'ok' THEN
    RETURN _result;
  END IF;
  RETURN public.vault_grant_unlock();
END;
$$;

-- The old password is always checked first. A change ends every open pass, on every device.
CREATE FUNCTION public.change_vault_password(_old_password text, _new_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _result jsonb;
BEGIN
  IF NOT public.vault_password_ok(_new_password) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  _result := public.vault_check_password(_old_password);
  IF _result ->> 'status' <> 'ok' THEN
    RETURN _result;
  END IF;
  UPDATE public.vault_locks
  SET password_hash = extensions.crypt(_new_password, extensions.gen_salt('bf', 11)), updated_at = now()
  WHERE user_id = auth.uid();
  DELETE FROM public.vault_unlocks WHERE user_id = auth.uid();
  RETURN _result;
END;
$$;

CREATE FUNCTION public.extend_vault_unlock(_unlock_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.vault_unlocks SET expires_at = now() + interval '15 minutes'
  WHERE id = _unlock_id AND user_id = auth.uid()
    AND session_id = (auth.jwt() ->> 'session_id') AND expires_at > now();
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.lock_vault(_unlock_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.vault_unlocks WHERE id = _unlock_id AND user_id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION
  public.vault_is_open(), public.vault_has_password(), public.vault_password_ok(text),
  public.vault_check_password(text), public.vault_grant_unlock(), public.set_vault_password(text),
  public.unlock_vault(text), public.change_vault_password(text, text),
  public.extend_vault_unlock(uuid), public.lock_vault(uuid)
FROM public, anon, authenticated;

-- vault_check_password and vault_grant_unlock stay internal: only the functions above call them.
GRANT EXECUTE ON FUNCTION
  public.vault_is_open(), public.vault_has_password(), public.set_vault_password(text),
  public.unlock_vault(text), public.change_vault_password(text, text),
  public.extend_vault_unlock(uuid), public.lock_vault(uuid)
TO authenticated;

-- Added on top of the own-items-only rules: both must pass.
CREATE POLICY "Vault must be unlocked" ON public.folders AS RESTRICTIVE
  FOR ALL TO authenticated USING ((select public.vault_is_open())) WITH CHECK ((select public.vault_is_open()));
CREATE POLICY "Vault must be unlocked" ON public.links AS RESTRICTIVE
  FOR ALL TO authenticated USING ((select public.vault_is_open())) WITH CHECK ((select public.vault_is_open()));