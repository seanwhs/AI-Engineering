import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button, Card, CardContent } from "@/components/ui/core";
import { MarkdownView } from "@/components/MarkdownView";
import type { Route } from "@/App";
import { TUTORIAL_PARTS } from "@/lib/content";
import { fetchText } from "@/lib/content";
import { withBase } from "@/lib/utils";

interface Props {
  navigate: (r: Route) => void;
  file: string;
}

export default function TutorialPage({ navigate, file }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const index = useMemo(() => TUTORIAL_PARTS.findIndex((p) => p.file === file), [file]);
  const prev = index > 0 ? TUTORIAL_PARTS[index - 1] : undefined;
  const next = index >= 0 && index < TUTORIAL_PARTS.length - 1 ? TUTORIAL_PARTS[index + 1] : undefined;

  useEffect(() => {
    let alive = true;
    setText(null);
    setError(null);
    fetchText(withBase(`content/tutorials/${file}`))
      .then((t) => {
        if (alive) setText(t);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [file]);

  return (
    <div className="container-page py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate({ name: "tutorials" })}>
          <ArrowLeft className="h-4 w-4" /> All parts
        </Button>
        <div className="flex gap-2">
          {prev && (
            <Button variant="outline" size="sm" onClick={() => navigate({ name: "tutorial", file: prev.file })}>
              <ArrowLeft className="h-4 w-4" /> {prev.title.split("—")[0]}
            </Button>
          )}
          {next && (
            <Button variant="outline" size="sm" onClick={() => navigate({ name: "tutorial", file: next.file })}>
              {next.title.split("—")[0]} <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <Card className="mt-4">
        <CardContent className="max-w-3xl">
          {error ? (
            <p className="py-8 text-sm text-rose-300">
              Could not load <code>{file}</code>: {error}. Run{" "}
              <code>npm run sync-content</code> in <code>website/</code> to copy the tutorials into{" "}
              <code>public/content/tutorials/</code>.
            </p>
          ) : text === null ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading tutorial…</p>
          ) : (
            <MarkdownView>{text}</MarkdownView>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
