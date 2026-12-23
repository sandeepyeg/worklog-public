/**
 * Worklog brand mark: a two-tone W monogram on a soft cream tile, matching the
 * restrained neutral palette used across the app.
 */
export function WorklogMark({
  className,
  decorative = true,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <svg
      className={className ? `worklog-mark ${className}` : "worklog-mark"}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Worklog"}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <rect width="64" height="64" rx="16" fill="var(--wm-tile)" />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="15.25"
        fill="none"
        stroke="var(--wm-rim)"
        strokeWidth="1.5"
      />
      <path
        d="M11.5 13.5L20.5 50.5L32 20.5"
        stroke="var(--wm-ink)"
        strokeWidth="8.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 20.5L43.5 50.5L52.5 13.5"
        stroke="var(--wm-accent)"
        strokeWidth="8.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
