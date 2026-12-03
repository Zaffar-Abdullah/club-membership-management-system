-- 09_notices_chat_queries.sql — SQL examples on the Notices and Chat tables (migration 004)
-- Run in the Supabase SQL Editor (runs as the database owner, so RLS does not hide rows).
-- Read-only except the clearly marked demo block, which is wrapped in BEGIN ... ROLLBACK.

-- Q1  SELECT + ORDER BY: pinned notices first, then newest (same order the website uses)
SELECT notice_id, title, is_pinned, created_at
  FROM public.notices
 ORDER BY is_pinned DESC, created_at DESC;

-- Q2  INNER JOIN: each notice with the name of the admin who wrote it
SELECT n.notice_id, n.title, p.full_name AS author, n.created_at
  FROM public.notices n
  INNER JOIN public.profiles p ON p.id = n.author_id
 ORDER BY n.created_at DESC;

-- Q3  LIKE / ILIKE: search notices by a word in the title or body
SELECT notice_id, title FROM public.notices
 WHERE title ILIKE '%meeting%' OR body ILIKE '%meeting%';

-- Q4  GROUP BY + COUNT: number of notices per admin
SELECT p.full_name AS admin_name, count(*) AS notices_published
  FROM public.notices n JOIN public.profiles p ON p.id = n.author_id
 GROUP BY p.full_name ORDER BY notices_published DESC;

-- Q5  Aggregates on chat: message count, first and latest message time
SELECT count(*) AS total_messages, min(created_at) AS first_message, max(created_at) AS latest_message
  FROM public.chat_messages;

-- Q6  GROUP BY + HAVING: members who sent at least 2 messages
SELECT p.full_name, count(*) AS messages
  FROM public.chat_messages m JOIN public.profiles p ON p.id = m.user_id
 GROUP BY p.full_name HAVING count(*) >= 2 ORDER BY messages DESC;

-- Q7  LEFT JOIN: every APPROVED member with how many chat messages they sent (0 if none)
SELECT p.full_name, count(m.message_id) AS messages_sent
  FROM public.applications a
  JOIN public.profiles p ON p.id = a.user_id
  LEFT JOIN public.chat_messages m ON m.user_id = p.id
 WHERE a.status = 'approved'
 GROUP BY p.full_name ORDER BY messages_sent DESC, p.full_name;

-- Q8  Subquery (NOT IN): approved members who have never chatted
SELECT p.full_name
  FROM public.applications a JOIN public.profiles p ON p.id = a.user_id
 WHERE a.status = 'approved'
   AND p.id NOT IN (SELECT user_id FROM public.chat_messages);

-- Q9  Correlated subquery: the latest chat message of each user
SELECT p.full_name, m.content, m.created_at
  FROM public.chat_messages m JOIN public.profiles p ON p.id = m.user_id
 WHERE m.created_at = (SELECT max(m2.created_at) FROM public.chat_messages m2 WHERE m2.user_id = m.user_id);

-- Q10 The helper function used by the security policies (try it as the owner: returns false because
--     there is no logged-in user in the SQL Editor):
SELECT public.is_club_member() AS owner_is_club_member;

-- DEMO: DML on notices, undone by ROLLBACK (nothing is saved)
BEGIN;
  INSERT INTO public.notices (title, body, is_pinned, author_id)
  SELECT 'Demo notice', 'Created inside a transaction', false, id
    FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1;           -- INSERT
  UPDATE public.notices SET is_pinned = true WHERE title = 'Demo notice';            -- UPDATE (trigger sets updated_at)
  SELECT title, is_pinned, updated_at IS NOT NULL AS edited FROM public.notices WHERE title = 'Demo notice';
  DELETE FROM public.notices WHERE title = 'Demo notice';                            -- DELETE
ROLLBACK;
-- Expected: Q1/Q2 list the published notices; the demo SELECT shows is_pinned = true and edited = true.
