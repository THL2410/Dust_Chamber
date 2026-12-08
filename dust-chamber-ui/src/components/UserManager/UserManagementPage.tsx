import { useState, useEffect, useRef } from "react";
import EditUserModal from "./EditUserModal";
import AddUserModal from "./AddUserModal";
import ImportUsersModal from "./ImportUsersModal";
import UserHistoryListModal from "./UserHistoryListModal";
import { API_URL } from "../../config";

export interface UserItem {
  id: number | string;
  fullName: string;
  phone: string;
  email: string;
  role: string;
  isActive: boolean;
}

const getCurrentUserId = (): number | string | undefined => {
  const token =
    sessionStorage.getItem("accessToken") ||
    localStorage.getItem("accessToken");
  if (!token) return undefined;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.id ?? payload.sub;
  } catch {
    return undefined;
  }
};

const UserManagementPage = () => {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const [roleFilter, setRoleFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [showFilters, setShowFilters] = useState(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedEditUser, setSelectedEditUser] = useState<UserItem | null>(
    null,
  );

  const [isUserHistoryListModalOpen, setIsUserHistoryListModalOpen] =
    useState(false);
  const [selectedUserIdForHistory, setSelectedUserIdForHistory] = useState<
    number | string | null
  >(null);

  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmText: string;
    isDanger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const currentUserId = getCurrentUserId();
  const hasActiveFilters = Boolean(roleFilter || statusFilter);

  const showToast = (type: "success" | "error", message: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ type, message });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  };

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem("accessToken");
      const response = await fetch(`${API_URL}/api/users`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        console.error("Lỗi khi lấy dữ liệu từ server");
        setUsers([]);
        return;
      }

      const result = await response.json();
      setUsers(result.data || result);
    } catch (error) {
      console.error("Lỗi fetch users:", error);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
        setTimeout(() => {
            fetchUsers();
        }, 0);
    }, []);


  const handleResetFilters = () => {
    setSearchTerm("");
    setRoleFilter("");
    setStatusFilter("");
  };

  const handleViewHistory = (userId: string | number) => {
    setSelectedUserIdForHistory(userId);
    setIsUserHistoryListModalOpen(true);
  };

  const handleEditInfo = (user: UserItem) => {
    setSelectedEditUser(user);
    setIsEditModalOpen(true);
  };

  const handleToggleStatus = (id: string | number, currentStatus: boolean) => {
    const actionText = currentStatus ? "khóa" : "mở khóa";
    setConfirmModal({
      title: `Xác nhận ${actionText}`,
      message: `Bạn có chắc chắn muốn ${actionText} người dùng này?`,
      confirmText: currentStatus ? "Khóa" : "Mở khóa",
      isDanger: currentStatus,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const token = sessionStorage.getItem("accessToken");
          const response = await fetch(`${API_URL}/api/users/lock/${id}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            showToast("success", `Đã ${actionText} người dùng thành công!`);
            fetchUsers();
          } else {
            const errorData = await response.json().catch(() => ({}));
            showToast(
              "error",
              errorData.message || "Không thể cập nhật trạng thái",
            );
          }
        } catch (error) {
          console.error("Lỗi đổi trạng thái:", error);
          showToast("error", "Lỗi kết nối đến server!");
        }
      },
    });
  };

  const handleDelete = (id: string | number) => {
    setConfirmModal({
      title: "Xác nhận xóa",
      message: "Bạn có chắc chắn muốn xóa người dùng này?",
      confirmText: "Xóa",
      isDanger: true,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          const token = sessionStorage.getItem("accessToken");
          const response = await fetch(`${API_URL}/api/users/${id}`, {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            showToast("success", "Đã xóa người dùng thành công!");
            fetchUsers();
          } else {
            const errorData = await response.json().catch(() => ({}));
            showToast("error", errorData.message || "Lỗi từ phía server");
          }
        } catch (error) {
          console.error("Lỗi xóa người dùng:", error);
          showToast("error", "Lỗi kết nối đến server!");
        }
      },
    });
  };

  const filteredUsers = users.filter((user) => {
    const keyword = searchTerm.toLowerCase();
    const matchSearch =
      (user.fullName || "").toLowerCase().includes(keyword) ||
      (user.email || "").toLowerCase().includes(keyword) ||
      (user.phone || "").includes(searchTerm);

    const matchRole =
      !roleFilter || (user.role || "user").toLowerCase() === roleFilter;
    const matchStatus =
      !statusFilter ||
      (statusFilter === "active" && user.isActive) ||
      (statusFilter === "locked" && !user.isActive);

    return matchSearch && matchRole && matchStatus;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-5 text-left">
      <div className="space-y-4 rounded-2xl border border-slate-200 border-t-4 border-t-blue-700 bg-white p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Quản lý người dùng
            </h2>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
              {filteredUsers.length} tài khoản
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              placeholder="Tìm họ tên, email, SĐT..."
              className="w-full rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm outline-none transition focus:border-blue-700 focus:ring-4 focus:ring-blue-100 sm:w-64"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            <button
              onClick={() => setShowFilters((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                showFilters || hasActiveFilters
                  ? "border-blue-700 bg-blue-50 text-blue-800"
                  : "border-slate-500 bg-white text-slate-800 hover:bg-slate-100"
              }`}
            >
              <span>Bộ lọc</span>
              {hasActiveFilters && (
                <span className="h-2 w-2 rounded-full bg-blue-700" />
              )}
            </button>

            <button
              onClick={() => fetchUsers()}
              className="rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Tải lại
            </button>

            <button
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <span aria-hidden="true">⬆</span>
              <span>Nhập từ Excel</span>
            </button>

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <span aria-hidden="true" className="font-bold">+</span>
              <span>Thêm người dùng</span>
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-sm">
            <div className="flex flex-col gap-1">
              <label className="text-slate-700 font-semibold text-xs">
                Phân quyền
              </label>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-lg border border-slate-500 bg-white px-3 py-2 outline-none focus:border-blue-700 focus:ring-4 focus:ring-blue-100"
              >
                <option value="">Tất cả quyền</option>
                <option value="admin">Admin</option>
                <option value="user">User</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-slate-700 font-semibold text-xs">
                Trạng thái
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-500 bg-white px-3 py-2 outline-none focus:border-blue-700 focus:ring-4 focus:ring-blue-100"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="locked">Đã khóa</option>
              </select>
            </div>

            <button
              onClick={handleResetFilters}
              disabled={!hasActiveFilters && !searchTerm}
              className="rounded-lg border border-slate-500 px-3 py-2 font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Xóa bộ lọc
            </button>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700">
                <th className="py-3.5 px-4 w-12 text-center">STT</th>
                <th className="py-3.5 px-4">Người dùng</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Số điện thoại</th>
                <th className="py-3.5 px-4 text-center">Phân quyền</th>
                <th className="py-3.5 px-4 text-center">Trạng thái</th>
                <th className="py-3.5 px-4 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-600">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-600">
                    Không tìm thấy người dùng nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user, index) => {
                  const isAdmin = user.role?.toLowerCase() === "admin";

                  return (
                    <tr
                      key={user.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="py-3.5 px-4 text-center text-slate-600 font-medium">
                        {index + 1}
                      </td>

                      {/* Gom Họ tên & Email vào 1 ô cho gọn */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {user.fullName}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {user.email}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap text-xs">
                        {user.phone || "—"}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            isAdmin
                              ? "bg-indigo-100 text-indigo-900"
                              : "bg-slate-200 text-slate-800"
                          }`}
                        >
                          {user.role || "User"}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {user.isActive ? (
                          <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                            ✓ Đang hoạt động
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
                            ✕ Đã khóa
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleViewHistory(user.id)}
                            className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 transition hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                          >
                            Lịch sử
                          </button>
                          <button
                            onClick={() => handleEditInfo(user)}
                            className="rounded-md border border-blue-300 px-2.5 py-1 text-xs font-semibold text-blue-800 transition hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                          >
                            Sửa
                          </button>

                          <button
                            onClick={() =>
                              handleToggleStatus(user.id, user.isActive)
                            }
                            className="rounded-md border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                          >
                            {user.isActive ? "Khóa" : "Mở khóa"}
                          </button>
                          <button
                            onClick={() => handleDelete(user.id)}
                            className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-800 transition hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3.5 text-sm text-slate-700">
          <div>
            Hiển thị{" "}
            <span className="font-semibold text-slate-800">
              {filteredUsers.length}
            </span>{" "}
            /{" "}
            <span className="font-semibold text-slate-800">{users.length}</span>{" "}
            tài khoản
          </div>
        </div>
      </div>

      {isImportModalOpen && (
        <ImportUsersModal
          onClose={() => setIsImportModalOpen(false)}
          onImported={(count) => {
            showToast("success", `Đã nhập ${count} người dùng từ file Excel!`);
            fetchUsers();
          }}
        />
      )}

      {isAddModalOpen && (
        <AddUserModal
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={() => {
            showToast("success", "Thêm người dùng mới thành công!");
            fetchUsers();
          }}
        />
      )}

      {isUserHistoryListModalOpen && (
        <UserHistoryListModal
          userId={selectedUserIdForHistory}
          onClose={() => setIsUserHistoryListModalOpen(false)}
        />
      )}

      {isEditModalOpen && (
        <EditUserModal
          userData={selectedEditUser}
          currentUserId={currentUserId}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={() => {
            showToast("success", "Cập nhật thông tin thành công!");
            fetchUsers();
          }}
        />
      )}

      {/* Modal xác nhận thay thế window.confirm */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h3 id="confirm-title" className="text-lg font-bold text-slate-900">
              {confirmModal.title}
            </h3>
            <p className="text-sm text-slate-700">{confirmModal.message}</p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Hủy
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  confirmModal.isDanger
                    ? "bg-rose-700 hover:bg-rose-800"
                    : "bg-blue-700 hover:bg-blue-800"
                }`}
              >
                {confirmModal.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast thông báo nổi */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 top-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-white shadow-lg ${
            toast.type === "success" ? "bg-emerald-700" : "bg-rose-700"
          }`}
        >
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            aria-label="Đóng thông báo"
            className="text-base font-bold leading-none text-white/90 hover:text-white"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
};

export default UserManagementPage;