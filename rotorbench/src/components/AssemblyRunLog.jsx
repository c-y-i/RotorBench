import { useEffect, useMemo, useState } from "react";

/*
 * The build's placement checks, written out as a run: each line resolves in
 * order once the assembly is on screen, so the viewer above and the log
 * below read as one process. The lines are the real audit results; only
 * their reveal is staged, and reduced motion shows them all at once.
 */
const STATUS_WORD = {
  verified: "verified",
  measured: "measured",
  conflict: "conflict",
  estimated: "estimated",
  fallback: "fallback",
  awaiting: "awaiting data",
};

const STEP_MS = 110;

function prefersReducedMotion() {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function AssemblyRunLog({ checks = [], ready, loading, partCount }) {
  const lines = useMemo(() => [
    {
      id: "resolve",
      label: `Resolve ${partCount} part${partCount === 1 ? "" : "s"} from the catalog`,
      detail: "Dimensions, mounts and model files",
      status: partCount ? "done" : "awaiting",
    },
    {
      id: "assemble",
      label: "Anchor geometry to the frame deck",
      detail: loading
        ? "Loading component models"
        : ready ? "Motors on arm pads, props on bells, stack on grommets" : "Waiting for the viewer",
      status: ready ? "done" : "running",
    },
    ...checks.map((check) => ({
      id: check.id,
      label: check.label,
      detail: check.detail,
      status: check.status in STATUS_WORD ? check.status : "awaiting",
    })),
  ], [checks, loading, partCount, ready]);

  const signature = lines.map((line) => `${line.id}:${line.status}`).join("|");
  const [revealed, setRevealed] = useState(() => (prefersReducedMotion() ? lines.length : 0));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setRevealed(lines.length);
      return undefined;
    }
    if (!ready) {
      setRevealed(Math.min(2, lines.length));
      return undefined;
    }
    setRevealed(2);
    const timer = window.setInterval(() => {
      setRevealed((current) => {
        if (current >= lines.length) {
          window.clearInterval(timer);
          return current;
        }
        return current + 1;
      });
    }, STEP_MS);
    return () => window.clearInterval(timer);
    // The signature captures every change that should replay the run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ready]);

  const resolved = lines.filter((line, index) => (
    index < revealed && line.status !== "running"
  )).length;
  const conflicts = lines.filter((line) => line.status === "conflict").length;
  const runState = !ready ? "running" : conflicts ? "conflict" : resolved >= lines.length ? "done" : "running";

  return (
    <section className={`run-log is-${runState}`} aria-label="Assembly run log">
      <header className="run-log-head">
        <span className="run-log-light" aria-hidden="true" />
        <strong>Assembly run</strong>
        <small aria-live="polite">
          {runState === "running"
            ? `${resolved} of ${lines.length} resolved`
            : conflicts
              ? `${conflicts} conflict${conflicts === 1 ? "" : "s"} to resolve`
              : `${lines.length} of ${lines.length} resolved`}
        </small>
      </header>
      <ol className="run-log-lines">
        {lines.map((line, index) => {
          const shown = index < revealed;
          const status = shown ? line.status : "queued";
          return (
            <li key={line.id} className={`is-${status}`}>
              <span className="run-log-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="run-log-text">
                <strong>{line.label}</strong>
                {shown && line.detail && <small>{line.detail}</small>}
              </span>
              <em>
                {status === "queued"
                  ? "queued"
                  : status === "running"
                    ? "running"
                    : status === "done"
                      ? "done"
                      : STATUS_WORD[status]}
              </em>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
