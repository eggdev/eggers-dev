import { expect, test } from 'bun:test';

import type { ContactLink } from '@features/public-page/components/contact-list';
import type { PublicPage } from '@features/public-page/components/public-page-source';
import { PublicPageScreen } from '@features/public-page/screens/public-page-screen';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function Link({ href, className, children }: ComponentProps<ContactLink>) {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

const page: PublicPage = {
  name: 'Robin Vale',
  first: 'Robin',
  headline: 'Engineer',
  pitch: 'I build payment tools.',
  updatedAt: '',
  contact: { email: 'robin@example.test' },
  questions: [],
  chat: false,
  resume: false,
  search: { title: '', description: '', previewImage: '', showInSearch: true },
};

test('the profile shows a document link to the PDF only while a public resume exists', () => {
  const shown = renderToStaticMarkup(
    <PublicPageScreen page={{ ...page, resume: true }} ask={null} Link={Link} />,
  );
  const absent = renderToStaticMarkup(<PublicPageScreen page={page} ask={null} Link={Link} />);
  expect(shown).toMatch(/<a href="\/resume\.pdf"[^>]*>Resume \(PDF\)<\/a>/u);
  const pdfClass = /<a href="\/resume\.pdf" class="([^"]+)"/u.exec(shown)?.[1];
  const emailClass = /<a href="mailto:robin@example\.test" class="([^"]+)"/u.exec(shown)?.[1];
  expect(emailClass).toContain('pointer-coarse:py-3');
  expect(pdfClass).toBe(emailClass);
  expect(absent).not.toContain('Resume (PDF)');
  expect(absent).not.toContain('/resume.pdf');
  for (const html of [shown, absent]) {
    expect(html).toContain('mailto:robin@example.test');
  }
});
