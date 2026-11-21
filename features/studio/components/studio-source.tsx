import type { ReactNode } from 'react';
import { createContext, use } from 'react';

/**
 * The source of the studio: what each place shows, and the Home chat. The app
 * picks the source. A development build uses invented sample information, and
 * a production build uses an empty source until each feature reads real
 * information. The screens read only this interface.
 */

/** A project of the knowledge bank: its four parts and its facts. */
type Project = {
  /** The last part of the address of the project screen. */
  readonly id: string;
  readonly title: string;
  /** The four parts of the project, called CARL. */
  readonly carl: {
    readonly context: string;
    readonly action: string;
    readonly result: string;
    readonly learning: string;
  };
  readonly private?: boolean;
  readonly facts: ReadonlyArray<string>;
  /** The place in `facts` of each fact that the owner marked "Private". */
  readonly privateFacts?: ReadonlyArray<number>;
};

/** A role at one employer, and its projects. `dates` is empty for work outside a role. */
export type Role = {
  readonly employer: string;
  readonly title: string;
  readonly dates: string;
  readonly projects: ReadonlyArray<Project>;
};

export type Recommendation = 'Apply' | 'Maybe' | 'Skip';

export type Job = {
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly place: string;
  /** The score of the fit rating, from 1 to 10. Null until the studio rates the job. */
  readonly score: number | null;
  /** The recommendation of the fit rating. Null until the studio rates the job. */
  readonly recommendation: Recommendation | null;
  readonly isNew: boolean;
  readonly stage: 'Found' | 'Saved' | 'Applied';
};

/** The fit rating of one job: a summary, the strengths with the fact behind each, and the gaps. */
export type FitRating = {
  readonly summary: string;
  readonly strengths: ReadonlyArray<{
    readonly text: string;
    readonly fact: string;
    readonly project: Project;
  }>;
  readonly gaps: ReadonlyArray<string>;
};

/** The resume for one job: one block for each role, with the number of facts behind each line. */
export type Resume = ReadonlyArray<{
  readonly employer: string;
  readonly title: string;
  readonly dates: string;
  readonly lines: ReadonlyArray<{ readonly text: string; readonly facts: number }>;
}>;

/** The fields of the profile. */
export type ProfileField =
  | 'Name'
  | 'Headline'
  | 'Email'
  | 'Phone'
  | 'Place'
  | 'Links'
  | 'Pitch'
  | 'Voice';

/** The profile, by field. An empty field is '' and stays off the public page. */
export type Profile = Readonly<Record<ProfileField, string>>;

/** The canned actions of Home. Each one starts a task in the Home chat. */
export type CannedAction = 'Add a project' | 'Add a job' | 'Show new jobs';

export type ChatMessage = {
  readonly id: number;
  readonly from: 'you' | 'app';
  readonly text: string;
  /** The reply to "Show new jobs", which lists the new jobs under its text. */
  readonly newJobs?: boolean;
};

/** A question that the studio asks the owner, with the answers it offers. */
type StudioQuestion = {
  readonly text: string;
  readonly answers: ReadonlyArray<string>;
  /** Where the question sits: after this many messages. */
  readonly after: number;
};

/** The Home chat, when it is connected. */
export type StudioChat = {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly draft: string;
  readonly setDraft: (text: string) => void;
  /** Sends a message from the owner. */
  readonly say: (text: string) => void;
  readonly actions: ReadonlyArray<CannedAction>;
  readonly start: (action: CannedAction) => void;
  /** The open question for the owner, or null. */
  readonly question: StudioQuestion | null;
  readonly answer: (choice: string) => void;
};

export type Studio = {
  /** The owner's name, or null while the profile is empty. */
  readonly owner: string | null;
  readonly profile: Profile;
  readonly roles: ReadonlyArray<Role>;
  /** The facts that the Home chat added, newest first. */
  readonly added: ReadonlyArray<{ readonly text: string; readonly project: string }>;
  readonly factTotal: number;
  readonly jobs: ReadonlyArray<Job>;
  readonly fitOf: (job: Job) => FitRating | null;
  readonly resumeOf: (job: Job) => Resume;
  /** The Home chat, or null while the studio chat is not connected. */
  readonly chat: StudioChat | null;
};

const StudioContext = createContext<Studio | null>(null);

/** Gives each screen of the studio the same source, so a message sent from Jobs shows on Home. */
export function StudioSource({
  studio,
  children,
}: {
  readonly studio: Studio;
  readonly children: ReactNode;
}) {
  return <StudioContext value={studio}>{children}</StudioContext>;
}

export function useStudio(): Studio {
  const studio = use(StudioContext);
  if (!studio) {
    throw new Error('Render the studio screens inside StudioSource.');
  }
  return studio;
}

/** Each project of the bank, with its role. */
export function projectsOf(studio: Studio) {
  return studio.roles.flatMap((role) => role.projects.map((project) => ({ project, role })));
}

export function newJobsOf(studio: Studio) {
  return studio.jobs.filter((job) => job.isNew);
}

/** The studio with nothing in it: the source of a production build until real features read real information. */
export const emptyStudio: Studio = {
  owner: null,
  profile: {
    Name: '',
    Headline: '',
    Email: '',
    Phone: '',
    Place: '',
    Links: '',
    Pitch: '',
    Voice: '',
  },
  roles: [],
  added: [],
  factTotal: 0,
  jobs: [],
  fitOf: () => null,
  resumeOf: () => [],
  chat: null,
};
