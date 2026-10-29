import type { Metadata } from "next";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "העלאת מודעה" };

export default function NewSourcePage() {
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-h1 text-title">העלאת מודעה</h1>
        <p className="mt-1 text-body text-muted">
          המודעה נשמרת באחסון פרטי, לבדיקה פנימית בלבד. היא לא מוצגת באתר.
        </p>
      </div>
      <UploadForm />
    </div>
  );
}
