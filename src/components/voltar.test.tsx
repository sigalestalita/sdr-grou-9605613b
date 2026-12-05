import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { Voltar } from "./voltar";

function montar(inicio: string) {
  const raiz = createRootRoute({ component: () => <Outlet /> });
  const pipeline = createRoute({
    getParentRoute: () => raiz,
    path: "/comercial-pipeline",
    component: () => <p>tela do pipeline</p>,
  });
  const propostas = createRoute({
    getParentRoute: () => raiz,
    path: "/propostas",
    component: () => <p>tela de propostas</p>,
  });
  const negocio = createRoute({
    getParentRoute: () => raiz,
    path: "/negocio",
    component: () => (
      <div>
        <p>tela do negócio</p>
        <Voltar to="/comercial-pipeline">Voltar</Voltar>
      </div>
    ),
  });
  const router = createRouter({
    routeTree: raiz.addChildren([pipeline, propostas, negocio]),
    history: createMemoryHistory({ initialEntries: [inicio] }),
  });
  return router;
}

describe("Voltar", () => {
  it("volta para a tela de onde a pessoa veio (Propostas), não para o pipeline", async () => {
    const router = montar("/propostas");
    render(<RouterProvider router={router as never} />);
    await screen.findByText("tela de propostas");
    await act(() => router.navigate({ to: "/negocio" as never }));
    await screen.findByText("tela do negócio");
    fireEvent.click(screen.getByText("Voltar"));
    expect(await screen.findByText("tela de propostas")).toBeTruthy();
  });

  it("sem tela anterior (link aberto direto), vai para o destino padrão", async () => {
    const router = montar("/negocio");
    render(<RouterProvider router={router as never} />);
    await screen.findByText("tela do negócio");
    fireEvent.click(screen.getByText("Voltar"));
    expect(await screen.findByText("tela do pipeline")).toBeTruthy();
  });
});
