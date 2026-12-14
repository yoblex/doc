import { useQuery } from "@tanstack/react-query";

export const KEYCLOAK_API = "/api/sso/keycloak";

export type KeycloakConfig =
  | { enabled: false }
  | { enabled: true; label: string; only: boolean };

async function fetchConfig(): Promise<KeycloakConfig> {
  const response = await fetch(`${KEYCLOAK_API}/config`, {
    credentials: "same-origin",
  });
  if (!response.ok) return { enabled: false };
  const body = await response.json();
  return body.data as KeycloakConfig;
}

export function useKeycloakConfig() {
  return useQuery({
    queryKey: ["keycloak-login-config"],
    queryFn: fetchConfig,
    staleTime: Infinity,
    retry: false,
  });
}

// True when people come from Keycloak: then Docmost has no invitations and
// no passwords to set or reset. Also true until the server has answered, so
// these controls do not flash up and vanish.
export function useKeycloakAccounts(): boolean {
  const { data } = useKeycloakConfig();
  return data?.enabled !== false;
}
