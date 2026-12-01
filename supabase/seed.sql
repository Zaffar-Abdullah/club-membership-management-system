-- seed.sql — reference data (membership categories). Repeat-safe, fictional, no personal data.
insert into public.membership_categories (category_name, description) values
  ('Regular Member',   'Standard club membership open to all applicants'),
  ('Student Member',   'Discounted category for currently enrolled students'),
  ('Associate Member', 'Supporting member without voting rights'),
  ('Honorary Member',  'Awarded by the club committee for outstanding contribution')
on conflict (category_name) do nothing;
