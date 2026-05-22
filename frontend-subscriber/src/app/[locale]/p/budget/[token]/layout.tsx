// Public, unauthenticated layout for shared budgets — deliberately no
// AuthGuard / AppShell. The page is reachable by anyone with the link.
export default function PublicBudgetLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-screen bg-background">{children}</div>;
}
