import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { API_URL } from "../../config";
import {
  MAX_IMPORT_ROWS,
  downloadTemplate,
  normalizeRole,
  parseUsersFile,
} from "./ImportUsers";
import type { ImportRow } from "./ImportUsers";

interface ImportUsersModalProps {
  onClose: () => void;
  /** Gọi khi có ít nhất 1 người dùng được tạo để trang cha tải lại danh sách */
  onImported: (successCount: number) => void;
}

type Stage = "select" | "preview" | "importing" | "done";
type Outcome = { ok: boolean; message?: string };

const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const btnSecondary =
  "inline-flex items-center justify-center rounded-lg border border-slate-500 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

const ImportUsersModal = ({ onClose, onImported }: ImportUsersModalProps) => {
  const [stage, setStage] = useState<Stage>("select");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileError, setFileError] = useState("");
  const [parsing, setParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [progress, setProgress] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);

  const validRows = rows.filter((r) => r.errors.length === 0);
  const invalidCount = rows.length - validRows.length;
  const okCount = Object.values(outcomes).filter((o) => o.ok).length;
  const failCount = Object.values(outcomes).filter((o) => !o.ok).length;

  // Đang nhập thì không đóng bằng Esc/nền để tránh bỏ dở giữa chừng
  const canClose = stage !== "importing";
  const close = () => {
    if (!canClose) return;
    if (okCount > 0) onImported(okCount);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setParsing(true);
    setFileError("");
    setFileName(file.name);
    try {
      const result = await parseUsersFile(file);
      if (result.fileError) {
        setFileError(result.fileError);
        setRows([]);
        return;
      }
      setRows(result.rows);
      setStage("preview");
    } catch {
      setFileError("Có lỗi khi đọc file. Vui lòng thử lại.");
    } finally {
      setParsing(false);
    }
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFile(e.target.files?.[0]);
    e.target.value = ""; // cho phép chọn lại cùng một file
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files?.[0]);
  };

  const startImport = async () => {
    cancelRef.current = false;
    setStage("importing");
    setOutcomes({});
    setProgress(0);
    const token = sessionStorage.getItem("accessToken");
    const result: Record<number, Outcome> = {};

    for (let i = 0; i < validRows.length; i++) {
      if (cancelRef.current) break;
      const row = validRows[i];
      try {
        const res = await fetch(`${API_URL}/api/users`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fullName: row.fullName,
            email: row.email,
            password: row.password,
            role: normalizeRole(row.role) ?? "user",
            ...(row.phone ? { phone: row.phone } : {}),
          }),
        });
        if (res.ok) {
          result[row.line] = { ok: true };
        } else {
          const err = await res.json().catch(() => ({}));
          const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
          result[row.line] = { ok: false, message: msg || `Lỗi máy chủ (${res.status})` };
        }
      } catch {
        result[row.line] = { ok: false, message: "Không kết nối được máy chủ" };
      }
      setOutcomes({ ...result });
      setProgress(i + 1);
    }
    setStage("done");
  };

  const reset = () => {
    setStage("select");
    setRows([]);
    setOutcomes({});
    setFileName("");
    setFileError("");
    setProgress(0);
  };

  const roleLabel = (r: ImportRow) =>
    normalizeRole(r.role) === "admin" ? "Admin" : normalizeRole(r.role) === "user" ? "User" : r.role;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 text-left backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        className="relative my-auto w-full max-w-4xl rounded-2xl border-t-4 border-t-blue-700 bg-white p-5 shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={close}
          disabled={!canClose}
          aria-label="Đóng"
          className="absolute right-4 top-4 rounded-lg border border-slate-500 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          ✕ Đóng
        </button>
        <h3
          id="import-modal-title"
          className="mb-1 pr-24 text-xl font-bold text-slate-900 sm:text-2xl"
        >
          Nhập người dùng từ Excel
        </h3>
        <ol className="mb-5 mt-3 flex flex-wrap gap-2 border-b border-slate-200 pb-4 text-xs font-semibold">
          {[
            ["select", "1. Chọn file"],
            ["preview", "2. Kiểm tra dữ liệu"],
            ["done", "3. Kết quả"],
          ].map(([key, label]) => {
            const order = ["select", "preview", "importing", "done"];
            const cur = order.indexOf(stage);
            const idx = order.indexOf(key);
            const active = key === "preview" ? stage === "preview" || stage === "importing" : stage === key;
            return (
              <li
                key={key}
                aria-current={active ? "step" : undefined}
                className={`rounded-full border px-3 py-1 ${
                  active
                    ? "border-blue-700 bg-blue-700 text-white"
                    : idx < cur
                      ? "border-slate-300 bg-slate-100 text-slate-800"
                      : "border-slate-300 bg-white text-slate-600"
                }`}
              >
                {label}
              </li>
            );
          })}
        </ol>

        {stage === "select" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">File Excel (.xlsx) gồm các cột:</p>
              <p className="mt-1">
                <b>Tên</b>, <b>Quyền</b> (user/admin), <b>Số điện thoại</b>, <b>Mật khẩu</b> (≥ 8 ký tự, có chữ và số), <b>Email</b>.
                Dữ liệu bắt đầu từ dòng 2, tối đa {MAX_IMPORT_ROWS} dòng.
              </p>
              <button
                type="button"
                onClick={() => void downloadTemplate()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 py-1.5 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                ⬇ Tải file mẫu
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-10 text-center transition ${
                dragging ? "border-blue-700 bg-blue-50" : "border-slate-400 bg-white"
              }`}
            >
              <p className="text-sm text-slate-700">
                {parsing ? `Đang đọc ${fileName}…` : "Kéo thả file .xlsx vào đây hoặc"}
              </p>
              <input
                ref={inputRef}
                id="import-file"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={onPick}
                className="sr-only"
              />
              <button
                type="button"
                disabled={parsing}
                onClick={() => inputRef.current?.click()}
                className={btnPrimary}
              >
                Chọn file Excel
              </button>
            </div>

            {fileError && (
              <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
                ✕ {fileError}
              </p>
            )}
          </div>
        )}

        {(stage === "preview" || stage === "importing" || stage === "done") && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
              <span className="rounded-full border border-slate-300 bg-slate-100 px-3 py-1 font-semibold text-slate-800">
                📄 {fileName} · {rows.length} dòng
              </span>
              {stage === "preview" && (
                <>
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                    ✓ {validRows.length} hợp lệ
                  </span>
                  {invalidCount > 0 && (
                    <span className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-800">
                      ✕ {invalidCount} có lỗi (sẽ bỏ qua)
                    </span>
                  )}
                </>
              )}
              {stage === "importing" && (
                <span className="rounded-full border border-blue-300 bg-blue-50 px-3 py-1 font-semibold text-blue-800">
                  Đang nhập {progress}/{validRows.length}…
                </span>
              )}
              {stage === "done" && (
                <>
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                    ✓ Thành công {okCount}
                  </span>
                  <span
                    className={`rounded-full border px-3 py-1 font-semibold ${
                      failCount + invalidCount > 0
                        ? "border-rose-300 bg-rose-50 text-rose-800"
                        : "border-slate-300 bg-slate-100 text-slate-700"
                    }`}
                  >
                    ✕ Thất bại/bỏ qua {failCount + invalidCount}
                  </span>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="ml-auto rounded px-2 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              </button>
            </div>

            {stage === "importing" && (
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={validRows.length}
                aria-valuenow={progress}
                className="h-2 overflow-hidden rounded-full bg-slate-200"
              >
                <div
                  className="h-full bg-blue-700 transition-all"
                  style={{ width: `${(progress / Math.max(validRows.length, 1)) * 100}%` }}
                />
              </div>
            )}

            <div className="max-h-[50vh] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-700">
                  <tr>
                    <th className="px-3 py-2">Dòng</th>
                    <th className="px-3 py-2">Tên</th>
                    <th className="px-3 py-2">Quyền</th>
                    <th className="px-3 py-2">SĐT</th>
                    <th className="px-3 py-2">Mật khẩu</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.map((r) => {
                    const o = outcomes[r.line];
                    const invalid = r.errors.length > 0;
                    return (
                      <tr key={r.line} className={invalid || (o && !o.ok) ? "bg-rose-50/60" : ""}>
                        <td className="px-3 py-2 text-slate-600">{r.line}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{r.fullName || "—"}</td>
                        <td className="px-3 py-2">{roleLabel(r)}</td>
                        <td className="px-3 py-2">{r.phone || "—"}</td>
                        <td className="px-3 py-2 font-mono text-xs">
                          {r.password ? (showPassword ? r.password : "••••••••") : "—"}
                        </td>
                        <td className="px-3 py-2">{r.email || "—"}</td>
                        <td className="px-3 py-2">
                          {o ? (
                            o.ok ? (
                              <span className="font-semibold text-emerald-800">✓ Đã tạo</span>
                            ) : (
                              <span className="font-semibold text-rose-800">✕ {o.message}</span>
                            )
                          ) : invalid ? (
                            <span className="font-semibold text-rose-800">✕ {r.errors.join("; ")}</span>
                          ) : stage === "importing" ? (
                            <span className="text-slate-600">Chờ…</span>
                          ) : (
                            <span className="font-semibold text-emerald-800">✓ Hợp lệ</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
              {stage === "preview" && (
                <>
                  <button type="button" onClick={reset} className={btnSecondary}>
                    Chọn file khác
                  </button>
                  <button
                    type="button"
                    disabled={validRows.length === 0}
                    onClick={() => void startImport()}
                    className={btnPrimary}
                  >
                    Nhập {validRows.length} người dùng
                  </button>
                </>
              )}
              {stage === "importing" && (
                <button type="button" onClick={() => (cancelRef.current = true)} className={btnSecondary}>
                  Dừng sau dòng hiện tại
                </button>
              )}
              {stage === "done" && (
                <>
                  <button type="button" onClick={reset} className={btnSecondary}>
                    Nhập file khác
                  </button>
                  <button type="button" onClick={close} className={btnPrimary}>
                    Hoàn tất
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ImportUsersModal;