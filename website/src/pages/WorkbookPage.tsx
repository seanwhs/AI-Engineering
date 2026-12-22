import { useMemo, useState } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Progress } from "@/components/ui/core";
import { Checkbox, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlays";
import {
  WORKBOOK_CHECKLISTS,
  checklistScore,
  loadProgress,
  saveProgress,
  type ProgressMap,
} from "@/lib/content";

export default function WorkbookPage() {
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());

  const totals = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const def of WORKBOOK_CHECKLISTS) {
      const s = checklistScore(def.id, progress);
      done += s.done;
      total += s.total;
    }
    return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
  }, [progress]);

  const toggle = (key: string, checked: boolean) => {
    const next = { ...progress, [key]: checked };
    setProgress(next);
    saveProgress(next);
  };

  const resetAll = () => {
    const empty: ProgressMap = {};
    setProgress(empty);
    saveProgress(empty);
  };

  return (
    <div className="container-page py-10">
      <Badge variant="accent">Companion Workbook · interactive</Badge>
      <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
        Lab progress tracker
      </h1>
      <p className="mt-2 max-w-3xl text-sm text-slate-400">
        Tick items as you complete each guided lab in the workbook. Progress is stored in your
        browser (localStorage) - private, portable, and instantly reflected in the bars below.
      </p>

      <Card className="mt-6">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-white">
                Overall: {totals.done}/{totals.total} items
              </span>
              <span className="text-aegis-glow">{totals.pct}%</span>
            </div>
            <Progress value={totals.pct} className="mt-2" />
          </div>
          <Button variant="outline" size="sm" onClick={resetAll}>
            Reset progress
          </Button>
        </CardContent>
      </Card>

      <Tabs defaultValue={WORKBOOK_CHECKLISTS[0]?.id} className="mt-6">
        <TabsList aria-label="Labs">
          {WORKBOOK_CHECKLISTS.map((def) => {
            const s = checklistScore(def.id, progress);
            const complete = s.done === s.total;
            return (
              <TabsTrigger key={def.id} value={def.id} className="gap-1.5">
                {complete && <span className="text-emerald-300">✓</span>}
                {def.lab}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {WORKBOOK_CHECKLISTS.map((def) => {
          const s = checklistScore(def.id, progress);
          const pct = s.total === 0 ? 0 : Math.round((s.done / s.total) * 100);
          return (
            <TabsContent key={def.id} value={def.id}>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>
                      {def.lab} — {def.title}
                    </CardTitle>
                    <Badge variant={pct === 100 ? "success" : "default"}>
                      {s.done}/{s.total} · {pct}%
                    </Badge>
                  </div>
                  <Progress value={pct} className="mt-2" />
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3">
                    {def.items.map((item, i) => {
                      const key = `${def.id}:${i}`;
                      const checked = Boolean(progress[key]);
                      return (
                        <li key={key} className="flex items-start gap-3">
                          <Checkbox
                            id={key}
                            checked={checked}
                            onCheckedChange={(v) => toggle(key, v === true)}
                            className="mt-0.5"
                          />
                          <label
                            htmlFor={key}
                            className={
                              "text-sm leading-6 cursor-pointer " +
                              (checked ? "text-slate-500 line-through" : "text-slate-200")
                            }
                          >
                            {item}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-4 text-xs text-slate-500">
                    Open the corresponding lab in{" "}
                    <span className="text-slate-300">companion-workbook.docx</span> for the guided
                    steps, debugging challenge, rubric - and the worked answer key at the back.
                  </p>
                </CardContent>
              </Card>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}
