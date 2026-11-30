import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Page from "./page";
import { ClassesService } from "@/app/integration/platform-api/classes";

const mockPush = jest.fn();
let mockId = "7";
jest.mock("next/navigation", () => ({
  useParams: () => ({ id: mockId }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/hooks/use-auth-context", () => ({
  useAuthContext: () => ({ user: { role: "admin" } }),
}));
jest.mock("@/hooks/use-users", () => ({
  useUsers: () => ({ data: [], isFetching: false, isError: false }),
}));
jest.mock("@/app/integration/platform-api/user", () => ({
  UsersService: { getTeachers: jest.fn().mockResolvedValue([]) },
}));
jest.mock("@/app/integration/platform-api/classes", () => ({
  ClassesService: { getOne: jest.fn(), create: jest.fn(), update: jest.fn() },
}));
jest.mock("@/components/learning/activity-list", () => ({
  LearningActivityList: () => null,
}));
jest.mock("@/hooks/use-toast", () => ({ toast: jest.fn() }));

const student = { id: 3, name: "Ana", email: "ana@example.test" };
const loadedClass = {
  id: 7,
  name: "Turma de teste",
  description: "Descrição",
  userClasses: [{ userId: student.id, user: student }],
  teacherId: null,
};

function mountPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  jest.clearAllMocks();
  mockId = "7";
  jest.mocked(ClassesService.getOne).mockResolvedValue(loadedClass as never);
  jest.mocked(ClassesService.create).mockResolvedValue({ id: 8 } as never);
  jest.mocked(ClassesService.update).mockResolvedValue({ id: 7 } as never);
});

it("clears the submitted enrollments only when Save is clicked, then displays the empty state on reload", async () => {
  const page = mountPage();
  fireEvent.click(await screen.findByRole("button", { name: "Limpar Tudo" }));
  expect(screen.getByText("Usuários Selecionados (0)")).toBeInTheDocument();
  expect(ClassesService.update).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Salvar Alterações" }));
  await waitFor(() =>
    expect(ClassesService.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7, students: [] }),
    ),
  );
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/admin/classes"));
  page.unmount();
  jest
    .mocked(ClassesService.getOne)
    .mockResolvedValue({ ...loadedClass, userClasses: [] } as never);
  mountPage();
  expect(
    await screen.findByText("Nenhum usuário selecionado"),
  ).toBeInTheDocument();
  expect(screen.queryByText(student.email)).not.toBeInTheDocument();
  expect(
    screen.queryByText("Nenhum aluno selecionado."),
  ).not.toBeInTheDocument();
});

it("removes the last student without implicitly submitting the form", async () => {
  mountPage();
  fireEvent.click(
    await screen.findByRole("button", { name: `Remover ${student.name}` }),
  );
  expect(screen.getByText("Usuários Selecionados (0)")).toBeInTheDocument();
  expect(ClassesService.update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Salvar Alterações" }));
  await waitFor(() =>
    expect(ClassesService.update).toHaveBeenCalledWith(
      expect.objectContaining({ students: [] }),
    ),
  );
});

it("creates a class without any students", async () => {
  mockId = "new";
  mountPage();
  fireEvent.change(screen.getByLabelText("Nome da Turma"), {
    target: { value: "Turma vazia" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Criar Turma" }));
  await waitFor(() =>
    expect(ClassesService.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Turma vazia", students: [] }),
    ),
  );
});

it("still requires a class name when there are no students", async () => {
  mockId = "new";
  mountPage();
  fireEvent.click(screen.getByRole("button", { name: "Criar Turma" }));
  expect(
    await screen.findByText("Nome da turma é obrigatório"),
  ).toBeInTheDocument();
  expect(ClassesService.create).not.toHaveBeenCalled();
});
