// Instant placeholder shown inside the task drawer while TaskDetail's data
// loads, so the drawer appears immediately on click instead of waiting for
// every query to resolve.
export default function TaskDetailSkeleton() {
  return (
    <>
      <div className="animate-pulse" aria-hidden="true">
        <div className="card max-w-lg p-4">
          <div className="h-6 w-32 rounded bg-stone-200 dark:bg-stone-700" />
          <div className="mt-4 space-y-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i}>
                <div className="h-3 w-24 rounded bg-stone-200 dark:bg-stone-700" />
                <div className="mt-2 h-9 w-full rounded bg-stone-200 dark:bg-stone-700" />
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <div className="h-9 w-20 rounded bg-stone-200 dark:bg-stone-700" />
              <div className="h-9 w-24 rounded bg-stone-200 dark:bg-stone-700" />
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        Loading task details
      </span>
    </>
  );
}
