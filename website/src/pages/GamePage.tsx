import { Suspense, lazy } from "react";
import { Badge } from "@/components/ui/core";

const AegisOpsGame = lazy(() => import("@/game/AegisOpsGame"));

function GameFallback() {
  return (
    <div className="grid h-[420px] place-items-center rounded-2xl border border-aegis-800 bg-ink-900">
      <div className="text-sm text-slate-400">Loading the 3D pipeline…</div>
    </div>
  );
}

export default function GamePage() {
  return (
    <div className="container-page py-10">
      <Badge variant="accent">React Three Fiber · educational simulation</Badge>
      <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
        Aegis Ops: Production Runway
      </h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        You are the on-call engineer for the Aegis Assist pipeline. Prompt packages flow along the
        conveyor through the five stations from the books - <b className="text-slate-200">Guard
        Gate</b>, <b className="text-slate-200">Retrieval Rack</b>, <b className="text-slate-200">
        Answer Booth</b>, <b className="text-slate-200">Airlock Check</b>, and the{" "}
        <b className="text-slate-200">Eval Tower</b>. Toggle defences off to see the failure modes
        the books warn about happen in real time - then restore them and clear the challenges.
      </p>

      <div className="mt-6">
        <Suspense fallback={<GameFallback />}>
          <AegisOpsGame />
        </Suspense>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          {
            t: "What the Guard teaches",
            b: "With the Guard Gate off, red injection packages sail straight through - exactly the 'untrusted text as instructions' failure from Chapter 12.",
          },
          {
            t: "What the Airlock teaches",
            b: "Turn off the airlock and uncited drafts (grey) reach users as breaches. Chapter 9's rule: verify before the user sees a word.",
          },
          {
            t: "What the Eval Tower teaches",
            b: "Deliver too many breaches and quality drops below the gate - the alarm from Chapter 11 that turns silent drift into a visible incident.",
          },
        ].map((x) => (
          <div key={x.t} className="panel p-4">
            <h3 className="text-sm font-semibold text-aegis-300">{x.t}</h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">{x.b}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
