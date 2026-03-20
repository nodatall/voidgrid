import { useEffect, type ReactNode } from "react";

export function ModalShell({
  children,
  onClose,
  panelClassName
}: {
  children: ReactNode;
  onClose: () => void;
  panelClassName?: string;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-8 backdrop-blur-sm sm:px-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
    >
      <div
        className={`relative w-full rounded-2xl border border-white/8 bg-surface/95 p-6 shadow-[0_40px_120px_rgba(0,0,0,0.5)] sm:p-8 ${panelClassName ?? ""}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
