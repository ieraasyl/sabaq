import { createFileRoute } from "@tanstack/react-router";
import App from "../App";
export const Route = createFileRoute("/s/$id")({ component: Shared });
function Shared() {
  return <App shared={Route.useParams().id} />;
}
