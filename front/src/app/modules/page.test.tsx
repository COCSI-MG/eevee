import {
  render,
  screen,
  waitFor,
  cleanup,
  fireEvent,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ModulesPage from "./page";
import ModulesLayout from "./layout";
import { axiosClientWithAuth } from "@/app/integration/platform-api/client";
import { UserRole } from "@/app/interface/platform-api/user";

let role: string = UserRole.TEACHER;
jest.mock("@/hooks/use-auth-context", () => ({
  useAuthContext: () => ({ user: { userId: 7, role }, logout: jest.fn() }),
}));
jest.mock("@/app/integration/platform-api/client", () => ({
  axiosClientWithAuth: { get: jest.fn() },
}));
jest.mock("next/navigation", () => ({ usePathname: () => "/modules" }));
const sampleModule = {
  id: "ninetails",
  label: "Ninetails",
  description: "Workspace",
  route: "/ninetails/",
  healthPath: "/ninetails/api/healthz",
  status: "active",
  enabled: true,
  configured: true,
  state: "ready",
};
const fixture = (modules = [sampleModule]) => ({
  services: [{ id: "storage", label: "Armazenamento", state: "unavailable" }],
  modules,
});
let cache: QueryClient;
function show() {
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <ModulesPage />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  role = UserRole.TEACHER;
  global.fetch = jest.fn();
});
afterEach(() => {
  cleanup();
  cache?.clear();
});

it("keeps disabled modules visible, explains configuration and does not probe them", async () => {
  (axiosClientWithAuth.get as jest.Mock).mockResolvedValue({
    data: fixture([{ ...sampleModule, enabled: false }]),
  });
  show();
  expect(await screen.findByText("Desabilitado")).toBeInTheDocument();
  expect(
    screen.getByText(/As migrações não habilitam os serviços/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Abrir Ninetails" }),
  ).toBeDisabled();
  expect(fetch).not.toHaveBeenCalled();
});
it("shows dependency outages and only enables a responding module", async () => {
  (axiosClientWithAuth.get as jest.Mock).mockResolvedValue({ data: fixture() });
  show();
  expect(
    await screen.findByRole("link", { name: "Abrir Ninetails" }),
  ).toHaveAttribute("href", "/ninetails/");
  expect(screen.getByText("Indisponível")).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Saúde dos serviços" }),
  ).toBeInTheDocument();
  expect(axiosClientWithAuth.get).toHaveBeenCalledWith(
    "/platform/modules/status",
  );
  expect(fetch).not.toHaveBeenCalled();
});
it("does not expose a launch link for a stopped or unconfigured module", async () => {
  (axiosClientWithAuth.get as jest.Mock).mockResolvedValue({
    data: fixture([{ ...sampleModule, configured: false }]),
  });
  show();
  expect(await screen.findByText("Configuração pendente")).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  cleanup();
  cache.clear();
  (axiosClientWithAuth.get as jest.Mock).mockResolvedValue({
    data: fixture([{ ...sampleModule, state: "unavailable" }]),
  });
  show();
  expect(await screen.findByText("Serviço indisponível")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Abrir Ninetails" }),
  ).toBeDisabled();
});
it("reports API failure as an error rather than no enabled modules", async () => {
  (axiosClientWithAuth.get as jest.Mock).mockRejectedValue(
    new Error("Offline"),
  );
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível consultar os serviços",
  );
  expect(screen.queryByText("Desabilitado")).not.toBeInTheDocument();
});
it("does not retain a ready launch link after a failed status refresh", async () => {
  (axiosClientWithAuth.get as jest.Mock).mockResolvedValue({ data: fixture() });
  show();
  await screen.findByRole("link", { name: "Abrir Ninetails" });
  (axiosClientWithAuth.get as jest.Mock).mockRejectedValue(
    new Error("Offline"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Atualizar status" }));
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("link", { name: "Abrir Ninetails" }),
  ).not.toBeInTheDocument();
});
it("restores teacher navigation and student navigation on the modules route", async () => {
  const view = render(
    <ModulesLayout>
      <p>Module content</p>
    </ModulesLayout>,
  );
  expect(screen.getByRole("link", { name: "Módulos" })).toHaveAttribute(
    "href",
    "/modules",
  );
  expect(screen.getByRole("link", { name: "Turmas" })).toHaveAttribute(
    "href",
    "/admin/classes",
  );
  view.unmount();
  role = UserRole.STUDENT;
  render(
    <ModulesLayout>
      <p>Module content</p>
    </ModulesLayout>,
  );
  expect(screen.getByRole("link", { name: "Módulos" })).toHaveAttribute(
    "href",
    "/modules",
  );
  expect(screen.getByRole("link", { name: "Turmas" })).toHaveAttribute(
    "href",
    "/classes",
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("link", { name: "Usuários" }),
    ).not.toBeInTheDocument(),
  );
});
