import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Anchor, Button, Divider, Stack } from "@mantine/core";
import { IconLock } from "@tabler/icons-react";
import { getRedirectParam } from "@/lib/app-route.ts";
import useCurrentUser from "@/features/user/hooks/use-current-user.ts";

const API = "/api/sso/keycloak";
const AUTO_ATTEMPT_KEY = "docmost:keycloakAutoAttempt";
const AUTO_ATTEMPT_TTL_MS = 5 * 60_000;

type KeycloakConfig =
  | { enabled: false }
  | { enabled: true; label: string; only: boolean };

// Keys are the failure codes the server puts into ?keycloak_error=.
const FAILURE_MESSAGES: Record<string, string> = {
  state:
    "Вход начат больше 10 минут назад или в другой вкладке. Войдите ещё раз.",
  keycloak: "Keycloak не ответил или вход был отменён. Войдите ещё раз.",
  claims: "Keycloak не передал номер учётки. Обратитесь к администратору.",
  "no-email": "В учётке нет подтверждённой почты. Обратитесь к администратору.",
  "no-group":
    "У учётки нет доступа к документации: она не входит ни в одну группу Keycloak с доступом. Обратитесь к администратору.",
  disabled: "Пользователь отключён в Docmost. Обратитесь к администратору.",
  "account-taken":
    "Пользователь Docmost с этой почтой привязан к другой учётке Keycloak. Обратитесь к администратору.",
  internal: "Ошибка на сервере Docmost, подробности в его журнале.",
};

async function fetchConfig(): Promise<KeycloakConfig> {
  const response = await fetch(`${API}/config`, {
    credentials: "same-origin",
  });
  if (!response.ok) return { enabled: false };
  const body = await response.json();
  return body.data as KeycloakConfig;
}

// A failed automatic trip to Keycloak must not turn into a redirect loop.
function recentAutoAttempt(): boolean {
  try {
    const at = Number(window.sessionStorage.getItem(AUTO_ATTEMPT_KEY));
    return Number.isFinite(at) && Date.now() - at < AUTO_ATTEMPT_TTL_MS;
  } catch {
    return false;
  }
}

// False when the browser keeps no sessionStorage: then the page only shows
// the button, since a loop could not be noticed.
function markAutoAttempt(): boolean {
  try {
    window.sessionStorage.setItem(AUTO_ATTEMPT_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

export default function KeycloakLogin() {
  const { data: config } = useQuery({
    queryKey: ["keycloak-login-config"],
    queryFn: fetchConfig,
    staleTime: Infinity,
    retry: false,
  });
  const { data: currentUser } = useCurrentUser();
  const autoRedirected = useRef(false);

  const params = new URLSearchParams(window.location.search);
  const failure = params.get("keycloak_error");
  const loggedOut = params.has("logout");
  const redirect = getRedirectParam();
  const loginUrl = redirect
    ? `${API}/login?redirect=${encodeURIComponent(redirect)}`
    : `${API}/login`;

  // With KEYCLOAK_ONLY there is nothing else to choose: go straight on,
  // unless the person has just left, came back with an error or is in.
  useEffect(() => {
    if (autoRedirected.current || !config?.enabled || !config.only) return;
    if (currentUser?.user || failure || loggedOut || recentAutoAttempt()) {
      return;
    }
    if (!markAutoAttempt()) return;
    autoRedirected.current = true;
    window.location.href = loginUrl;
  }, [config, currentUser, failure, loggedOut, loginUrl]);

  if (!config?.enabled) return null;

  return (
    <Stack gap="sm" mb={config.only ? 0 : "xs"}>
      {failure && (
        <Alert color="red" variant="light">
          {FAILURE_MESSAGES[failure] ?? FAILURE_MESSAGES.internal}
        </Alert>
      )}
      <Button
        component="a"
        href={loginUrl}
        leftSection={<IconLock size={16} />}
        variant="default"
        fullWidth
      >
        {config.label}
      </Button>
      {loggedOut && (
        <Anchor href={`${API}/logout`} size="sm" ta="center">
          Выйти из Keycloak
        </Anchor>
      )}
      {!config.only && <Divider label="или" labelPosition="center" />}
    </Stack>
  );
}
