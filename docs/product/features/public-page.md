# Public page

## What it is

The public page is the surface that anyone can open. It shows the owner's profile, and it holds
the public chat. A visitor asks about the owner's work instead of reading a long page.

## What goes in

- The profile.
- The knowledge bank, without what the owner marked "Private".
- The confirmed technologies of the public projects. A private project's technologies stay
  private.
- A visitor's question.

## What comes out

- The profile, as the owner last saved it.
- A `Resume (PDF)` link when the general resume has supported public lines.
- An answer to the visitor's question, from the bank, in the owner's voice.
- Exact answers about technologies, such as "How many projects has he used Next.js on?" or
  "What are his latest projects, tech-stack-wise?". The server counts the public projects; the
  AI never counts by itself.
- Suggested questions while the chat is connected. One of them asks about the technology that
  the most public projects use.
- A plain "I don't know" when the bank does not answer the question, with the contact details.
- A notice that the chat is an AI that answers for the owner and can be wrong.
- What search engines and link previews read:
  - The title: the search title, or "Name · Headline".
  - The description: the search description, or the pitch cut to about 155 characters.
  - With a preview image, a large link preview with that image. Without one, a small preview
    with no image.
  - With "Show this page in search engines" off, a request not to list the page, and a sitemap
    with no page. The page still opens for anyone with the link.
