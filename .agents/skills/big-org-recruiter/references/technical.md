# Coding and system design rounds

Amazon and Meta publish detailed scoring criteria for software rounds; Google only notes that some roles get a coding exercise and that AI is banned in interviews. Every published criterion rewards visible reasoning: clarifying, stating assumptions, comparing options, testing your own code and keeping it simple.

## What coding rounds score

- **Meta's four focus areas: communication, problem solving, coding, verification.** "Finding and catching bugs in your code is a positive sign!" (`meta/full-loop-guide`, `meta/techscreen-guide`)
- **Amazon's five criteria:** problem statement retention, coding ability, data structure application, runtime complexity, and "create a simple solution." (`amazon/transcript-what-is-amazon-assessing`)
- **Amazon's main SDE criteria:** "write scalable, robust, and well-tested code." (`amazon/interview-prep-software-development-topics`, `amazon/sde-ii-interview-prep`)
- **Senior SDE self-check, in the interviewer's words:** "Did you find most of the bugs? Did you generate alternate approaches and deal with edge cases? Did you test your own code? Did you use language idioms correctly?" (`amazon/sde-iii-interview-prep`)
- **Maintainable code is its own competency.** Names that strangers can follow; "test names should describe business and technical requirements." (`amazon/sde-ii-interview-prep`, `amazon/university-front-end-engineer`)
- **Simplicity is rewarded.** "We really value the simple solution that solves the complicated problem"; Meta: "If you find the solution getting excessively complex, step back." (`amazon/transcript-what-is-amazon-assessing`, `meta/full-loop-guide`)

## How to run the round

- **Clarify first; the problem may be under-specified on purpose.** (`amazon/transcript-senior-sde-prep-1`, `amazon/transcript-sde-interview-faqs`)
- **Think aloud.** "Your interviewer is not a mind reader." (`amazon/transcript-sde-interview-faqs`)
- **Brute force is a starting point;** ask what this interviewer wants. (`amazon/transcript-sde-interview-faqs`)
- **Split problem-solving time three ways:** requirements, first pass, then "seek more requirements to show how your solution evolves." (`amazon/sde-ii-interview-prep`)
- **Logic over syntax in live rounds, but compiled code in the OA.** "Interviewer is not looking for correct syntax but correctly implemented logic"; OA: "Your code must compile." (`amazon/transcript-senior-sde-prep-1`, `amazon/sde-ii-interview-prep`)
- **Meta's shape:** a 45-minute tech screen "with an engineer", then a full loop of "several different conversations" that also lets hiring managers get to know you. (`meta/swe-prep-techscreen`, `meta/swe-prep-onsite`)
- **Timing:** Meta's screen is about two problems in 35 minutes; the loop about two in 40. Practise medium/hard "in less than 15 minutes each." Meta does "not ask dynamic programming questions." (`meta/techscreen-guide`, `meta/full-loop-guide`)

## System design

- **Ask scale questions, write the answers down, use them.** "A lot of times we end up getting requirements but not using them in the design." (`amazon/transcript-system-design-interview-prep`)
- **Specific choices with reasons and alternatives.** "A bar raiser candidate can speak to the alternatives and trade-offs." (`amazon/transcript-sdm-tpm-systems-design`)
- **Meta's design focus areas:** problem navigation, solution design, technical excellence, technical communication; "We're much more interested in seeing how you think through basic tradeoffs." (`meta/full-loop-guide`)
- **Senior HLD in 30-40 minutes;** don't forget availability; don't name database features you can't explain. (`amazon/transcript-senior-sde-prep-3`)
- **Senior LLD must be implementable "by a team of junior engineers."** (`amazon/transcript-senior-sde-prep-2`)
- **Operations count.** "Is my customer having a good time on my solution and how will I know if they aren't." (`amazon/transcript-sdm-tpm-systems-design`)
- **Tilt technical in technical roles.** "Spend a little more time on the technical side because that's the thing that's going to help you get this job." (`amazon/transcript-sdm-tpm-systems-design`)

## Front-end specifics (Amazon FEE)

- **Accessibility is scored.** "Can your user interact with the application you have written without the need for a mouse?"; semantic HTML and Web Standards. (`amazon/fee-interview-prep`)
- **Front-end system design** (type-ahead, infinite scroll, carousel): requirements → architecture → data model → API contract → optimisations; know the DOM, caching, async, security and bundling. (`amazon/fee-interview-prep`)
- **Fundamentals over frameworks.** The coding round covers "the fundamental skills for the role, not just the framework-level knowledge." (`amazon/fee-interview-prep`)

## Topics to know (Amazon)

- **Data structures, algorithms, OO design and patterns** (defend choices), SQL vs NoSQL trade-offs, distributed systems (SOA, caching, load balancing), OS concurrency, and "how the internet works" ("a requirement"). (`amazon/interview-prep-software-development-topics`)

## AI in technical interviews: positions differ, and one changed

- **Meta, newer FAQ: AI is expected inside the interview tool.** "Candidates are expected to use this AI assistant as part of the interview"; "No outside AI tools." (`meta/hiring-process`)
- **Meta's PDF guides, older: AI tools "like ChatGPT" are outside assistance and banned.** Treat the FAQ as current. (`meta/full-loop-guide`, `meta/techscreen-guide`)
- **Google: banned.** "AI tools are not permitted to be used during your interviews." (`google/how-we-hire`, `google/interview-tips`)
- **Microsoft: preparation yes, interviews no** "unless explicitly permitted." (`microsoft/hiring-tips`)
- **Stripe expects AI productivity at work,** without stating an interview rule. (`stripe/compatibility`)

## Key source articles
`meta/full-loop-guide` · `amazon/transcript-what-is-amazon-assessing` · `amazon/sde-ii-interview-prep` · `amazon/sde-iii-interview-prep` · `amazon/transcript-sdm-tpm-systems-design` · `amazon/fee-interview-prep` · `meta/hiring-process`
