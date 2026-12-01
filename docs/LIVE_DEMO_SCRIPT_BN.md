# Live demo script (৫–৮ মিনিট) — ICE 3324

> Demo account-এর password এই ফাইলে বা GitHub-এ লিখবেন না। আলাদা private note-এ রাখুন।
> আগে থেকে: সাইট খুলে রাখুন, ২টি browser profile/incognito (একটিতে admin, একটিতে member), Supabase SQL Editor tab খোলা, `supabase/queries/` প্রস্তুত।

| সময় | কে | কী দেখাবে/বলবে |
|---|---|---|
| ০:০০–১:০০ | **Zaffar** | সমস্যা (কাগজভিত্তিক membership), লক্ষ্য, ৬টি feature। Architecture: Browser → Supabase Auth/API → PostgreSQL (trigger, function, RLS) |
| ১:০০–২:৩০ | **Mahmuda** | Member account: Create account → category বেছে application → Pending status। Form validation, responsive layout (browser ছোট করে দেখান) |
| ২:৩০–৪:০০ | **Zaffar** | Admin login → Dashboard (count আসছে `admin_dashboard_counts()` function থেকে) → Applications → Review → remark দিয়ে Approve। বলুন: এক click-এ status, audit log ও certificate একসঙ্গে একটি transaction-এ হয় |
| ৪:০০–৫:০০ | **Mahmuda** | আবার member-এ: Approved + remark + Certificate দেখান, Print/PDF, public "Verify certificate" |
| ৫:০০–৭:০০ | **Abdullah** | ERD ছবি (৫ table, সম্পর্ক)। SQL Editor-এ: `06_joins.sql` (INNER/LEFT/RIGHT), `05_group_by_having.sql`, `07_subqueries.sql` চালিয়ে result দেখান। বলুন কোন constraint duplicate আটকায় (`UNIQUE`, partial unique index) |
| ৭:০০–৭:৪৫ | **Abdullah** | Security: member দিয়ে admin function চালালে database block করে (RLS + `42501`)। Audit log (`admin_actions`) দেখান |
| ৭:৪৫–৮:০০ | **সবাই** | GitHub repo link, উপসংহার |

## প্রশ্নের জন্য প্রস্তুতি
- কেন PostgreSQL/Supabase, PHP/MySQL নয়? সময় ও নির্ভরযোগ্যতা; PostgreSQL SQL-based RDBMS; proposal-এ stack বদলানোর কথা লেখা ছিল।
- Password কোথায়? Supabase Auth hash করে রাখে (`auth.users`), আমাদের table-এ নয়।
- Admin কীভাবে হয়? শুধু database owner SQL চালিয়ে। browser থেকে role বদলানো যায় না (column privilege বন্ধ)।
- প্রত্যেকে নিজের অংশ ও SQL ব্যাখ্যা করতে পারবে।
