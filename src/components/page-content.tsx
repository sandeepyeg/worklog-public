export function PageContent({ children }: { children: React.ReactNode }) {
  return (
    <div
      id="content"
      tabIndex={-1}
      className="w-full min-w-0 flex-1 space-y-6 p-4 outline-none md:p-6"
    >
      {children}
    </div>
  );
}
