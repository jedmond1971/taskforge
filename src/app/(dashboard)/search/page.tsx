import { requireUser } from "@/lib/auth";
import { SearchPageClient } from "./SearchPageClient";
import { runQuery } from "./actions";

const MAX_URL_QUERY = 2000;

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const session = await requireUser();

  // ?q= opens Search with a query already run, so other pages (the home stat
  // cards) can link straight to a filtered list. runQuery applies the same
  // membership scoping as a query typed into the box.
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, MAX_URL_QUERY).trim() ?? "";
  const initial = q ? await runQuery(q) : null;

  // Saved filters are now project-scoped. The global search page has no project
  // context, so filters are unavailable here. Filter save/load is accessible
  // from within individual project views.
  return (
    <SearchPageClient
      key={q}
      filters={[]}
      currentUserId={session.user.id}
      initialQuery={q}
      initialResults={initial?.success ? initial.data : null}
      initialError={initial && !initial.success ? initial.errors[0]?.message ?? "Query failed" : undefined}
    />
  );
}
