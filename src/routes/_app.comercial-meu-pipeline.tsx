import { createFileRoute } from "@tanstack/react-router";
import { PipelinePage } from "./_app.comercial-pipeline";

/** Pipeline do executivo: os negócios dele em todos os funis, no kanban. */
export const Route = createFileRoute("/_app/comercial-meu-pipeline")({
  component: () => <PipelinePage meuPipeline />,
  head: () => ({ meta: [{ title: "Meu pipeline | Grou Compass" }] }),
});
