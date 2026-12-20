import { Link } from "react-router-dom";
import { Empty, PageHeader } from "../components/ui.tsx";
import { useDocumentTitle } from "../lib/hooks.ts";

export default function NotFound() {
  useDocumentTitle("Not found");
  return (
    <>
      <PageHeader kicker="404" title="No such page" />
      <Empty title="This address does not match any page." action={<Link className="btn btn-primary" to="/request">Report a line down</Link>}>
        Use the menu or press Ctrl K to jump to a page, part or holder.
      </Empty>
    </>
  );
}
