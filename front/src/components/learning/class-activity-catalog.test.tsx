import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ActivitySummaryV1 } from "@cocsi-mg/eevee-integration-module";
import { Activities } from "@/app/integration/platform-api/activity";
import { ActivityCards, ClassActivityCatalog } from "./class-activity-catalog";

jest.mock("@/app/integration/platform-api/activity", () => ({
  Activities: {
    catalog: jest.fn(),
    providers: jest.fn(),
    experiences: jest.fn(),
    sourceCatalog: jest.fn(),
    bind: jest.fn(),
  },
}));

jest.mock("@/components/shared/markdown-content", () => ({
  MarkdownContent: ({ content }: { content: string }) => <div>{content}</div>,
}));
const classId = 31;
function summary(
  providerId: string,
  title: string,
  mode: "practice" | "graded",
  href: string,
): ActivitySummaryV1 {
  return {
    schemaVersion: 1,
    reference: { providerId, activityId: "same-local-id" },
    classId: String(classId),
    title,
    description: `${title}: descrição pública`,
    capabilities: ["open"],
    permittedExperiences: ["synthetic-editor"],
    availability: { state: "available", startAt: null, dueAt: null },
    assessment: { mode, maxAttempts: 0 },
    progress: { state: "not-started", score: null },
    actions: [
      {
        id: "synthetic-editor",
        label: "Abrir atividade",
        href,
        disabled: false,
      },
    ],
  };
}
const mixed = [
  summary(
    "assignments",
    "Trabalho do worker",
    "graded",
    "/assignment/12/workspace",
  ),
  summary("learning", "Conversão de bases", "practice", "/learning/22"),
  summary(
    "synthetic-orbit",
    "Laboratório de outro provedor",
    "practice",
    "/modules/orbit/launch?activity=33&classId=31",
  ),
];
const caches: QueryClient[] = [];
function show(manage = false) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  caches.push(cache);
  return render(
    <QueryClientProvider client={cache}>
      <ClassActivityCatalog classId={classId} manage={manage} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.resetAllMocks();
  (Activities.catalog as jest.Mock).mockResolvedValue(mixed);
  (Activities.providers as jest.Mock).mockResolvedValue([]);
  (Activities.experiences as jest.Mock).mockResolvedValue([]);
  (Activities.sourceCatalog as jest.Mock).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  for (const cache of caches.splice(0)) cache.clear();
});

it("renders native worker, native learning and an unknown provider with the same action contract", () => {
  render(<ActivityCards activities={mixed} />);
  for (const activity of mixed) {
    expect(screen.getByText(activity.title)).toBeVisible();
    expect(screen.getByText(activity.description)).toBeVisible();
  }
  const links = screen.getAllByRole("link", { name: "Abrir atividade" });
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    mixed.map((activity) => activity.actions[0].href),
  );
  expect(screen.getAllByText("Prática · sem nota · Disponível")).toHaveLength(
    2,
  );
  expect(screen.getByText("Atividade avaliada · Disponível")).toBeVisible();
});

it.each(mixed)(
  "applies unavailable and extra experience actions to $reference.providerId without a provider-specific UI",
  (activity) => {
    render(
      <ActivityCards
        activities={[
          {
            ...activity,
            availability: { ...activity.availability, state: "suspended" },
            progress: { state: "completed", score: 0.875 },
            actions: [
              { ...activity.actions[0], disabled: true },
              {
                id: "another-experience",
                label: "Rever atividade",
                href: "/generic/review",
                disabled: false,
              },
            ],
          },
        ]}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Abrir atividade" }),
    ).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Abrir atividade" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Rever atividade" }),
    ).toHaveAttribute("href", "/generic/review");
    expect(screen.getByText(/Acesso suspenso/)).toBeVisible();
    expect(screen.getByText("Concluída")).toBeVisible();
    expect(screen.getByText("Último resultado: 88%")).toBeVisible();
  },
);

it("filters assessment mode across the whole mixed catalog and hides management from students", async () => {
  show();
  expect(await screen.findByText("Trabalho do worker")).toBeVisible();
  expect(Activities.catalog).toHaveBeenCalledWith(classId);
  expect(Activities.providers).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Módulo")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Práticas" }));
  expect(screen.queryByText("Trabalho do worker")).toBeNull();
  expect(screen.getByText("Conversão de bases")).toBeVisible();
  expect(screen.getByText("Laboratório de outro provedor")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Com nota" }));
  expect(screen.getByText("Trabalho do worker")).toBeVisible();
  expect(screen.queryByText("Conversão de bases")).toBeNull();
  expect(screen.queryByText("Laboratório de outro provedor")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Todas" }));
  expect(screen.getAllByRole("link", { name: "Abrir atividade" })).toHaveLength(
    3,
  );
});

it("lets the user retry a failed catalog without requiring a module-specific route", async () => {
  (Activities.catalog as jest.Mock)
    .mockRejectedValueOnce(new Error("synthetic outage"))
    .mockResolvedValue(mixed);
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Não foi possível carregar as atividades.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(
    await screen.findByText("Laboratório de outro provedor"),
  ).toBeVisible();
});
it("uses one creation entry with discipline context for every module", async () => {
  show(true);
  expect(
    await screen.findByRole("link", { name: "Nova atividade" }),
  ).toHaveAttribute("href", "/admin/assignments/create?classId=31");
  expect(Activities.providers).not.toHaveBeenCalled();
  expect(Activities.sourceCatalog).not.toHaveBeenCalled();
});
