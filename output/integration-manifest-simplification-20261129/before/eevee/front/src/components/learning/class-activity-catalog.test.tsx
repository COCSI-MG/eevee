import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ActivitySummaryV1 } from "@cocsi-mg/eevee-learning-module-contracts";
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
it('links reviewed subsystem authoring generically from the class feed', async()=>{
  (Activities.experiences as jest.Mock).mockResolvedValue([
    {id:'synthetic-orbit',label:'Outro ambiente',enabled:true,authoringHref:'/modules/orbit/'},
    {id:'disabled',label:'Desabilitado',enabled:false,authoringHref:'/modules/disabled/'},
  ]);
  show(true);
  expect(await screen.findByRole('link',{name:'Criar ou vincular · Outro ambiente'})).toHaveAttribute('href','/modules/orbit/?classId=31');
  expect(screen.queryByRole('link',{name:/Desabilitado/})).toBeNull();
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

it("lets a teacher bind an arbitrary enabled provider source to this class and refreshes the catalog", async () => {
  const providerId = "synthetic-fourth-provider",
    externalId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  (Activities.providers as jest.Mock).mockResolvedValue([
    { id: providerId, label: "Módulo sintético", enabled: true },
    { id: "disabled-provider", label: "Módulo desativado", enabled: false },
  ]);
  (Activities.sourceCatalog as jest.Mock).mockResolvedValue([
    { id: externalId, title: "Fonte sintética" },
  ]);
  (Activities.bind as jest.Mock).mockResolvedValue({ id: "new-binding" });
  (Activities.catalog as jest.Mock)
    .mockResolvedValueOnce(mixed)
    .mockResolvedValue([
      ...mixed,
      summary(
        providerId,
        "Atividade vinculada",
        "practice",
        "/modules/synthetic/start",
      ),
    ]);
  show(true);
  const provider = await screen.findByLabelText("Módulo");
  expect(
    await screen.findByRole("option", { name: "Módulo sintético" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("option", { name: "Módulo desativado" }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: "Adicionar à turma" }),
  ).toBeDisabled();
  fireEvent.change(provider, { target: { value: providerId } });
  expect(
    await screen.findByRole("option", { name: "Fonte sintética" }),
  ).toBeInTheDocument();
  expect(Activities.sourceCatalog).toHaveBeenCalledWith(providerId, classId);
  fireEvent.change(screen.getByLabelText("Atividade"), {
    target: { value: externalId },
  });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar à turma" }));
  await waitFor(() =>
    expect(Activities.bind).toHaveBeenCalledWith({
      providerId,
      externalId,
      classId,
      published: true,
    }),
  );
  expect(await screen.findByText("Atividade vinculada")).toBeVisible();
  expect(Activities.catalog).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Atividade")).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Adicionar à turma" }),
  ).toBeDisabled();
});

it("shows provider failure without offering an unapproved source or binding it", async () => {
  (Activities.providers as jest.Mock).mockResolvedValue([
    { id: "future-provider", label: "Futuro módulo", enabled: true },
  ]);
  (Activities.sourceCatalog as jest.Mock).mockRejectedValue(
    new Error("synthetic offline provider"),
  );
  show(true);
  await screen.findByRole("option", { name: "Futuro módulo" });
  fireEvent.change(await screen.findByLabelText("Módulo"), {
    target: { value: "future-provider" },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "O catálogo deste módulo está indisponível.",
  );
  expect(
    screen.getByRole("button", { name: "Adicionar à turma" }),
  ).toBeDisabled();
  expect(Activities.bind).not.toHaveBeenCalled();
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
