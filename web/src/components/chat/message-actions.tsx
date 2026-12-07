import { CheckIcon, CopyIcon, RefreshIcon } from "@/components/icons";
import { IconButton } from "./icon-button";

export function MessageActions({ copied, copy, retry }: { copied: boolean; copy: () => void; retry?: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <IconButton label={copied ? "הועתק" : "העתקה"} onClick={copy}>
        {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
      </IconButton>
      {retry && (
        <IconButton label="תשובה חדשה" onClick={retry}>
          <RefreshIcon className="size-4" />
        </IconButton>
      )}
    </div>
  );
}
