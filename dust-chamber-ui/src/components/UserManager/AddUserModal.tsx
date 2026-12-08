import React, { useState } from "react";
import { API_URL } from "../../config";
import RequestErrorPopup from "./RequestErrorPopup";

export interface AddUserFormData {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  role: string;
}

interface AddUserModalProps {
  onClose: () => void;
  onSuccess?: () => void;
}

const validators: Partial<
  Record<keyof AddUserFormData, (v: string) => string>
> = {
  fullName: (v) =>
    !v.trim()
      ? "Vui lòng nhập họ và tên"
      : v.trim().length < 2
        ? "Tối thiểu 2 ký tự"
        : "",
  email: (v) =>
    !v.trim()
      ? "Vui lòng nhập email"
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
        ? "Email không hợp lệ"
        : "",
  password: (v) =>
    !v ? "Vui lòng nhập mật khẩu" : v.length < 6 ? "Tối thiểu 6 ký tự" : "",
  phone: (v) =>
    !v.trim()
      ? "Vui lòng nhập số điện thoại"
      : !/^0\d{9}$/.test(v.trim())
        ? "SĐT phải gồm 10 số, bắt đầu bằng 0"
        : "",
};

const AddUserModal = ({ onClose, onSuccess }: AddUserModalProps) => {
  const [formData, setFormData] = useState<AddUserFormData>({
    fullName: "",
    phone: "",
    email: "",
    password: "",
    role: "user",
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof AddUserFormData, string>>
  >({});
  const [saving, setSaving] = useState(false);
  const [requestError, setRequestError] = useState("");

  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    const field = name as keyof AddUserFormData;
    setFormData((prev) => ({ ...prev, [field]: value }));
    setRequestError("");
    setErrors((prev) => ({
      ...prev,
      [field]: validators[field]?.(value) || "",
    }));
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const newErrors: Partial<Record<keyof AddUserFormData, string>> = {};
    (Object.keys(validators) as Array<keyof AddUserFormData>).forEach((k) => {
      const msg = validators[k]?.(formData[k]);
      if (msg) newErrors[k] = msg;
    });

    if (Object.keys(newErrors).length > 0) return setErrors(newErrors);

    setSaving(true);
    setRequestError("");
    try {
      const res = await fetch(`${API_URL}/api/users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionStorage.getItem("accessToken")}`,
        },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Lỗi thêm mới từ phía server");
      }

      onSuccess?.();
      onClose();
    } catch (error) {
      setRequestError((error as Error).message || "Vui lòng thử lại sau.");
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (field: keyof AddUserFormData) =>
    `w-full rounded-lg border bg-white px-3 py-2.5 text-slate-900 outline-none transition focus:ring-4 ${
      errors[field]
        ? "border-rose-600 focus:ring-rose-100"
        : "border-slate-500 focus:border-blue-700 focus:ring-blue-100"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 text-left backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-modal-title"
        className="relative my-auto w-full max-w-2xl rounded-2xl border-t-4 border-t-blue-700 bg-white p-5 shadow-2xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute right-4 top-4 rounded-lg border border-slate-500 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          ✕ Đóng
        </button>
        <h3 id="user-modal-title" className="mb-5 border-b border-slate-200 pb-3 pr-24 text-xl font-bold text-slate-900 sm:text-2xl">
          Thêm người dùng mới
        </h3>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Họ và tên <span className="text-rose-700">*</span>
                </label>
                <input
                  type="text"
                  name="fullName"
                  value={formData.fullName}
                  onChange={handleChange}
                  className={inputCls("fullName")}
                />
                {errors.fullName && (
                  <p role="alert" className="mt-1 text-sm text-rose-700">{errors.fullName}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Mật khẩu <span className="text-rose-700">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    className={`${inputCls("password")} pr-12`}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? "Ẩn" : "Hiện"}
                  </button>
                </div>
                {errors.password && (
                  <p role="alert" className="mt-1 text-sm text-rose-700">{errors.password}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Phân quyền
                </label>
                <select
                  name="role"
                  value={formData.role}
                  onChange={handleChange}
                  className="w-full rounded-lg border bg-white px-3 py-2.5 text-slate-900 outline-none transition focus:ring-4 border-slate-500 focus:border-blue-700 focus:ring-blue-100"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Email <span className="text-rose-700">*</span>
                </label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className={inputCls("email")}
                />
                {errors.email && (
                  <p role="alert" className="mt-1 text-sm text-rose-700">{errors.email}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Số điện thoại <span className="text-rose-700">*</span>
                </label>
                <input
                  type="text"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  className={inputCls("phone")}
                />
                {errors.phone && (
                  <p role="alert" className="mt-1 text-sm text-rose-700">{errors.phone}</p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-500 px-4 py-2 font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {saving ? "Đang tạo..." : "Tạo người dùng"}
            </button>
          </div>
        </form>
      </div>
      {requestError && (
        <RequestErrorPopup
          title="Không thể tạo tài khoản"
          message={requestError}
          onClose={() => setRequestError("")}
        />
      )}
    </div>
  );
};

export default AddUserModal;
