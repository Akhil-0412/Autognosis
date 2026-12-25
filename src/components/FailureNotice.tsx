import { Link } from "@tanstack/react-router";

import type { FailedQuestion } from "@/lib/sparky";
import { useNow } from "@/lib/store";
import { Icon } from "./Icon";

/**
 * Why a question failed. Rate limits count down to the retry, an exhausted
 * daily quota points at the plans, anything else is a plain error.
 */
export function FailureNotice({
  failure,
  onRetry,
  onDismiss,
}: {
  failure: FailedQuestion;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const now = useNow(1000);
  const limited = failure.code === "rate_limited";
  const quota = failure.code === "quota_exceeded";
  const waitSeconds =
    limited && failure.retryAt ? Math.max(0, Math.ceil((failure.retryAt - now) / 1000)) : 0;
  const friendly = limited || quota;

  return (
    <div
      role="alert"
      className={
        "ml-0 max-w-[90%] rounded-xl border p-4 md:ml-11 " +
        (friendly ? "border-hazard/40 bg-hazard/10" : "border-critical/40 bg-critical/10")
      }
    >
      <div
        className={"flex items-start gap-2 text-sm " + (friendly ? "text-hazard" : "text-critical")}
      >
        <Icon name={friendly ? "schedule" : "warning"} className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {limited
            ? `You're sending questions a little fast. ${waitSeconds > 0 ? `Try again in ${waitSeconds}s.` : "You can try again now."}`
            : quota
              ? "You've used today's Sparky questions on your plan. Upgrade for more, or come back after the daily reset."
              : failure.message}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        {quota ? (
          <Link to="/billing" className="btn btn-primary px-3 py-1.5 text-xs">
            Upgrade plan
          </Link>
        ) : failure.retryable ? (
          <button
            onClick={onRetry}
            disabled={waitSeconds > 0}
            className="btn btn-ghost px-3 py-1.5 text-xs"
          >
            <Icon name="retry" className="h-3.5 w-3.5" />{" "}
            {waitSeconds > 0 ? `Retry in ${waitSeconds}s` : "Try again"}
          </button>
        ) : (
          <Link to="/billing" className="btn btn-ghost px-3 py-1.5 text-xs">
            See plans
          </Link>
        )}
        <button
          onClick={onDismiss}
          className="px-2 font-terminal text-xs text-muted hover:text-text"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
