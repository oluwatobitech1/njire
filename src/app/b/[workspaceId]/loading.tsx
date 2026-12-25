export default function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-8 w-48 rounded bg-line" />
      <div className="mt-8 h-24 rounded-lg bg-line/70" />
      <div className="mt-6 h-72 rounded-lg bg-line/70" />
    </div>
  );
}
