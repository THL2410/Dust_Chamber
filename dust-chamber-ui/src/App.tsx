import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation, Navigate, useNavigate } from 'react-router-dom';
import HistoryPage from './components/History/HistoryPage';
import LoginPage from './components/Auth/LoginPage';
import UserManagementPage from './components/UserManager/UserManagementPage.tsx';
import CalculationPage from './components/Calculation/CalculationPage';
import './index.css';
import './App.css';

interface JwtPayload {
    role?: string;
    email?: string;
    exp?: number;
}

const CURRENT_USER_KEY = 'currentUser';

/** Họ tên và email hiển thị trên thanh điều hướng: tên lấy từ phản hồi đăng nhập (token không chứa tên), email dự phòng từ token */
const getCurrentUser = (): { fullName: string; email: string } => {
    let stored: { fullName?: string; email?: string };
    try {
        stored = JSON.parse(sessionStorage.getItem(CURRENT_USER_KEY) || '{}');
    } catch {
        stored = {};
    }
    return {
        fullName: stored.fullName?.trim() || '',
        email: stored.email?.trim() || parseJwt()?.email || '',
    };
};

const parseJwt = (): JwtPayload | null => {
    const token = sessionStorage.getItem('accessToken');
    if (!token) return null;

    try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
            window.atob(base64)
                .split('')
                .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
        );
        return JSON.parse(jsonPayload);
    } catch (error) {
        console.error(error);
        return null;
    }
};

const getUserRole = () => {
    const payload = parseJwt();
    if (!payload) return null;

    // Không tự động trả về null khi hết hạn ở đây để giữ nguyên màn hình chờ người dùng bấm OK
    if (payload.role) {
        return payload.role.charAt(0).toUpperCase() + payload.role.slice(1).toLowerCase();
    }
    return null;
};

const ProtectedRoute = ({ children, allowedRoles }: { children: React.ReactNode; allowedRoles: string[] }) => {
    const role = getUserRole();

    if (!role) {
        return <Navigate to="/login" replace />;
    }

    if (!allowedRoles.includes(role)) {
        return <Navigate to={role === 'Admin' ? '/users' : '/calculate'} replace />;
    }

    return <>{children}</>;
};

const Navbar = () => {
    const location = useLocation();
    const role = getUserRole();
    const { fullName, email } = getCurrentUser();

    const getNavClass = (path: string) => `app-nav__link${location.pathname === path ? ' is-active' : ''}`;

    const handleLogout = (e: React.MouseEvent) => {
        e.preventDefault();
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem(CURRENT_USER_KEY);
        window.location.replace('/login');
    };

    return (
        <nav className="app-nav">
            <div className="app-nav__inner">
                <Link to="/calculate" className="app-brand" aria-label="Buồng lắng bụi, đến màn tính toán">
                    <span className="app-brand__mark" aria-hidden="true">B</span>
                    <span><strong>Buồng lắng bụi</strong><small>Không gian kỹ thuật</small></span>
                </Link>
                <div className="app-nav__links" aria-label="Điều hướng chính">
                    <Link to="/calculate" className={getNavClass('/calculate')}>Tính toán</Link>
                    <Link to="/history" className={getNavClass('/history')}>Lịch sử</Link>

                    {role === 'Admin' && (
                        <Link to="/users" className={getNavClass('/users')}>Quản lý User</Link>
                    )}
                </div>

                {(fullName || email) && (
                    <div className="app-nav__user" aria-label="Tài khoản đang đăng nhập">
                        {fullName && <span className="app-nav__user-name" title={fullName}>{fullName}</span>}
                        {email && <span className="app-nav__user-email" title={email}>{email}</span>}
                    </div>
                )}

                <button
                    onClick={handleLogout}
                    className="app-nav__logout"
                >
                    Đăng xuất
                </button>
            </div>
        </nav>
    );
};

const MainLayout = ({ children }: { children: React.ReactNode }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const [showExpiredModal, setShowExpiredModal] = useState(false);

    useEffect(() => {
        if (location.pathname === '/login') return;

        const token = sessionStorage.getItem('accessToken');
        if (!token) return;

        const payload = parseJwt();
        if (!payload?.exp) return;

        const remainingTime = Math.max(0, payload.exp * 1000 - Date.now());

        const timer = setTimeout(() => {
            setShowExpiredModal(true);
        }, remainingTime);

        return () => clearTimeout(timer);
    }, [location.pathname]);

    const handleConfirmLogout = () => {
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem(CURRENT_USER_KEY);
        setShowExpiredModal(false);
        navigate('/login', { replace: true });
    };

    const expiredModal = showExpiredModal && (
        <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-gray-100 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                    </svg>
                </div>

                <div>
                    <h3 className="text-lg font-bold text-gray-900">Hết phiên làm việc</h3>
                    <p className="mt-1.5 text-sm text-gray-600">
                        Đã hết phiên làm việc, vui lòng đăng nhập lại.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={handleConfirmLogout}
                    className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
                >
                    OK
                </button>
            </div>
        </div>
    );

    if (location.pathname === '/login') {
        return <>{children}</>;
    }

    return (
        <div className="app-shell">
            {expiredModal}
            <Navbar />
            <div className="app-content">
                {children}
            </div>
        </div>
    );
};

function App() {
    return (
        <BrowserRouter>
            <MainLayout>
                <Routes>
                    <Route path="/" element={<Navigate to="/calculate" replace />} />
                    <Route path="/login" element={<LoginPage />} />

                    <Route
                        path="/calculate"
                        element={
                            <ProtectedRoute allowedRoles={['Admin', 'User']}>
                                <CalculationPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/history"
                        element={
                            <ProtectedRoute allowedRoles={['Admin', 'User']}>
                                <HistoryPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/users"
                        element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                                <UserManagementPage />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="*"
                        element={
                            getUserRole() === 'Admin'
                                ? <Navigate to="/users" replace />
                                : <Navigate to="/calculate" replace />
                        }
                    />
                </Routes>
            </MainLayout>
        </BrowserRouter>
    );
}

export default App;