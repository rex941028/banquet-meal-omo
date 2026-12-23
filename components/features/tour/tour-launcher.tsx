'use client';
import { useEffect, useRef, useState } from 'react';
import { flowById, resumable, startTour, TOUR_FLOWS, type TourState } from '@/lib/tour/flows';
import { onTourChange, readTour, writeTour } from './tour-store';

/** 補充 US-14.2 (#136): the 「導覽」 button beside 通知; offers to continue where the last tour stopped (AC-3). */
export function TourLauncher() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<TourState | null>(null);

  useEffect(() => {
    const sync = () => setSaved(resumable(readTour()));
    sync();
    return onTourChange(sync);
  }, []);

  const begin = (s: TourState | null) => {
    dialog.current?.close();
    writeTour(s);
  };
  const resume = saved && !saved.active ? saved : null;
  const resumeFlow = flowById(resume?.flowId);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-[15px] hover:bg-subtle"
      >
        導覽
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="tour-pick-title"
        className="m-auto w-[min(26rem,calc(100vw-24px))] rounded-3xl bg-card p-5 text-foreground backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-3">
          <h2 id="tour-pick-title" className="text-[17px] font-bold">
            選一條流程
          </h2>
          {resume && resumeFlow ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-subtle p-3">
              <p className="text-sm">
                上次看到「{resumeFlow.label}」第 {resume.step + 1} 步。
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => begin({ ...resume, active: true })} className="min-h-11 rounded-full bg-primary px-4 font-bold text-white">
                  從第 {resume.step + 1} 步繼續
                </button>
                <button type="button" onClick={() => begin(startTour(resume.flowId))} className="min-h-11 rounded-full border border-input px-4 font-bold">
                  重新開始
                </button>
              </div>
            </div>
          ) : null}
          <ul className="flex flex-col gap-1">
            {TOUR_FLOWS.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => begin(startTour(f.id))} className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left hover:bg-subtle">
                  <span>{f.label}</span>
                  <span className="text-sm text-muted">{f.steps.length} 步</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 self-end rounded-full px-4 font-bold hover:bg-subtle">
            關閉
          </button>
        </div>
      </dialog>
    </>
  );
}
