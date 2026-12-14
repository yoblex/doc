import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import KeycloakClosedPage from "./keycloak-closed-page";

// Answers /api/sso/keycloak/config as the server does: 404 when the module is off.
function serverSays(status: number, data?: object) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ data }), { status })),
  );
}

function openForgotPassword() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/forgot-password"]}>
        <Routes>
          <Route path="/home" element={<p>home page</p>} />
          <Route
            path="/forgot-password"
            element={
              <KeycloakClosedPage>
                <p>password form</p>
              </KeycloakClosedPage>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("leads to the home page with Keycloak login", async () => {
  serverSays(200, { enabled: true, label: "Keycloak", only: true });
  openForgotPassword();
  expect(await screen.findByText("home page")).toBeTruthy();
  expect(screen.queryByText("password form")).toBeNull();
});

it("leads to the home page with the owner's password fallback too", async () => {
  serverSays(200, { enabled: true, label: "Keycloak", only: false });
  openForgotPassword();
  expect(await screen.findByText("home page")).toBeTruthy();
});

it("shows the Docmost page when the module is off", async () => {
  serverSays(404);
  openForgotPassword();
  expect(await screen.findByText("password form")).toBeTruthy();
  expect(screen.queryByText("home page")).toBeNull();
});

it("shows nothing until the server has answered", () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>(() => {})),
  );
  openForgotPassword();
  expect(screen.queryByText("password form")).toBeNull();
  expect(screen.queryByText("home page")).toBeNull();
});
