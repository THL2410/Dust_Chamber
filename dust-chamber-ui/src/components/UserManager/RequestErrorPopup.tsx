interface RequestErrorPopupProps {
  title: string;
  message: string;
  onClose: () => void;
}

export default function RequestErrorPopup({ title, message, onClose }: RequestErrorPopupProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4 sm:inset-x-auto sm:right-6 sm:top-6 sm:w-full sm:max-w-md sm:justify-end sm:px-0">
      <section
        role="alert"
        aria-live="assertive"
        className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-left text-sm text-rose-900 shadow-xl shadow-slate-900/15"
      >
        <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-800">
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M10.3 3.9 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3l-7.5-13.1a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{title}</p>
          <p className="mt-1 break-words leading-5">{message}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thông báo lỗi"
          className="rounded-md p-1 text-rose-800 transition hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
        >
          <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path strokeLinecap="round" d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </section>
    </div>
  );
}
