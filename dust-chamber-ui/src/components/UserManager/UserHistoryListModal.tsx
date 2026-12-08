import React, { useState, useEffect } from 'react';
import HistoryDetailModal from '../History/HistoryDetailModal';
import { API_URL } from '../../config';

export interface ProjectSummary {
    id: number;
    userId: number;
    ownerName: string;
    name: string;
    mode: string;
    createdAt: string;
    flowRateM3H: number;
    etaTotalPercent: number | null;
}

export interface UserHistoryListModalProps {
    userId: number | string | null;
    onClose: () => void;
}

const UserHistoryListModal: React.FC<UserHistoryListModalProps> = ({ userId, onClose }) => {
    const [projects, setProjects] = useState<ProjectSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [selectedProjectId, setSelectedProjectId] = useState<number | string | null>(null);

    useEffect(() => {
        if (!userId) return;

        const fetchUserHistory = async () => {
            setLoading(true);
            setError(null);
            try {
                const token = sessionStorage.getItem('accessToken');
                const response = await fetch(`${API_URL}/api/history/user/${userId}`, {
                    headers: {
                        'method': "GET",
                        'Authorization': `Bearer ${token}`
                    }
                });

                if (!response.ok) {
                    const errData = await response.json();
                    throw new Error(errData.message || "Lỗi khi tải danh sách dự án");
                }

                const result = await response.json();
                setProjects(result.data || []);
            } catch (err) {
                console.error(err);
                setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
            } finally {
                setLoading(false);
            }
        };

        fetchUserHistory();
    }, [userId]);

    if (!userId) return null;

    return (
        <>
            <div
                className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-3 text-left backdrop-blur-sm sm:p-6"
                onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
            >
                <div role="dialog" aria-modal="true" aria-labelledby="user-history-title" className="flex max-h-full min-h-[50vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-100 shadow-2xl">

                    {/* Header */}
                    <div className="flex items-start justify-between gap-4 border-t-4 border-t-blue-700 bg-white px-5 py-4 sm:px-6">
                        <div>
                            <p className="text-sm font-semibold text-blue-800">Quản lý người dùng</p>
                            <h3 id="user-history-title" className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
                                Lịch sử tính toán của người dùng
                            </h3>
                            <p className="mt-1 text-sm text-slate-600">
                                Mã người dùng: <span className="font-semibold text-slate-900">#{userId}</span>
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Đóng"
                            className="shrink-0 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                        >
                            ✕ Đóng
                        </button>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
                        {loading ? (
                            <div role="status" className="flex h-full items-center justify-center gap-3 py-10">
                                <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" aria-hidden="true"></div>
                                <span className="font-medium text-slate-700">Đang tải danh sách dự án...</span>
                            </div>
                        ) : error ? (
                            <div role="alert" className="mx-auto max-w-md rounded-xl border border-rose-300 bg-rose-50 p-4 text-center font-medium text-rose-900">{error}</div>
                        ) : projects.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">Người dùng này chưa có dự án/lịch sử tính toán nào.</div>
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                                <table className="w-full min-w-[560px] border-collapse text-left">
                                    <thead>
                                    <tr className="bg-slate-100 text-xs font-semibold text-slate-700">
                                        <th className="px-4 py-3 border-b border-slate-200">ID Dự án</th>
                                        <th className="px-4 py-3 border-b border-slate-200">Tên dự án</th>
                                        <th className="px-4 py-3 border-b border-slate-200">Chế độ</th>
                                        <th className="px-4 py-3 border-b border-slate-200">Ngày tạo</th>
                                        <th className="px-4 py-3 border-b border-slate-200 text-center">Hành động</th>
                                    </tr>
                                    </thead>
                                    <tbody className="text-sm">
                                    {projects.map((project) => (
                                        <tr key={project.id} className="border-b border-slate-200 transition hover:bg-slate-50">
                                            <td className="py-3 px-4 font-semibold text-slate-700">#{project.id}</td>
                                            <td className="py-3 px-4 font-medium text-slate-900">{project.name}</td>
                                            <td className="py-3 px-4">
                                                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${project.mode === 'DESIGN' ? 'bg-indigo-100 text-indigo-900' : 'bg-blue-100 text-blue-900'}`}>
                                                        {project.mode === 'DESIGN' ? 'Thiết kế' : project.mode === 'CHECK' ? 'Kiểm tra' : project.mode}
                                                    </span>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600">
                                                {new Date(project.createdAt).toLocaleDateString('vi-VN')}
                                            </td>
                                            <td className="py-3 px-4 text-center">
                                                <button
                                                    onClick={() => setSelectedProjectId(project.id)}
                                                    className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                                                >
                                                    Xem chi tiết
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {selectedProjectId && (
                <HistoryDetailModal
                    id={selectedProjectId}
                    onClose={() => setSelectedProjectId(null)}
                />
            )}
        </>
    );
};

export default UserHistoryListModal;