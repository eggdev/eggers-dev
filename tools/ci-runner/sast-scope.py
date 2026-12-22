"""Plan Semgrep CE file scans from the actual PR merge tree. Default to the whole tree."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys


# Only presentation sources. The gallery's demo components are the only
# package paths eligible. Auth, server, shared logic and new feature roots
# always take the full scan.
UI = re.compile(
    r"""
    (?:
        features/(?:notes)/(?:web|native)/[a-z][a-z0-9-]*
      | apps/(?:web|native)/src/(?:
            gallery(?:/(?:[a-z0-9-]+/)*[a-z][a-z0-9-]*)?
          | routes/(?:gallery|gallery-group)
          | screen)
      | apps/native/test/native/[a-z][a-z0-9-]*\.test
      | packages/application/runtime/gallery/proposals/[a-z0-9-]+/[a-z][a-z0-9-]*
    )(?:\.test)?\.tsx?
    """,
    re.VERBOSE,
)
SENSITIVE = re.compile(
    r"access|account|admin|auth|credential|crypto|identity|invite|login|password|permission|"
    r"privacy|private|secret|secur|server|session|sign-in|sign-up|sync|token|verify"
)
VERSION = re.compile(rb'^  "version": "\d+\.\d+\.\d+",$', re.MULTILINE)


def git(*args):
    return subprocess.check_output(["git", *args])


def changes(base, head):
    # NUL delimiters preserve odd filenames. A move includes the deletion of
    # its old path. Reject truncation, links, submodules and mode changes.
    parts = git("diff", "--raw", "-z", "--no-renames", "--no-ext-diff", base, head, "--").split(b"\0")
    if parts.pop() != b"" or not 0 < len(parts) <= 256 or len(parts) % 2:
        raise ValueError("incomplete or large diff")
    for entry, raw in zip(parts[::2], parts[1::2]):
        old, new, _, _, status = entry.decode("ascii").split()
        path = raw.decode("ascii")
        if (
            (old, new, status) not in {
                (":100644", "100644", "M"),
                (":000000", "100644", "A"),
                (":100644", "000000", "D"),
            }
            or not re.fullmatch(r"[A-Za-z0-9._/-]{1,240}", path)
            or any(part in ("", ".", "..") or part.startswith("-") for part in path.split("/"))
        ):
            raise ValueError("unrecognized file")
        yield status, path


def release_targets(green, base):
    # The release workflow commits generated metadata with CI disabled. Check
    # the complete delta from the scanned parent, never the commit message.
    if git("rev-list", "-1", "--parents", base).decode().split() != [base, green]:
        raise ValueError("not one release ahead")
    targets = []
    for status, path in changes(green, base):
        if status == "D" and re.fullmatch(r"\.changeset/[a-z0-9-]+\.md", path):
            continue
        if status == "M" and path in ("CHANGELOG.md", ".clutch/TRACKER.md"):
            continue
        if (status, path) != ("M", "package.json"):
            raise ValueError("unexpected release change")
        before, after = (VERSION.subn(b"", git("show", sha + ":package.json")) for sha in (green, base))
        if before != after or after[1] != 1:
            raise ValueError("not just a version bump")
        targets.append("./package.json")
    return targets


def plan(run):
    base, head, merge = (os.environ[key] for key in ("BASE_SHA", "HEAD_SHA", "GITHUB_SHA"))
    if git("rev-list", "-1", "--parents", "HEAD").decode().split() != [merge, base, head]:
        return "full", []
    if not isinstance(run, dict) or any(run.get(key) != value for key, value in {
        "event": "push", "head_branch": "main", "path": ".github/workflows/sast.yml",
        "status": "completed", "conclusion": "success",
    }.items()):
        return "full", []
    green = run["head_sha"]
    extra = [] if green == base else release_targets(green, base)
    targets = []
    for status, path in changes(base, merge):
        if status == "D" or not Path(path).is_file() or Path(path).resolve() != Path(path).absolute():
            return "full", []
        if path.endswith((".md", ".png", ".webp")) or path == ".clutch/friction.jsonl":
            continue
        if not UI.fullmatch(path) or SENSITIVE.search(path):
            return "full", []
        targets.append("./" + path)
    if not targets and not extra:
        return "docs", []
    return "changed", targets + extra


if __name__ == "__main__":
    try:
        mode, files = plan(json.load(sys.stdin))
    except (KeyError, OSError, ValueError, subprocess.CalledProcessError):
        mode, files = "full", []
    print("mode=" + mode)
    print("files=" + " ".join(files))
