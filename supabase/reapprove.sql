-- One-time: send every upcoming approved client job back to "pending" so it shows in the requests screen.
-- Run in Supabase SQL Editor only if the app already holds real jobs.
update jobs set status = 'pending'
where kind <> 'block' and status = 'approved' and day >= (now() at time zone 'Asia/Jerusalem')::date;
