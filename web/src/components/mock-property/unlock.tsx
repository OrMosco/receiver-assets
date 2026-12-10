"use client";

import { useRef } from "react";
import { Button } from "@/components/button";
import { MOCK_PURCHASE_ACTIONS } from "@/lib/mock-property/locks";

export function PurchaseButtons() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {MOCK_PURCHASE_ACTIONS.map((action) => (
          <Button
            key={action.id}
            variant={action.id === "page" ? "primary" : "secondary"}
            onClick={() => {
              if (titleRef.current) titleRef.current.textContent = action.label;
              dialogRef.current?.showModal();
            }}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <dialog
        ref={dialogRef}
        className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-foreground shadow-lg backdrop:bg-title/40"
      >
        <h2 ref={titleRef} className="text-h2 text-title" />
        <p className="mt-3 text-body leading-6 text-foreground">במוק הזה הלחיצה לא פותחת את הנכס ולא מתחילה מנוי.</p>
        <form method="dialog" className="mt-5 flex flex-wrap gap-2">
          <Button type="submit" variant="secondary">
            ביטול
          </Button>
          <Button type="submit">הבנתי</Button>
        </form>
      </dialog>
    </div>
  );
}
