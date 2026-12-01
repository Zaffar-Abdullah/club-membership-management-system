-- 01_ddl.sql — DDL: CREATE, ALTER, DROP (PostgreSQL). Safe: touches ONLY demo objects created here.
-- WARNING: the DROP statements at the end delete the demo objects created in this same file, nothing else.
CREATE TABLE public.demo_member_notes (            -- CREATE: new table with PK, FK, CHECK, NOT NULL
  note_id    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note_text  text NOT NULL CHECK (char_length(note_text) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.demo_member_notes ADD COLUMN is_private boolean NOT NULL DEFAULT false;   -- ALTER: add column
ALTER TABLE public.demo_member_notes ADD CONSTRAINT demo_note_len CHECK (char_length(note_text) <= 500); -- ALTER: add constraint
ALTER TABLE public.demo_member_notes RENAME COLUMN note_text TO note_body;                  -- ALTER: rename column
CREATE INDEX demo_member_notes_user_idx ON public.demo_member_notes (user_id);              -- CREATE INDEX
CREATE VIEW public.demo_pending_view AS                                                      -- CREATE VIEW
  SELECT application_id, user_id, submitted_at FROM public.applications WHERE status = 'pending';
SELECT column_name, data_type FROM information_schema.columns
 WHERE table_name = 'demo_member_notes' ORDER BY ordinal_position;                           -- verify the ALTERs
DROP VIEW  public.demo_pending_view;                                                         -- DROP (demo objects only)
DROP TABLE public.demo_member_notes;
-- Expected: the column list shows note_id, user_id, note_body, created_at, is_private; afterwards both demo objects are gone.
