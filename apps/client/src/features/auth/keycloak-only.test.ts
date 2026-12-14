// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// With Keycloak login the server module closes Docmost's password and
// invitation addresses. This guard keeps every way to them in the interface
// known: a Docmost release that uses them from a new place turns it red.
// Whoever merges the release hides that place with useKeycloakAccounts() or
// KeycloakClosedPage and brings the lists below up to date.

const SRC = fileURLToPath(new URL("../..", import.meta.url));
const SERVER_POLICY = join(
  SRC,
  "../../server/src/integrations/keycloak-login/keycloak-login.policy.ts",
);
const AUTH_SERVICE = "features/auth/services/auth-service.ts";
const WORKSPACE_SERVICE = "features/workspace/services/workspace-service.ts";

// The client function that calls each closed address: "<file> <function>".
const CALLERS: Record<string, string> = {
  "auth/change-password": `${AUTH_SERVICE} changePassword`,
  "auth/forgot-password": `${AUTH_SERVICE} forgotPassword`,
  "auth/password-reset": `${AUTH_SERVICE} passwordReset`,
  "auth/verify-token": `${AUTH_SERVICE} verifyUserToken`,
  "workspace/invites/info": `${WORKSPACE_SERVICE} getInvitationById`,
  "workspace/invites/create": `${WORKSPACE_SERVICE} createInvitation`,
  "workspace/invites/resend": `${WORKSPACE_SERVICE} resendInvitation`,
  "workspace/invites/revoke": `${WORKSPACE_SERVICE} revokeInvitation`,
  "workspace/invites/accept": `${WORKSPACE_SERVICE} acceptInvitation`,
  "workspace/invites/link": `${WORKSPACE_SERVICE} getInviteLink`,
};

// Hooks, components, pages and route names built on those functions.
const BUILT_ON = [
  "useVerifyUserTokenQuery",
  "useCreateInvitationMutation",
  "useResendInvitationMutation",
  "useRevokeInvitationMutation",
  "useGetInvitationQuery",
  "invitationSignup",
  "ChangePassword",
  "WorkspaceInviteForm",
  "WorkspaceInviteModal",
  "WorkspaceInvitesTable",
  "InviteActionMenu",
  "ForgotPasswordForm",
  "PasswordResetForm",
  "InviteSignUpForm",
  "ForgotPassword",
  "PasswordReset",
  "InviteSignup",
  "FORGOT_PASSWORD",
  "PASSWORD_RESET",
];

// A string that starts with the path of a closed page.
const PAGE_PATH = /["'`]\/(forgot-password|password-reset|invites)\b/;

// Files of the open interface that show closed pieces, and the check each
// makes for Keycloak login.
const ENTRIES: Record<string, string> = {
  "App.tsx": "<KeycloakClosedPage>",
  "components/layouts/global/global-sidebar.tsx": "useKeycloakAccounts()",
  "features/auth/components/login-form.tsx": "useKeycloakAccounts()",
  "pages/settings/account/account-settings.tsx": "useKeycloakAccounts()",
  "pages/settings/workspace/workspace-members.tsx": "useKeycloakAccounts()",
};

// Every file that names a closed piece, and how many times. Besides ENTRIES
// these are the closed pieces themselves, the route names in app-route.ts and
// the list of pages api-client.ts does not send to the login page.
const USES: Record<string, Record<string, number>> = {
  "App.tsx": {
    ForgotPassword: 2,
    PasswordReset: 2,
    InviteSignup: 2,
    "/forgot-password": 1,
    "/password-reset": 1,
    "/invites": 1,
  },
  "components/layouts/global/global-sidebar.tsx": { WorkspaceInviteForm: 2 },
  "features/auth/components/forgot-password-form.tsx": {
    forgotPassword: 2,
    ForgotPasswordForm: 1,
  },
  "features/auth/components/invite-sign-up-form.tsx": {
    useGetInvitationQuery: 2,
    invitationSignup: 2,
    InviteSignUpForm: 1,
  },
  "features/auth/components/login-form.tsx": { FORGOT_PASSWORD: 1 },
  "features/auth/components/password-reset-form.tsx": {
    passwordReset: 2,
    PasswordResetForm: 1,
  },
  "features/auth/hooks/use-auth.ts": {
    forgotPassword: 3,
    passwordReset: 3,
    verifyUserToken: 3,
    acceptInvitation: 2,
    invitationSignup: 1,
  },
  "features/auth/queries/auth-query.tsx": {
    verifyUserToken: 2,
    useVerifyUserTokenQuery: 1,
  },
  [AUTH_SERVICE]: {
    changePassword: 1,
    forgotPassword: 1,
    passwordReset: 1,
    verifyUserToken: 1,
  },
  "features/user/components/change-password.tsx": {
    changePassword: 2,
    ChangePassword: 1,
  },
  "features/workspace/components/members/components/invite-action-menu.tsx": {
    getInviteLink: 2,
    useResendInvitationMutation: 2,
    useRevokeInvitationMutation: 2,
    InviteActionMenu: 1,
  },
  "features/workspace/components/members/components/workspace-invite-form.tsx":
    { useCreateInvitationMutation: 2, WorkspaceInviteForm: 1 },
  "features/workspace/components/members/components/workspace-invite-modal.tsx":
    { WorkspaceInviteForm: 2, WorkspaceInviteModal: 1 },
  "features/workspace/components/members/components/workspace-invites-table.tsx":
    { InviteActionMenu: 2, WorkspaceInvitesTable: 1 },
  "features/workspace/queries/workspace-query.ts": {
    getInvitationById: 2,
    createInvitation: 2,
    resendInvitation: 2,
    revokeInvitation: 2,
    useCreateInvitationMutation: 1,
    useResendInvitationMutation: 1,
    useRevokeInvitationMutation: 1,
    useGetInvitationQuery: 1,
  },
  [WORKSPACE_SERVICE]: {
    getInvitationById: 1,
    createInvitation: 1,
    resendInvitation: 1,
    revokeInvitation: 1,
    acceptInvitation: 1,
    getInviteLink: 1,
  },
  "lib/api-client.ts": {
    FORGOT_PASSWORD: 1,
    PASSWORD_RESET: 1,
    "/invites": 1,
  },
  "lib/app-route.ts": {
    FORGOT_PASSWORD: 1,
    PASSWORD_RESET: 1,
    "/forgot-password": 1,
    "/password-reset": 1,
  },
  "pages/auth/forgot-password.tsx": {
    ForgotPasswordForm: 2,
    ForgotPassword: 1,
  },
  "pages/auth/invite-signup.tsx": { InviteSignUpForm: 2, InviteSignup: 1 },
  "pages/auth/password-reset.tsx": {
    useVerifyUserTokenQuery: 2,
    PasswordResetForm: 2,
    PasswordReset: 1,
  },
  "pages/settings/account/account-settings.tsx": { ChangePassword: 2 },
  "pages/settings/workspace/workspace-members.tsx": {
    WorkspaceInviteModal: 2,
    WorkspaceInvitesTable: 2,
  },
};

const CLOSED_NAMES = [
  ...Object.values(CALLERS).map((caller) => caller.split(" ")[1]),
  ...BUILT_ON,
];

function sources(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    const code =
      /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name);
    return code ? [relative(SRC, path)] : [];
  });
}

function read(file: string): string {
  return readFileSync(join(SRC, file), "utf8");
}

function closedRoutesOfServer(): string[] {
  const list = readFileSync(SERVER_POLICY, "utf8").match(
    /CLOSED_ROUTES = \[([^\]]*)\]/,
  );
  return [...(list?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

// "<file> <function>" for every place that names a closed address.
function callersFound(): string[] {
  return sources().flatMap((file) => {
    const text = read(file);
    return Object.keys(CALLERS).flatMap((route) =>
      [...text.matchAll(new RegExp(`["'\`]/${route}["'\`]`, "g"))].map(
        (call) => {
          const before = text.slice(0, call.index);
          const functions = [...before.matchAll(/function (\w+)/g)];
          return `${file} ${functions[functions.length - 1]?.[1]}`;
        },
      ),
    );
  });
}

function usesFound(): Record<string, Record<string, number>> {
  const found: Record<string, Record<string, number>> = {};
  for (const file of sources()) {
    const text = read(file);
    const counts: Record<string, number> = {};
    for (const name of CLOSED_NAMES) {
      const count = text.match(new RegExp(`\\b${name}\\b`, "g"))?.length;
      if (count) counts[name] = count;
    }
    for (const [, page] of text.matchAll(new RegExp(PAGE_PATH, "g"))) {
      counts[`/${page}`] = (counts[`/${page}`] ?? 0) + 1;
    }
    if (Object.keys(counts).length > 0) found[file] = counts;
  }
  return found;
}

describe("closed Docmost functions with Keycloak login", () => {
  it("are the addresses the server module closes", () => {
    expect(Object.keys(CALLERS).sort()).toEqual(closedRoutesOfServer().sort());
  });

  it("each address is called from one client function", () => {
    expect(callersFound().sort()).toEqual(Object.values(CALLERS).sort());
  });

  it("are used only in the files listed, as many times as listed", () => {
    expect(usesFound()).toEqual(USES);
  });

  it("every file of the open interface that shows them checks for Keycloak", () => {
    const missing = Object.entries(ENTRIES)
      .filter(([file, check]) => !(file in USES) || !read(file).includes(check))
      .map(([file]) => file);
    expect(missing).toEqual([]);
  });

  it("every route to a closed page goes through KeycloakClosedPage", () => {
    const routes = read("App.tsx")
      .split("\n")
      .filter((line) => line.includes("<Route") && PAGE_PATH.test(line));
    expect(routes).toHaveLength(3);
    expect(
      routes.filter((line) => !line.includes("<KeycloakClosedPage>")),
    ).toEqual([]);
  });
});
