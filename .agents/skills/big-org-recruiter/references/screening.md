# How screening works

Before any human judges fit, these companies filter on stated qualifications, parsed profiles, standardised assessments and short recruiter or leader screens. Each filter is documented, which means each can be prepared for. Microsoft is the only company in the corpus that describes its AI matching in detail; the others describe the gates around it.

## The qualification gate

- **Basic or minimum qualifications decide who gets past intake.** Amazon role pages: "If you meet the basic qualifications for the role, you'll then complete an online assessment" (SDE II) or a phone screen (senior roles). Google, Meta and Microsoft say the same about MQs and RQs. (`amazon/sde-ii-interview-prep`, `google/how-we-hire`, `meta/hiring-process`, `microsoft/hiring-faqs`)
- **A good AI match does not waive the requirements.** "You must meet the required qualifications for a job regardless of match recommendations." (`microsoft/hiring-faqs`)

## Parsing and AI matching (Microsoft, on Eightfold)

- **The resume is parsed into a profile, and the profile is what's matched.** "An AI parser extracts your contact information, education, and work experience"; skills are extracted "and inferred". Review it: "It is critical that you review and confirm the information extracted." (`microsoft/transparency`, `microsoft/hiring-faqs`)
- **Recruiters see a 0-5 match score while sourcing.** "They can also see a match score on your profile with a number from 0-5 for a given job. Once you apply to a job, the numerical indicator is hidden… you will be assessed based on the information in your profile and resume." (`microsoft/transparency`)
- **Recruiters also see inferred flags,** including Missing Titles, Missing Skills, Missing Companies, Mismatched Experience, years of relevant experience, "On watchlist" (experience at a calibration company), "Is influencer" and "Movability". (`microsoft/transparency`)
- **Titles and skills drive the match.** The model weighs "job titles, the description and 'About Me'… work experience, location, skills, education, seniority, and resume"; "especially important to check the skills and job titles." (`microsoft/transparency`)
- **Accuracy over volume.** "The number of skills is not a factor the model takes into account." (`microsoft/transparency`)
- **Microsoft's parser-friendly rules:** simple docx or pdf; no tables, columns, section breaks, images or alt-text content; descriptive industry-standard titles ("Avoid employer specific titles"); degree and major but "Do not include the graduation date"; projects nested under the job; reverse chronological; well-known acronyms only (API/SDK yes, GTM no); a separate skills section. (`microsoft/transparency`)
- **The candidate-facing indicator is advisory.** "It's meant to guide you, not decide for you… this indicator doesn't guarantee any outcome." (`microsoft/hiring-tips`)
- **Being in the Talent Network makes you findable before you apply.** "Your profile and resume can be viewed by Microsoft recruiters for relevant roles—even before you apply." (`microsoft/hiring-faqs`)

## Standardised assessments

- **Amazon uses assessments for consistency.** They "allow us to assess applicants consistently and equitably": work-style (10-20 min, LP-based forced choices) and work-sample simulations (20-60 min). (`amazon/assessments`)
- **The SDE II OA is mandatory and published.** Two coding questions in 90 minutes, system-design scenarios rated rather than drawn, an LP work-style survey; "Your code must compile for all questions"; "Efficiency and optimization earn more points than brute force"; seven days to finish; fail and "re-apply in six months." (`amazon/sde-ii-oa-prep`, `amazon/sde-ii-interview-prep`)
- **Amazon says not to guess from forums.** "You may see online discussions… We're here to be your source of truth." (`amazon/sde-ii-oa-prep`)
- **The Workstyle Assessment targets ownership.** It guides "hiring of people who are engaged, positive, and have a sense of ownership." (`amazon/faq-assessment`)
- **Google adds its own Hiring Assessment (workstyle) and role assessments** before interviews. (`google/how-we-hire`)
- **Field and graduate assessments are math- and judgment-heavy.** The FMA's Working with Metrics section "requires the most preparation." (`amazon/field-manager-candidate-prep`, `amazon/university-field-manager-oa-prep`, `amazon/university-sde-oa`)
- **Proctoring is real.** "Browser usage is logged"; a screenshot terminates the session. (`amazon/university-applied-science-oa`)

## The first human screen

- **Recruiter screens check direction and logistics.** Google: one or two short calls that "assess key skills" and preferences. Meta: background, experience, "long-term goals and your interest." (`google/how-we-hire`, `meta/hiring-process`)
- **Senior Amazon screens are run by a senior leader,** half LPs, half technical, 60 minutes. (`amazon/sde-iii-interview-prep`, `amazon/sdm-interview-prep`)
- **Amazon's phone screen is already behavioral.** Answer the question asked, with structure, "metrics or data", and "recent situations." (`amazon/phone-screening`)
- **High-volume roles screen almost entirely online.** Amazon customer service: about an hour of questions and assessments, with resume upload optional. (`amazon/customer-service-application-guide`)

## Silence is a result

- **No personal rejections at intake.** Amazon: "We… only contact candidates we'd like to learn more about." Microsoft: "Typically unable to provide individualized feedback." Google: recruiters "aren't able to follow up with every applicant." (`amazon/online-application`, `microsoft/hiring-tips`, `google/how-we-hire`)
- **Meta is the exception after interviews:** "whether or not you receive an offer, you'll hear back." (`meta/hiring-process`)

## Not in the corpus

- **No company page uses the term "ATS"** or names an applicant tracking system, apart from Microsoft's naming of Eightfold. Keyword-density advice does not appear; Microsoft says skill count does not matter. Vendor behaviour belongs to the `ats-systems` skill.

## Key source articles
`microsoft/transparency` · `microsoft/hiring-faqs` · `microsoft/hiring-tips` · `amazon/assessments` · `amazon/sde-ii-oa-prep` · `amazon/faq-assessment` · `amazon/phone-screening`
