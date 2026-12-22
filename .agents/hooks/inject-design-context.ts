// PreToolUse: inject compiled design context before UI edits. See docs/contributing/harness-engineering.md#agent-hooks.
import * as InjectDesignContext from '@tools/agent-hooks/inject-design-context';
import * as Payload from '@tools/agent-hooks/payload';

await Payload.runHook(InjectDesignContext.injectDesignContext);
