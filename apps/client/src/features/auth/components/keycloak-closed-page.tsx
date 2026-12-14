import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import APP_ROUTE from "@/lib/app-route.ts";
import { useKeycloakConfig } from "@/features/auth/hooks/use-keycloak-login.ts";

// A Docmost page to set a password or accept an invitation. People come from
// Keycloak, so with the module on the page leads to the home page instead.
export default function KeycloakClosedPage({
  children,
}: {
  children: ReactNode;
}) {
  const { data, isPending } = useKeycloakConfig();
  if (isPending) return null;
  if (data?.enabled === false) return <>{children}</>;
  return <Navigate to={APP_ROUTE.HOME} replace />;
}
