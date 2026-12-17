-- =============================================================================
--  constraints.sql : à AJOUTER À LA FIN de la migration initiale
--  (prisma migrate dev --create-only --name init, puis coller ce fichier à la
--  suite de migration.sql). Prisma ne sait pas exprimer ces règles ; elles
--  protègent la base même si le code applicatif a un bug.
--  Cibles : PostgreSQL 15+.
-- =============================================================================

-- -----------------------------------------------------------------------------
--  users
-- -----------------------------------------------------------------------------
ALTER TABLE users
  ADD CONSTRAINT users_display_name_len
    CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 24),
  ADD CONSTRAINT users_email_lowercase
    CHECK (email IS NULL OR email = lower(email)),
  -- Un invité n'a pas d'e-mail ; un compte en a un (sauf s'il est anonymisé).
  ADD CONSTRAINT users_email_by_kind
    CHECK (
      (kind = 'GUEST'   AND email IS NULL)
        OR (kind = 'ACCOUNT' AND email IS NOT NULL)
        OR anonymized_at IS NOT NULL
      ),
  ADD CONSTRAINT users_upgraded_is_account
    CHECK (upgraded_at IS NULL OR kind = 'ACCOUNT');

-- -----------------------------------------------------------------------------
--  credentials, sessions
-- -----------------------------------------------------------------------------
ALTER TABLE credentials
  -- Un hash de mot de passe si et seulement si le fournisseur est PASSWORD.
  ADD CONSTRAINT credentials_secret_by_provider
    CHECK ((provider = 'PASSWORD') = (secret_hash IS NOT NULL));

ALTER TABLE sessions
  ADD CONSTRAINT sessions_token_hash_len CHECK (octet_length(token_hash) = 32),
  ADD CONSTRAINT sessions_expiry_after_creation CHECK (expires_at > created_at);

-- -----------------------------------------------------------------------------
--  puzzles, puzzle_colors
-- -----------------------------------------------------------------------------
ALTER TABLE puzzles
  ADD CONSTRAINT puzzles_slug_format
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT puzzles_version_positive CHECK (version >= 1),
  ADD CONSTRAINT puzzles_difficulty_range CHECK (difficulty BETWEEN 1 AND 5),
  ADD CONSTRAINT puzzles_dimensions_range
    CHECK (width BETWEEN 8 AND 128 AND height BETWEEN 8 AND 128),
  ADD CONSTRAINT puzzles_color_count_range CHECK (color_count BETWEEN 1 AND 35),
  ADD CONSTRAINT puzzles_grid_length
    CHECK (char_length(target_grid) = width * height),
  -- Chaque caractère de la grille appartient à "0" + les color_count premiers
  -- chiffres/lettres : translate() supprime les caractères autorisés, il ne doit
  -- rien rester.
  ADD CONSTRAINT puzzles_grid_alphabet
    CHECK (translate(target_grid,
                     substr('0123456789abcdefghijklmnopqrstuvwxyz', 1, color_count + 1),
                     '') = ''),
  ADD CONSTRAINT puzzles_paintable_cells_matches_grid
    CHECK (paintable_cells = char_length(replace(target_grid, '0', ''))
      AND paintable_cells >= 1),
  ADD CONSTRAINT puzzles_content_hash_format
    CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT puzzles_published_at_by_status
    CHECK ((status = 'DRAFT') = (published_at IS NULL)),
  ADD CONSTRAINT puzzles_retired_at_by_status
    CHECK ((status = 'RETIRED') = (retired_at IS NOT NULL));

ALTER TABLE puzzle_colors
  ADD CONSTRAINT puzzle_colors_number_range CHECK (number BETWEEN 1 AND 35),
  ADD CONSTRAINT puzzle_colors_hex_format CHECK (hex ~ '^#[0-9A-F]{6}$');

-- Un puzzle publié est figé. Transitions autorisées : DRAFT -> PUBLISHED -> RETIRED.
-- À la publication, la palette doit être complète : numéros 1..color_count, sans trou.
CREATE FUNCTION puzzles_guard() RETURNS trigger AS $$
DECLARE
  n_colors integer;
  max_number integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'puzzle % is published: it cannot be deleted (retire it instead)', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status <> 'DRAFT' AND (
    NEW.slug           IS DISTINCT FROM OLD.slug
      OR NEW.version        IS DISTINCT FROM OLD.version
      OR NEW.title          IS DISTINCT FROM OLD.title
      OR NEW.width          IS DISTINCT FROM OLD.width
      OR NEW.height         IS DISTINCT FROM OLD.height
      OR NEW.color_count    IS DISTINCT FROM OLD.color_count
      OR NEW.paintable_cells IS DISTINCT FROM OLD.paintable_cells
      OR NEW.target_grid    IS DISTINCT FROM OLD.target_grid
      OR NEW.content_hash   IS DISTINCT FROM OLD.content_hash
    ) THEN
    RAISE EXCEPTION 'puzzle % is published: its content is immutable (publish a new version)', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NOT ((OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED')
      OR (OLD.status = 'PUBLISHED' AND NEW.status = 'RETIRED')) THEN
    RAISE EXCEPTION 'puzzle %: invalid status transition % -> %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED' THEN
    SELECT count(*), coalesce(max(number), 0)
    INTO n_colors, max_number
    FROM puzzle_colors WHERE puzzle_id = NEW.id;
    IF n_colors <> NEW.color_count OR max_number <> NEW.color_count THEN
      RAISE EXCEPTION 'puzzle %: palette incomplete (% colors found, % expected, numbered 1..%)',
        NEW.id, n_colors, NEW.color_count, NEW.color_count
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER puzzles_guard_trg
  BEFORE UPDATE OR DELETE ON puzzles
  FOR EACH ROW EXECUTE FUNCTION puzzles_guard();

-- La palette d'un puzzle publié ne se modifie pas.
CREATE FUNCTION puzzle_colors_guard() RETURNS trigger AS $$
DECLARE
  parent_status puzzle_status;
  parent_id uuid;
BEGIN
  parent_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.puzzle_id ELSE NEW.puzzle_id END;
  SELECT status INTO parent_status FROM puzzles WHERE id = parent_id;
  -- Parent absent : suppression en cascade d'un brouillon, ou erreur de clé
  -- étrangère signalée par ailleurs.
  IF parent_status IS NOT NULL AND parent_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'puzzle % is published: its palette is immutable', parent_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER puzzle_colors_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON puzzle_colors
  FOR EACH ROW EXECUTE FUNCTION puzzle_colors_guard();

-- -----------------------------------------------------------------------------
--  rooms
-- -----------------------------------------------------------------------------
ALTER TABLE rooms
  -- Alphabet Crockford base32 sans I, L, O, U.
  ADD CONSTRAINT rooms_code_format CHECK (code ~ '^[0-9A-HJKMNP-TV-Z]{6}$'),
  ADD CONSTRAINT rooms_max_players_range CHECK (max_players BETWEEN 1 AND 16),
  ADD CONSTRAINT rooms_counters_non_negative
    CHECK (epoch >= 0 AND persisted_seq >= 0 AND correct_cells >= 0),
  -- closed_at est renseigné si et seulement si la salle n'est plus ACTIVE.
  ADD CONSTRAINT rooms_closed_at_by_status
    CHECK ((status = 'ACTIVE') = (closed_at IS NULL)),
  ADD CONSTRAINT rooms_purge_only_when_closed
    CHECK (journal_purged_at IS NULL OR status <> 'ACTIVE');

-- Identité de la salle immuable ; une salle fermée ne se rouvre pas.
CREATE FUNCTION rooms_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.id        IS DISTINCT FROM OLD.id
    OR NEW.code      IS DISTINCT FROM OLD.code
    OR NEW.puzzle_id IS DISTINCT FROM OLD.puzzle_id
    OR NEW.mode      IS DISTINCT FROM OLD.mode THEN
    RAISE EXCEPTION 'room %: id, code, puzzle and mode are immutable', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'ACTIVE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'room %: a closed room cannot change status (% -> %)', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  -- La séquence persistée ne recule jamais.
  IF NEW.persisted_seq < OLD.persisted_seq THEN
    RAISE EXCEPTION 'room %: persisted_seq cannot decrease (% -> %)', OLD.id, OLD.persisted_seq, NEW.persisted_seq
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER rooms_guard_trg
  BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION rooms_guard();

-- -----------------------------------------------------------------------------
--  room_participants
-- -----------------------------------------------------------------------------
ALTER TABLE room_participants
  ADD CONSTRAINT room_participants_display_name_len
    CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 24),
  ADD CONSTRAINT room_participants_color_slot_range CHECK (color_slot BETWEEN 0 AND 15),
  -- user_id est null si et seulement si c'est le bot.
  ADD CONSTRAINT room_participants_bot_has_no_user
    CHECK ((kind = 'BOT') = (user_id IS NULL)),
  -- Le bot est toujours PLAYER (jamais hôte) et arrive par la méthode BOT, et réciproquement.
  ADD CONSTRAINT room_participants_bot_is_player
    CHECK (kind = 'HUMAN' OR role = 'PLAYER'),
  ADD CONSTRAINT room_participants_join_method_bot
    CHECK ((kind = 'BOT') = (join_method = 'BOT')),
  -- status ACTIVE si et seulement si left_at est null.
  ADD CONSTRAINT room_participants_left_at_by_status
    CHECK ((status = 'ACTIVE') = (left_at IS NULL)),
  -- Un participant parti ou exclu n'est plus hôte : le rôle a été transféré.
  ADD CONSTRAINT room_participants_host_is_active
    CHECK (role <> 'HOST' OR status = 'ACTIVE'),
  ADD CONSTRAINT room_participants_removed_by_by_status
    CHECK ((status = 'REMOVED') = (removed_by_id IS NOT NULL)
      AND removed_by_id IS DISTINCT FROM id);

-- Au plus un hôte actif par salle. Pour transférer le rôle, rétrograder l'ancien
-- hôte AVANT de promouvoir le nouveau, dans la même transaction.
CREATE UNIQUE INDEX room_participants_one_active_host
  ON room_participants (room_id)
  WHERE role = 'HOST' AND status = 'ACTIVE';

-- Pas deux participants actifs avec la même couleur dans une salle.
CREATE UNIQUE INDEX room_participants_active_color_slot
  ON room_participants (room_id, color_slot)
  WHERE status = 'ACTIVE';

-- Une seule ligne de bot par salle : le bot est réutilisé, jamais dupliqué.
-- (@@unique([roomId, userId]) ne protège pas les bots, NULL étant toujours distinct.)
CREATE UNIQUE INDEX room_participants_one_bot
  ON room_participants (room_id)
  WHERE kind = 'BOT';

-- -----------------------------------------------------------------------------
--  room_invites
-- -----------------------------------------------------------------------------
ALTER TABLE room_invites
  ADD CONSTRAINT room_invites_token_hash_len CHECK (octet_length(token_hash) = 32),
  ADD CONSTRAINT room_invites_expiry_after_creation CHECK (expires_at > created_at),
  ADD CONSTRAINT room_invites_uses_valid
    CHECK (use_count >= 0
      AND (max_uses IS NULL OR (max_uses >= 1 AND use_count <= max_uses)));

-- -----------------------------------------------------------------------------
--  room_events : journal en ajout seul
-- -----------------------------------------------------------------------------
ALTER TABLE room_events
  ADD CONSTRAINT room_events_seq_positive CHECK (seq >= 1),
  ADD CONSTRAINT room_events_epoch_non_negative CHECK (epoch >= 0),
  ADD CONSTRAINT room_events_payload_is_object CHECK (jsonb_typeof(payload) = 'object'),
  -- Les événements de dessin ont un auteur et un geste.
  ADD CONSTRAINT room_events_drawing_has_author_and_action
    CHECK (type NOT IN ('CELLS_PAINTED', 'ACTION_UNDONE')
      OR (participant_id IS NOT NULL AND action_id IS NOT NULL));

-- Ni modification, ni suppression, sauf purge explicitement autorisée par la
-- transaction qui la lance :
--   BEGIN; SET LOCAL app.allow_event_purge = 'on'; DELETE FROM room_events ...; COMMIT;
-- La suppression d'une salle (cascade) suit la même règle.
CREATE FUNCTION room_events_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'room_events is append-only: UPDATE is forbidden'
      USING ERRCODE = 'check_violation';
  END IF;
  IF coalesce(current_setting('app.allow_event_purge', true), 'off') <> 'on' THEN
    RAISE EXCEPTION 'room_events is append-only: DELETE requires SET LOCAL app.allow_event_purge = ''on'''
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER room_events_append_only_trg
  BEFORE UPDATE OR DELETE ON room_events
  FOR EACH ROW EXECUTE FUNCTION room_events_append_only();

-- -----------------------------------------------------------------------------
--  room_snapshots
-- -----------------------------------------------------------------------------
ALTER TABLE room_snapshots
  ADD CONSTRAINT room_snapshots_seq_non_negative CHECK (seq >= 0),
  ADD CONSTRAINT room_snapshots_epoch_non_negative CHECK (epoch >= 0),
  ADD CONSTRAINT room_snapshots_counters_non_negative CHECK (correct_cells >= 0),
  ADD CONSTRAINT room_snapshots_grid_alphabet CHECK (grid ~ '^[0-9a-z]+$');

-- Un seul résultat FINAL par salle.
CREATE UNIQUE INDEX room_snapshots_one_final
  ON room_snapshots (room_id)
  WHERE reason = 'FINAL';
