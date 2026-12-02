import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/use-auth";

/** Todo mundo entra pela tela de boas-vindas (Início), com as métricas do seu papel. */
function Landing() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" />;
  return <Navigate to="/inicio" />;
}

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({ meta: [
    { title: "Grou Compass | CRM da Grou" },
    { name: "description", content: "CRM da Grou com leads, negócios, Customer Success e planejamento de campanhas." },
    { property: "og:title", content: "Grou Compass | CRM da Grou" },
    { property: "og:description", content: "Leads, negócios, Customer Success e marketing reunidos no Compass." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
});
