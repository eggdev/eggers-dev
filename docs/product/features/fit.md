# Fit

## What it is

A fit rating is the studio's judgement of the owner against one job, made the way a recruiter and
an applicant tracking system screen it. It tells the owner whether the job is worth the effort,
and why.

## What goes in

- The posting of one job, with what its board says besides: the workplace and the pay.
- The knowledge bank, with the confirmed technologies of every project, private ones too. Only
  the owner sees a rating.
- The preferences, and the hard stops.

## Hard stops

The owner fills in the hard stops once, on Watching:

- the countries where they may work;
- whether they need a visa sponsor;
- the lowest yearly pay they take, in one currency;
- the kinds of workplace they take: remote, hybrid and on-site. An on-site or hybrid job must
  be in one of the places to accept, once there are any.

A job that fails one is Skip at once, with the plain reason, such as "This job is on-site in
Paris, which is not one of your places." or "You need a visa sponsor, and the posting says it
does not sponsor", with the posting's own sentence. No model reads it, so it costs nothing and
does not count toward the daily cap. The owner can still open the job, and "Check again" checks
it against the hard stops as they are now.

The board's own fields count first, then the posting's words. A posting that says nothing about
a hard stop, or says it in a way the studio cannot read for sure, never fails it: pay in another
currency, an hourly rate and a bonus are not compared. Applicant tracking systems screen the same
way, with fixed rules on location, work authorization, sponsorship and salary.

## What comes out

- A score from 1 to 10.
- A recommendation: Apply, Maybe or Skip.
- A short summary of the fit.
- The qualifications that the posting asks for, required first, then preferred, as the
  posting's own headings split them ("Requirements", "Minimum qualifications", "Nice to have",
  "Preferred", "Bonus", or a line that says "a plus"). Each one is found, unclear or missing in
  the bank, with the bank's own facts under it. A found one always cites a fact. One that names
  a technology the owner has not confirmed is never found.
- A grade of the qualifications, as Workday's HiredScore grades: A has every required one and
  most preferred ones, B every required one, C most required ones, and D fewer. Only found ones
  count as met.
- A missing required qualification caps the score at 6, and more than half of them missing caps
  it at 4. A capped rating says Maybe at most. A missing preferred one, and an unclear one, cap
  nothing.
- The skill evidence: each skill and technology the posting names, found in the bank (counts 1),
  unclear (½) or missing (0), and the share they make, such as "Skills 75%". A technology is found
  only when the owner confirmed it on a project, and shows how many projects use it. The match is
  by meaning, never by counting words; passing mentions never stand in for recent, hands-on proficiency.
- Quick screens vs deep analysis: newly discovered postings can first receive a quick screen (`depth: 'quick'`)
  that checks job family, technology proficiency evidence (distinguishing deep/working career backing from
  passing mentions), level, and preliminary qualification lines from the posting. Quick screens never surface
  as Apply (capped at Maybe, and capped at 6/10 or 4/10 when required qualifications are missing), carry no
  grade or cited strengths, and display their screen depth, confidence, and check status distinctly from deep
  ratings. Clean high-signal quick screens automatically escalate to deep analysis within the daily cap, or
  the owner can press "Run deep analysis" on any job.
- A level check: whether the posting's level, from its title words, the years it asks for and
  its scope, matches the bank's roles, or the owner is under or over it. A level apart is a gap,
  since examples must match the level. A side project counts for no level, no years and no title,
  but its facts count as evidence for each qualification and skill.
- The strengths, each with the facts behind it. Each fact shows as the bank's own sentence.
- The gaps, each with its type, as Microsoft's recruiters see them: a missing title (no role of
  the bank has a title like the job's), a missing skill, or mismatched experience.
- "Strong & fresh", when the rating scores 8 or more or says Apply, no hard stop rules the job
  out, its posting went up in the last 72 hours by its board's own time, and the owner has not
  applied yet. The jobs list can put these first.
- Before you apply: the application rules that a company publishes, with the owner's own
  applications against them. Google takes at most 3 applications in 30 days; Amazon considers up
  to 10 roles at a time; Lever blocks a second application to the same posting for 6 months by
  default. Any other application at the same company in the last 30 days is named too.
- The time of the rating. A rating made before the last change to the bank says so, and offers
  "Rate again". A technology the owner confirms or removes is such a change.

Nothing in a rating states a number, a title, a date, an employer, a skill or a technology that
the bank does not hold.

## When it runs

- When the owner presses "Rate this job" or "Rate again".
- By itself, for a job the owner adds, and for the newest jobs of a pull, at most 25 at a time
  and 100 in a day.

A rating never runs by itself while the bank holds no fact or the studio's model is not
connected. The job then says why it has no rating. The hard stops need neither.
