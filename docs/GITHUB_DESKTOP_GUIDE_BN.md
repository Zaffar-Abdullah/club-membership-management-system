# GitHub Desktop গাইড — ৩ জনের সত্যিকারের contribution

## ৪টি আলাদা জিনিস (গুলিয়ে ফেলবেন না)
| জিনিস | মানে |
|---|---|
| Collaborator | repo-তে লেখার অনুমতি। Zaffar ইনভাইট করে, বাকিরা email/GitHub থেকে **accept** করে |
| Push account | GitHub Desktop-এ কোন account দিয়ে সাইন-ইন করা (কে server-এ আপলোড করছে) |
| Commit author | প্রতিটি commit-এ লেখা নাম+email। এটা **Git config**, push account বদলালে নিজে বদলায় না |
| Branch / Pull Request | নিজের কাজ আলাদা branch-এ, তারপর PR দিয়ে `main`-এ merge; অন্যজন review করে |

GitHub contribution-এ commit তখনই আপনার নামে গোনা হয় যখন commit-এর **author email আপনার GitHub account-এ যুক্ত ও verified।**

## ধাপ ১ — Zaffar (repo owner)
1. GitHub Desktop → File → Options → Accounts → `Zaffar-Abdullah` দিয়ে Sign in।
2. File → New repository → নাম `club-membership-management-system`, Local path: ZIP-এর ফোল্ডার যেখানে খুলেছেন তার ভেতরে। (বা আগে খালি repo বানিয়ে ফাইল কপি করুন।)
3. commit-এর আগে `local-data/` ফোল্ডার Changes তালিকায় **নেই** তা নিশ্চিত করুন (`.gitignore` আটকায়)।
4. প্রথম commit: `chore: initial project structure`, তারপর **Publish repository**। Private রাখুন যতক্ষণ সহপাঠীর ডেটা সংক্রান্ত ফাইল নিয়ে সন্দেহ আছে। Sir-কে দেখানোর আগে Settings থেকে দেখে নিন কী লাগবে।
5. GitHub → Settings → Collaborators → `abdullah-pixel-bd` ও `Shamme123` কে Add।
6. Settings → Branches: `main`-এ "Require a pull request before merging" চালু করুন।

## ধাপ ২ — Abdulla ও Shamme
1. GitHub-এর email/notification-এ ইনভাইট **Accept** করুন।
2. GitHub Desktop → File → Options → Accounts → **নিজের** account Sign in (একই PC হলে আগেরজন Sign out)।
3. File → Options → **Git**: Name ও Email বসান — নিজের GitHub-এ verified email, অথবা GitHub Settings → Emails-এর `...@users.noreply.github.com`।
4. File → Clone repository → `Zaffar-Abdullah/club-membership-management-system`।
5. **প্রতিটি commit-এর আগে** নিচে-বামে commit box-এর পাশে দেখুন কোন author দেখাচ্ছে। ভুল হলে commit করবেন না।

## ধাপ ৩ — branch ও commit (প্রত্যেকে নিজের)
| সদস্য | Branch | সুপারিশকৃত বাস্তব কাজ |
|---|---|---|
| Zaffar | `feature/zaffar-integration` | `src/app.js` ও `config.js` পর্যালোচনা/উন্নয়ন, README, Vercel deploy ও URL যোগ, PR review, final QA |
| Abdulla | `feature/abdulla-database-admin` | Supabase-এ `setup_all.sql` ও `supabase/queries/` চালানো, নিজের expected output লেখা, অতিরিক্ত query যোগ, `DBMS_OPERATIONS_MAP` যাচাই, admin অংশ test |
| Shamme | `feature/mahmuda-member-portal` | `src/style.css`/`index.html` উন্নয়ন (মোবাইল দেখা, রঙ, ফর্ম বার্তা), certificate print layout, screenshots, member-side test |

নিয়ম: Current Branch → New Branch → নিজের কাজ → Summary-তে অর্থপূর্ণ বার্তা (`feat: improve application form messages`, `fix: restrict admin review policy`) → **Commit to branch** → **Push origin** → **Create Pull Request**।
ফাঁকা বা নকল commit করবেন না; অন্যের পরিচয়ে commit করবেন না। প্রতিটি PR অন্য একজন review করে Approve ও Merge করবে।
> গুরুত্বপূর্ণ: ZIP-এর অনেক ফাইল Claude-এর সাহায্যে লেখা। নিজের অংশের ফাইল পড়ুন, চালান, বুঝুন এবং প্রকৃত পরিবর্তন/পরীক্ষার ফলই আপনার contribution; Sir যেকোনো সদস্যকে তার অংশ ব্যাখ্যা করতে বলতে পারেন।

## ধাপ ৪ — নিয়মিত
- কাজ শুরুর আগে Fetch origin → Pull।
- `main` সবসময় চলার মতো রাখুন; merge-এর আগে সাইট একবার খুলে দেখুন।
- Windows-এ GitHub Desktop-এর মেনুর নাম সংস্করণ অনুযায়ী সামান্য আলাদা হতে পারে (File/Repository/Branch মেনু দেখুন)।
- কখনো `.env`, password, token, `service_role` key বা `local-data/` commit করবেন না।
