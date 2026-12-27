import * as DocsFiles from '@tools/docs-files';
import { Option } from 'effect';

const slot = /<!--\s*kickoff:\s*(.*?)\s*-->/u;

export type Slot = { file: string; line: number; text: string };

export function findSlots(file: string, content: string): Slot[] {
  const slots: Slot[] = [];
  for (const [index, line] of DocsFiles.blankFences(content).split('\n').entries()) {
    const match = slot.exec(DocsFiles.maskInlineCode(line));
    if (match) {
      slots.push({
        file,
        line: index + 1,
        text: Option.getOrThrow(Option.fromUndefinedOr(match[1])),
      });
    }
  }
  return slots;
}
