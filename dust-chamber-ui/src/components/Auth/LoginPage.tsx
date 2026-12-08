import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_URL } from '../../config';

const LoginPage = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const navigate = useNavigate();

    useEffect(() => {
        sessionStorage.removeItem('accessToken');
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        try {
            const response = await fetch(`${API_URL}/api/auth/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email, password }),
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || 'Tài khoản hoặc mật khẩu không chính xác');
            }

            const token = result.accessToken || result.data?.accessToken;
            const role = result.role || result.user?.role || result.data?.role;

            if (!token || !role) {
                throw new Error('Dữ liệu phân quyền từ server không hợp lệ');
            }

            sessionStorage.setItem('accessToken', token);

            const user = result.user || result.data?.user;
            if (user) {
                sessionStorage.setItem('currentUser', JSON.stringify({ fullName: user.fullName, email: user.email }));
            }

            if (role.toLowerCase() === 'admin') {
                navigate('/users');
            } else {
                navigate('/history');
            }

        } catch (err) {
            console.error(err);
            setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
        } finally {
            setLoading(false);
        }
    };

    const inputCls = `w-full rounded-lg border bg-white px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-500 focus:ring-4 disabled:bg-slate-100 ${
        error ? 'border-rose-600 focus:ring-rose-100' : 'border-slate-500 focus:border-blue-700 focus:ring-blue-100'
    }`;

    return (
        <main className="grid min-h-screen bg-gray-100 text-left lg:grid-cols-[minmax(0,1fr)_minmax(420px,800px)]">
            <section aria-label="Giới thiệu" className="hidden flex-col justify-between bg-blue-900 p-12 text-white lg:flex">
                <p className="text-sm font-semibold tracking-wide text-blue-100"></p>
                <div className="max-w-2xl">
                    <h1 className="text-4xl font-bold leading-tight">Tính toán thiết kế buồng lắng bụi</h1>
                    <p className="mt-4 text-lg text-blue-100">
                        Nhập thông số, xem kết quả ngay và lưu lại để so sánh các phương án.
                    </p>
                    <ul className="mt-8 space-y-4">
                        {[
                            ['1', 'Kiểm tra hoặc thiết kế', 'Hai chế độ tính cho cùng một bộ số liệu.'],
                            ['2', 'Xem mô phỏng', 'Quan sát hạt bụi rơi hay bị khí cuốn ra ngoài.'],
                            ['3', 'Lưu vào lịch sử', 'Mở lại, chỉnh sửa và xuất PDF bất cứ lúc nào.'],
                        ].map(([n, title, text]) => (
                            <li key={n} className="flex gap-4">
                                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-blue-900">{n}</span>
                                <span>
                                    <strong className="block">{title}</strong>
                                    <span className="text-sm text-blue-100">{text}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
                <p className="text-sm text-blue-100">Dành cho sinh viên, giảng viên và kĩ sư thiết kế.</p>
            </section>

            <section className="flex items-center justify-center p-4 sm:p-8">
                <div className="w-full max-w-md rounded-2xl border border-slate-200 border-t-4 border-t-blue-700 bg-white p-6 shadow-sm sm:p-8">
                    <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl lg:mt-0">Đăng nhập</h2>
                    <p className="mt-1 text-sm text-slate-600">Dùng tài khoản được cấp để vào hệ thống.</p>

                    {error && (
                        <div role="alert" className="mt-5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
                            <strong>Không đăng nhập được.</strong> {error}
                        </div>
                    )}

                    <form onSubmit={handleLogin} className="mt-6 space-y-5">
                        <div>
                            <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold text-slate-800">Email</label>
                            <input
                                id="login-email"
                                type="email"
                                name="email"
                                autoComplete="username"
                                autoFocus
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                disabled={loading}
                                aria-invalid={Boolean(error)}
                                className={inputCls}
                                placeholder="ten@truong.edu.vn"
                            />
                        </div>

                        <div>
                            <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold text-slate-800">Mật khẩu</label>
                            <div className="relative">
                                <input
                                    id="login-password"
                                    type={showPassword ? 'text' : 'password'}
                                    name="password"
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                    disabled={loading}
                                    aria-invalid={Boolean(error)}
                                    className={`${inputCls} pr-16`}
                                    placeholder="Nhập mật khẩu"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-pressed={showPassword}
                                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                                >
                                    {showPassword ? 'Ẩn' : 'Hiện'}
                                </button>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                        >
                            {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                            {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-slate-600">
                        Tài khoản được cấp bởi quản trị viên.
                    </p>
                </div>
            </section>
        </main>
    );
};

export default LoginPage;