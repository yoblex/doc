"""Tests for fork/leak-guard.py on throwaway repositories.

    python3 -m unittest discover -s fork -p 'test_*.py'

Values that look private are glued from parts, so this file itself passes
the guard.
"""

import os
import subprocess
import sys
import tempfile
import unittest

GUARD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "leak-guard.py")

HOME_ADDRESS = "192." + "168.7.20"
CGNAT_ADDRESS = "100." + "100.1.2"
MAC = ":".join(["bc", "24", "11", "0a", "0b", "0c"])
REAL_SUB = "3f2b9c1e-" + "8d4a-4b6f-9e21-" + "5a7c3d9e0f12"
INVENTED_SUB = "11111111-1111-1111-1111-111111111111"
PERSONAL_MAIL = "someone" + "@" + "mail-provider.net"
GITHUB_TOKEN = "ghp" + "_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"
PRIVATE_KEY = "-----BEGIN " + "OPENSSH PRIVATE KEY-----"
JWT = "eyJ" + "hbGciOiJIUzI1NiJ9." + "eyJ" + "zdWIiOiIxMjM0NTY3ODkwIn0.sig"
SECRET = "client_secret = '" + "x7Hq2LmP9vR4tW8yZ1aB" + "'"
OWNER_WORD = "zebracorn"


class LeakGuardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.com")
        self.write_private(OWNER_WORD + "\n# comment\n")
        self.commit("README.md", "hello\n", "init")

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        return subprocess.run(
            ["git", *args], cwd=self.repo, check=True, capture_output=True, text=True
        ).stdout

    def write_private(self, text):
        with open(os.path.join(self.repo, ".git", "info", "leak-patterns"), "w") as f:
            f.write(text)

    def commit(self, path, text, message):
        full = os.path.join(self.repo, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w") as f:
            f.write(text)
        self.git("add", path)
        self.git("commit", "-q", "-m", message)

    def guard(self, *args):
        result = subprocess.run(
            [sys.executable, GUARD, *(args or ["HEAD"])],
            cwd=self.repo,
            capture_output=True,
            text=True,
        )
        return result.returncode, result.stdout + result.stderr

    def assert_refused(self, kind):
        code, out = self.guard()
        self.assertEqual(code, 1, out)
        self.assertIn(kind, out)
        return out

    def test_clean_history_passes(self):
        self.commit("src/a.ts", "export const a = 1;\n", "add a")
        code, out = self.guard()
        self.assertEqual(code, 0, out)
        self.assertIn("2 commit(s) checked", out)

    def test_each_kind_is_refused(self):
        cases = [
            (HOME_ADDRESS, "private IPv4 address"),
            (CGNAT_ADDRESS, "private IPv4 address"),
            (MAC, "MAC address"),
            (REAL_SUB, "UUID v4"),
            (PERSONAL_MAIL, "e-mail"),
            (GITHUB_TOKEN, "token"),
            (PRIVATE_KEY, "private key"),
            (JWT, "JWT"),
            (SECRET, "secret assignment"),
            (OWNER_WORD, "private list, pattern 1"),
        ]
        for value, kind in cases:
            with self.subTest(kind=kind, value=value[:6]):
                self.git("reset", "-q", "--hard", "HEAD")
                self.commit("src/leak.ts", f"const x = '{value}';\n", "add leak")
                self.assert_refused(kind)
                self.git("reset", "-q", "--hard", "HEAD~1")

    def test_value_is_not_printed(self):
        self.commit("src/leak.ts", f"const t = '{GITHUB_TOKEN}';\n", "add token")
        out = self.assert_refused("token")
        self.assertNotIn(GITHUB_TOKEN, out)

    def test_invented_data_passes(self):
        text = (
            f"sub: '{INVENTED_SUB}'\n"
            "email: 'alice@example.com'\n"
            "mail: 'bob@corp.example'\n"
            "host: '192.0.2.10'\n"
            "version: '10.2.3'\n"
        )
        self.commit("test/data.ts", text, "invented data")
        code, out = self.guard()
        self.assertEqual(code, 0, out)

    def test_leak_removed_later_is_still_refused(self):
        self.commit("src/a.ts", f"ip = '{HOME_ADDRESS}'\n", "add address")
        self.commit("src/a.ts", "ip = '192.0.2.1'\n", "replace address")
        out = self.assert_refused("private IPv4 address")
        self.assertIn("src/a.ts:1", out)

    def test_commit_message_and_path_are_scanned(self):
        self.commit("src/b.ts", "x\n", f"talk to {HOME_ADDRESS}")
        self.assertIn("(message)", self.assert_refused("private IPv4 address"))
        self.git("reset", "-q", "--hard", "HEAD~1")
        self.commit(f"notes/{OWNER_WORD}.md", "x\n", "notes")
        self.assert_refused("private list")

    def test_binary_file_is_refused(self):
        with open(os.path.join(self.repo, "shot.png"), "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n\x00\x00\x00")
        self.git("add", "shot.png")
        self.git("commit", "-q", "-m", "screenshot")
        self.assert_refused("binary file")

    def test_allow_list_lets_a_line_pass(self):
        self.commit("fork/leak-allow", r"^ip = '192\.168\.7\.20'$" + "\n", "allow")
        self.commit("src/a.ts", f"ip = '{HOME_ADDRESS}'\n", "allowed address")
        code, out = self.guard()
        self.assertEqual(code, 0, out)

    def test_docmost_release_commits_are_skipped(self):
        self.commit("src/up.ts", f"ip = '{HOME_ADDRESS}'\n", "upstream code")
        self.git("tag", "v1.2.3")
        self.commit("src/ours.ts", "x = 1\n", "our change")
        code, out = self.guard()
        self.assertEqual(code, 0, out)
        self.assertIn("1 commit(s) checked", out)

    def test_merge_resolution_is_scanned(self):
        self.commit("conf.ts", "a = 1\n", "base")
        self.git("checkout", "-q", "-b", "side")
        self.commit("conf.ts", "a = 2\n", "side")
        self.git("checkout", "-q", "main")
        self.commit("conf.ts", "a = 3\n", "main")
        subprocess.run(["git", "merge", "-q", "side"], cwd=self.repo, capture_output=True)
        with open(os.path.join(self.repo, "conf.ts"), "w") as f:
            f.write(f"a = '{HOME_ADDRESS}'\n")
        self.git("add", "conf.ts")
        self.git("commit", "-q", "--no-edit")
        self.assertIn("conf.ts:1", self.assert_refused("private IPv4 address"))

    def test_missing_private_list_refuses(self):
        os.remove(os.path.join(self.repo, ".git", "info", "leak-patterns"))
        code, out = self.guard()
        self.assertNotEqual(code, 0)
        self.assertIn("no private list", out)

    def test_pre_push_mode_checks_only_new_commits(self):
        self.commit("src/a.ts", f"ip = '{HOME_ADDRESS}'\n", "pushed before")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.commit("src/b.ts", "x = 1\n", "new")
        head = self.git("rev-parse", "HEAD").strip()
        line = f"refs/heads/main {head} refs/heads/main {'0' * 40}\n"
        result = subprocess.run(
            [sys.executable, GUARD, "--pre-push", "origin"],
            cwd=self.repo,
            input=line,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("1 commit(s) checked", result.stdout)


if __name__ == "__main__":
    unittest.main()
