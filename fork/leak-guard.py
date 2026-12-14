#!/usr/bin/env python3
"""Leak guard for the public fork.

Refuses a push when the commits being pushed add something that points at a
real home lab or a real person: private and CGNAT IPv4 addresses, MAC
addresses, e-mails outside example domains, UUID v4 (Keycloak user ids look
like this), private keys, tokens, JWTs, secret-looking assignments, binary
files, or anything from the owner's private list.

    fork/leak-guard.py <rev-list arguments>   e.g. fork/leak-guard.py origin/main..HEAD
    fork/leak-guard.py --pre-push <remote>    reads git's pre-push lines from stdin

Only added lines, commit messages and file paths are scanned. Docmost's own
commits (the upstream remote and release tags vX.Y.Z) are skipped.

The private list is <git dir>/info/leak-patterns: one regular expression per
line, matched case-insensitively, '#' starts a comment. It never leaves the
clone, and the guard refuses to run without it.

fork/leak-allow holds regular expressions of lines that may pass anyway
(invented test data that only looks real).
"""

import os
import re
import subprocess
import sys

PATTERNS = [
    (
        "private IPv4 address",
        re.compile(
            r"(?<![\d.])(?:10(?:\.\d{1,3}){3}"
            r"|192\.168(?:\.\d{1,3}){2}"
            r"|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}"
            r"|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2})(?![\d.])"
        ),
    ),
    (
        "MAC address",
        re.compile(
            r"(?<![0-9A-Fa-f:-])[0-9A-Fa-f]{2}([:-])(?:[0-9A-Fa-f]{2}\1){4}"
            r"[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])"
        ),
    ),
    (
        "UUID v4 (real user id?)",
        re.compile(
            r"\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b",
            re.I,
        ),
    ),
    ("private key", re.compile(r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----")),
    (
        "token",
        re.compile(
            r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}"
            r"|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}"
            r"|sk-[A-Za-z0-9_-]{20,}|glpat-[A-Za-z0-9_-]{20,})"
        ),
    ),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}")),
    (
        "secret assignment",
        re.compile(
            r"(?i)(?:secret|password|passwd|token|api[_-]?key|private[_-]?key)\w*"
            r"['\"]?\s*[:=]\s*['\"][^'\"\s]{16,}['\"]"
        ),
    ),
]

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})")
ALLOWED_EMAIL_DOMAIN = re.compile(
    r"(?i)^(?:(?:[a-z0-9-]+\.)*example\.(?:com|net|org)"
    r"|(?:[a-z0-9-]+\.)+(?:example|test|invalid|localhost)"
    r"|users\.noreply\.github\.com|docmost\.com)$"
)
# Docmost release tags; commits under them are Docmost's, not ours.
RELEASE_TAG = re.compile(r"^v\d+\.\d+\.\d+$")
ZERO = re.compile(r"^0+$")


def git(*args, stdin=None):
    return subprocess.run(
        ["git", *args], check=True, capture_output=True, input=stdin
    ).stdout.decode("utf-8", "replace")


def load_patterns(path, required):
    if not os.path.exists(path):
        if required:
            sys.exit(
                f"leak-guard: no private list {path}\n"
                "  create it: one regex per line (home addresses, names, e-mails, ids)"
            )
        return []
    patterns = []
    with open(path, encoding="utf-8") as f:
        for number, raw in enumerate(f, 1):
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            try:
                patterns.append(re.compile(line, re.I))
            except re.error as e:
                sys.exit(f"leak-guard: {path}:{number}: bad regex: {e}")
    return patterns


def docmost_refs():
    refs = git(
        "for-each-ref", "--format=%(refname)", "refs/remotes/upstream", "refs/tags"
    ).split()
    return [
        r
        for r in refs
        if r.startswith("refs/remotes/upstream/")
        or RELEASE_TAG.match(r[len("refs/tags/"):])
    ]


def commits(rev_args):
    out = git("rev-list", "--reverse", *rev_args, "--not", *docmost_refs())
    return out.split()


def added_lines(commit):
    """Yields (path, line number, text) for what the commit adds.

    Merges are read as combined diffs (--cc): only lines the merge itself
    introduces, that is conflict resolutions, not what it brings from parents.
    """
    diff = git(
        "show", "--format=", "--no-color", "--no-ext-diff", "--unified=0",
        "--cc", "--no-renames", commit,
    )
    path, line, cols, in_header = None, 0, 1, False
    for text in diff.split("\n"):
        if text.startswith("diff --git ") or text.startswith("diff --cc "):
            path, in_header = None, True
            continue
        if in_header and not text.startswith("@@"):
            if text.startswith("+++ "):
                target = text[4:]
                path = None if target == "/dev/null" else re.sub(r"^b/", "", target)
                if path:
                    yield path, 0, path
            elif text.startswith("Binary files "):
                yield "(binary)", 0, text
            continue
        in_header = False
        if text.startswith("@@"):
            cols = len(text) - len(text.lstrip("@")) - 1
            target = next(t for t in text.split() if t.startswith("+"))
            line = int(target[1:].split(",")[0])
            continue
        if path is None or text.startswith("\\"):
            continue
        prefix, body = text[:cols], text[cols:]
        if "-" in prefix:
            continue
        if "+" in prefix:
            yield path, line, body
        line += 1


def mask(value):
    value = value.strip()
    return value[:4] + "..." if len(value) > 6 else "..."


def scan(commit, private, allow):
    findings = []
    message = git("log", "-1", "--format=%B", commit)
    lines = [("(message)", n, t) for n, t in enumerate(message.split("\n"), 1)]
    lines += list(added_lines(commit))
    for path, number, text in lines:
        if any(a.search(text) for a in allow):
            continue
        hits = []
        if path == "(binary)":
            hits.append(("binary file, check it by eye", text))
        for kind, pattern in PATTERNS:
            m = pattern.search(text)
            if m:
                hits.append((kind, mask(m.group(0))))
        for m in EMAIL.finditer(text):
            if not ALLOWED_EMAIL_DOMAIN.match(m.group(1)):
                hits.append(("e-mail", mask(m.group(0))))
        for index, pattern in enumerate(private, 1):
            if pattern.search(text):
                hits.append((f"private list, pattern {index}", "..."))
        for kind, shown in hits:
            where = f"{path}:{number}" if number else path
            findings.append(f"{commit[:10]}  {where}  {kind}: {shown}")
    return findings


def pre_push_ranges(remote):
    ranges = []
    for raw in sys.stdin.read().splitlines():
        parts = raw.split()
        if len(parts) != 4:
            continue
        local_ref, local_oid, remote_ref, _ = parts
        if ZERO.match(local_oid):
            continue  # deleting a remote branch
        ranges.append((remote_ref, [local_oid, "--not", f"--remotes={remote}"]))
    return ranges


def main(argv):
    root = git("rev-parse", "--show-toplevel").strip()
    git_dir = git("rev-parse", "--path-format=absolute", "--git-common-dir").strip()
    private = load_patterns(os.path.join(git_dir, "info", "leak-patterns"), True)
    allow = load_patterns(os.path.join(root, "fork", "leak-allow"), False)

    if argv[:1] == ["--pre-push"]:
        if len(argv) < 2:
            sys.exit("leak-guard: --pre-push needs the remote name")
        ranges = pre_push_ranges(argv[1])
    else:
        if not argv:
            sys.exit(__doc__)
        ranges = [(" ".join(argv), argv)]

    total, findings = 0, []
    for _, rev_args in ranges:
        for commit in commits(rev_args):
            total += 1
            findings += scan(commit, private, allow)

    if findings:
        print("leak-guard: push refused, these commits add something that may be private:")
        print("\n".join("  " + f for f in findings))
        print("Fix the commits (rebase before the first push) or, for invented data,")
        print("add a pattern to fork/leak-allow.")
        return 1
    print(f"leak-guard: {total} commit(s) checked, nothing private found")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
