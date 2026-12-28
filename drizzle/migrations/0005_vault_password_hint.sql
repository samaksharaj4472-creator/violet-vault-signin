ALTER TABLE public.vault_locks ADD COLUMN hint text CHECK (char_length(hint) BETWEEN 1 AND 120);

-- The hint shows while the vault is locked, so it may never contain the password itself.
CREATE FUNCTION public.vault_hint_problem(_hint text, _password text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN _hint IS NULL THEN NULL
    WHEN char_length(_hint) > 120 THEN 'hint_too_long'
    WHEN position(lower(_password) IN lower(_hint)) > 0 THEN 'hint_reveals'
  END;
$$;

CREATE FUNCTION public.vault_password_hint()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT l.hint FROM public.vault_locks l WHERE l.user_id = auth.uid();
$$;

CREATE FUNCTION public.set_vault_hint(_password text, _hint text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _clean text := nullif(btrim(_hint), '');
  _result jsonb := public.vault_check_password(_password);
  _problem text;
BEGIN
  IF _result ->> 'status' <> 'ok' THEN
    RETURN _result;
  END IF;
  _problem := public.vault_hint_problem(_clean, _password);
  IF _problem IS NOT NULL THEN
    RETURN jsonb_build_object('status', _problem);
  END IF;
  UPDATE public.vault_locks SET hint = _clean, updated_at = now() WHERE user_id = auth.uid();
  RETURN _result;
END;
$$;

-- Same functions as before with an optional hint: calls without one keep working.
DROP FUNCTION public.set_vault_password(text);
CREATE FUNCTION public.set_vault_password(_password text, _hint text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _clean text := nullif(btrim(_hint), '');
  _problem text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF NOT public.vault_password_ok(_password) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  _problem := public.vault_hint_problem(_clean, _password);
  IF _problem IS NOT NULL THEN
    RETURN jsonb_build_object('status', _problem);
  END IF;
  INSERT INTO public.vault_locks (user_id, password_hash, hint)
  VALUES (auth.uid(), extensions.crypt(_password, extensions.gen_salt('bf', 11)), _clean)
  ON CONFLICT (user_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'already_set');
  END IF;
  RETURN public.vault_grant_unlock();
END;
$$;

-- The hint is always replaced, because the old one described the old password.
DROP FUNCTION public.change_vault_password(text, text);
CREATE FUNCTION public.change_vault_password(_old_password text, _new_password text, _hint text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _clean text := nullif(btrim(_hint), '');
  _problem text;
  _result jsonb;
BEGIN
  IF NOT public.vault_password_ok(_new_password) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;
  _problem := public.vault_hint_problem(_clean, _new_password);
  IF _problem IS NOT NULL THEN
    RETURN jsonb_build_object('status', _problem);
  END IF;
  _result := public.vault_check_password(_old_password);
  IF _result ->> 'status' <> 'ok' THEN
    RETURN _result;
  END IF;
  UPDATE public.vault_locks
  SET password_hash = extensions.crypt(_new_password, extensions.gen_salt('bf', 11)), hint = _clean, updated_at = now()
  WHERE user_id = auth.uid();
  DELETE FROM public.vault_unlocks WHERE user_id = auth.uid();
  RETURN _result;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.vault_hint_problem(text, text), public.vault_password_hint(), public.set_vault_hint(text, text),
  public.set_vault_password(text, text), public.change_vault_password(text, text, text)
FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.vault_password_hint(), public.set_vault_hint(text, text),
  public.set_vault_password(text, text), public.change_vault_password(text, text, text)
TO authenticated;