# Journey: the owner reviews jobs

The studio pulls jobs from the job boards of watched companies every day, and
rates each one. The owner sees the best fit first, with the reason for each
rating.

| Question      | Answer                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------- |
| User          | The owner                                                                                    |
| Arrives from  | Home, through "Show new jobs" or "Add a job"                                                 |
| Goal          | Find the jobs worth the effort, and know why                                                 |
| Features      | Home, jobs, fit                                                                              |
| Messages sent | None. A new job shows in the studio. It sends no email, push or text                         |
| Needs         | A daily schedule, a fetch of each job board, model work for each fit rating, the sync engine |

## Screens

1. **Watched companies and preferences.** The owner lists the watched
   companies, each with a link to its job board. The owner sets the
   preferences: the kind of job, the level, the places and the companies to
   leave out.
2. **The daily pull.** Each day the studio reads the job board of each watched
   company. It keeps the jobs that suit the preferences.
3. **"Show new jobs".** The owner picks the canned action on Home. The reply
   shows the newest jobs with their scores.
4. **"Add a job".** The owner pastes a link or a posting into the Home chat.
   The studio adds the job.
5. **The jobs list.** The list shows each job with the company, the title, the
   place, the fit rating and the stage. The best fit comes first.
6. **One job.** The owner opens a job. It shows the posting and the fit
   rating: the score, the recommendation, the strengths with their facts, and
   the gaps.
7. **The stage.** The owner sets the stage: Found, Saved, Applied,
   Interviewing or Closed. "Saved" starts the
   [resume journey](./owner-gets-a-resume.md).

<!-- kickoff: Where does the owner edit the watched companies and the preferences: a screen of its own, the Home chat, or both? -->

## States

- **Empty.** With no watched company and no job, the list is empty. "Add a
  job" on Home adds the first one.
- **Waiting for a rating.** A fit rating comes from model work on the server.
  It reaches the list as a record when the work ends.
- **Error.** When the model work fails, the job says that its rating failed,
  and why. A strength never names a fact that the bank does not hold.
- **Offline.** The list opens with what the device holds. A stage change waits
  in the queue. The pull and the ratings run on the server.

<!-- kickoff: What does the owner see when the daily pull cannot read the job board of a watched company? -->

## Rules the journey holds

- The studio pulls only from watched companies. It never searches all job
  boards.
- A gap says what the job asks for and the bank does not answer. The rating
  never fills a gap with an invented fact.
- No job and no fit rating reaches the public page.
