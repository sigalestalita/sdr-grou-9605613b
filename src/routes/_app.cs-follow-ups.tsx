import { createFileRoute, redirect } from "@tanstack/react-router";

// A antiga "Tarefas de CS" virou "Minhas tarefas" (/tarefas), de todos os times.
export const Route = createFileRoute("/_app/cs-follow-ups")({
  beforeLoad: () => {
    throw redirect({ to: "/tarefas" });
  },
});
