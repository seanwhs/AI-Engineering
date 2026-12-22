# Forty Questions That Never Change

*(A teaching story. Merlion Pay and its people are sample data; the engineering is real.)*

When Merlion Pay's AI platform team stood up Aegis Assist, everyone argued about the model.
Ravi argued about the exam.

"Fine-tune or prompt? Hybrid or vector-only? Big model or router?" - those arguments never
ended, because every side was right about some Friday and wrong about some Wednesday. Ravi, who
had read Chapter 11 twice and annotated it, proposed something boring instead: forty questions.

Thirty-six real ones, pulled from six months of ops tickets, with reference answers written by
the two people whose judgement nobody disputed - and citations pinned to exact chunk IDs. Plus
three expected-*"I do not know"* cases, and one hostile prompt that had no business being
answered at all.

"The set never changes," Ravi said. "That is the point. It is the exam written before we
study. Every week we take it. If the score moves, we moved something."

The first week, the room reacted the way rooms do: the set felt small, the categories felt
arbitrary, someone's favourite edge case was missing. Then the provider quietly shipped a model
update in week three.

Nothing in the repo had changed. No deploy, no prompt edit, no corpus sync. But grounding on
fee-dispute questions fell from 0.91 to 0.74, and the nightly run flagged it the next morning -
five worst cases, classified, in the channel before the second coffee. The cause was in the
provider's release notes. The fix was a pinned model version, a regression case, and a meeting
that lasted eleven minutes, because the evidence left nothing to argue about.

That is when the arguing stopped. Not because everyone agreed - because **measurement settled
what opinions could not**. The hybrid-vs-pure-vector debate ended in a forty-question run
(hybrid won, 0.87 to 0.61 on grounding). The "just send more context" proposal ended in a
run (it lost, and cost 41% more). The router decision - small model for classification, big
for reasoning - was three runs, not three meetings.

The golden set grew, slowly and carefully: every incident became a case, new candidates served
a probation week in a staging file before they could vote. Nobody touched the forty original
questions; they are still there, versioned like code, immortal like good contracts.

Forty questions that never change. It turns out they were the cheapest senior engineer the
team ever hired.
