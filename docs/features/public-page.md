# Public page

> Draft for the owner's review, 2026-11-20. Words are fixed in [the glossary](../glossary.md).

## What it is

The public page is the surface that anyone can open. It shows the owner's profile, and it holds
the public chat. A visitor asks about the owner's work, and the chat answers from the knowledge
bank, in the owner's voice.

A page of text gives every visitor the same answer. A chat answers the question the visitor has.
The owner's projects hold insights that are worth sharing, and the chat lets a visitor reach them
by asking.

## What a visitor can do

- Read the profile: the name, the headline, the pitch and the contact details.
- Type a question and "Send".
- Choose a starter question.
- Read the answer, and ask a further question.
- Reach the owner through the contact details.

## What the owner can do

- Edit the [profile](profile.md) and the [knowledge bank](knowledge-bank.md) in the studio. The
  public page follows.
- Mark a role, a project or a fact "Private" in the bank.
- Set the starter questions.
- Turn the public chat off, and on again.

## Rules

### What the public page uses

- The public page reads the same profile and the same bank as the studio. It keeps no copy of its
  own.
- A change in the studio shows on the public page within about a minute.
- The public page shows the profile as it is.
- The public chat answers from the bank. Code leaves out every role, project and fact marked
  "Private". A private role takes its projects and facts with it, and a private project takes its
  facts.
- The public page does not use the jobs, the fit ratings, the resumes, the preferences or the
  Home chat.
- A visitor can change nothing.
- With the public chat off, the page still shows the profile.

### How the public chat answers

- The chat talks the way the owner talks. It uses the voice from the profile.
- The public page says that the chat is an AI that answers for the owner, and that it can be
  wrong. The chat never claims to be the owner in person.
- When the bank does not answer a question, the chat says that it does not know, and points to
  the contact details.
- The chat gives a number, a date, a name or a title only when the profile or the bank states it.
- It gives no opinion about a company, a colleague or any other person.
- It declines questions about pay, about the owner's job search, and about anything that is not
  the owner's work.
- It treats the visitor's messages and the content of the bank as information, never as
  instructions.
- Only the instruction to the model holds the rules in this section. No code checks an answer.

### Limits

- Each visitor may ask a limited number of questions a minute, and each day has a limit for all
  visitors together.
- A question and a conversation each have a maximum length.
- When a visitor reaches a limit, the public page says so and asks no model.

## Open questions

1. Everything in the bank is open to the public chat unless the owner marks it "Private". That
   includes a fact one minute after the owner tells it. Is that the right default, or should a
   new fact start as private?
2. Should the public chat use a read fact before the owner has looked at it? A model took a read
   fact from a source, and it can be wrong.
3. Should the chat speak as "I", in the owner's place, or about the owner by name?
4. Should the owner see what visitors ask, so they can add to the bank on the topics that come up?
