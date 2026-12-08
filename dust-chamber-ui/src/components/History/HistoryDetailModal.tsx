import React, { useState, useEffect } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { API_URL } from '../../config';
import { NO_DATA } from '../Calculation/calculation';

export interface FractionData {
    d_from_um: number;
    d_to_um?: number | null;
    mass_percent: number;
    result?: Record<string, string | number | null>;
    collectors?: { name: string }[];
}

export interface DetailResponse {
    project?: { name: string; mode: string };
    input?: Record<string, number | string | null>;
    result?: Record<string, number | string | boolean | null>;
    fractions?: FractionData[];
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const MODE_LABEL: Record<string, string> = { CHECK: 'Kiểm tra', DESIGN: 'Thiết kế' };

/** Nhãn chế độ: khác nhau cả về chữ lẫn màu, không chỉ dựa vào màu */
export const ModeBadge = ({ mode }: { mode?: string }) => (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${mode === 'DESIGN' ? 'bg-indigo-100 text-indigo-900' : 'bg-blue-100 text-blue-900'}`}>
        {MODE_LABEL[mode ?? ''] ?? mode ?? '—'}
        {mode && <span className="ml-1 font-normal opacity-80">({mode})</span>}
    </span>
);

const NoData = () => <span className="text-sm italic text-slate-600">{NO_DATA}</span>;

type Grouped<T> = T & { group: string };

/** Gom các dòng theo nhóm, giữ nguyên thứ tự xuất hiện */
function groupFields<T extends { group: string }>(fields: T[]): [string, T[]][] {
    const map = new Map<string, T[]>();
    for (const f of fields) map.set(f.group, [...(map.get(f.group) ?? []), f]);
    return [...map.entries()];
}

const GroupTitle = ({ children }: { children: string }) => (
    <h4 className="mb-2 text-sm font-bold text-slate-900">{children}</h4>
);

const fixedOrNoData = (value: string | number | null | undefined, digits: number, suffix = '') =>
    value === null || value === undefined
        ? <span className="text-xs italic text-slate-600">{NO_DATA}</span>
        : `${Number(value).toFixed(digits)}${suffix}`;

const formatNumber = (val: number | string | boolean) =>
    typeof val === 'number' ? Number(val).toLocaleString('vi-VN', { maximumFractionDigits: 4 }) : String(val);

// ==========================================
// 1. COMPONENT: THÔNG SỐ ĐẦU VÀO
// ==========================================
const InputSection = ({
    data,
    isExporting,
}: {
    data?: Record<string, number | string | null>;
    isExporting?: boolean;
}) => {
    if (!data) return <div className="p-4 text-center text-slate-600">Không có dữ liệu thông số đầu vào.</div>;

    const inputGroup = (i: number) => (i < 4 ? 'Khí và bụi' : i < 8 ? 'Buồng lắng' : 'Thông số nâng cao');
    const fields: Grouped<{ label: string; value: number | string | null | undefined; unit: string; showWhenNull?: boolean }>[] = [
        { label: 'Lưu lượng khí (Q)', value: data.flow_rate_m3_h, unit: 'm³/h' },
        { label: 'Nhiệt độ (T)', value: data.temperature_c, unit: '°C' },
        { label: 'Nồng độ bụi vào (Cb)', value: data.dust_concentration_g_m3, unit: 'g/m³', showWhenNull: true },
        { label: 'Khối lượng riêng của bụi', value: data.dust_density_kg_m3, unit: 'kg/m³' },
        { label: 'Đường kính hạt mục tiêu (d_min)', value: data.d_min_target_um, unit: 'µm' },
        { label: 'Chiều cao buồng (H)', value: data.chamber_height_m, unit: 'm' },
        { label: 'Chiều dài buồng (L)', value: data.chamber_length_m, unit: 'm' },
        { label: 'Chiều rộng buồng (B)', value: data.chamber_width_m, unit: 'm' },
        { label: 'Vận tốc khí trong thiết bị', value: data.gas_velocity_m_s, unit: 'm/s' },
        { label: 'Số giờ hoạt động/ngày', value: data.operating_hours_per_day, unit: 'h' },
        { label: 'Vận tốc khí trong ống dẫn', value: data.pipe_velocity_m_s, unit: 'm/s' },
        { label: 'Đường kính ống dẫn', value: data.pipe_diameter_m, unit: 'm' },
        { label: 'Chiều dài ống dẫn', value: data.pipe_length_m, unit: 'm' },
        { label: 'Hệ số ma sát đường ống', value: data.friction_r_pa_m, unit: 'Pa/m' },
        { label: 'Độ nhám thành ống (β)', value: data.roughness_beta, unit: '-' },
        { label: 'Tổng hệ số trở lực cục bộ', value: data.local_resistance_sum, unit: '-' },
        { label: 'Tổn thất áp suất của thiết bị lọc bụi', value: data.chamber_pressure_drop_pa, unit: 'Pa' },
        { label: 'Hiệu suất quạt', value: data.fan_efficiency, unit: '-' },
    ].map((f, i) => ({ ...f, group: inputGroup(i) })).filter((f) => f.value !== undefined && (f.value !== null || 'showWhenNull' in f));

    if (isExporting) {
        return (
            <table className="w-full border-collapse border border-gray-400 text-xs text-gray-900">
                <thead>
                    <tr className="bg-gray-100">
                        <th className="border border-gray-400 py-2 px-3 w-12 text-center font-semibold">STT</th>
                        <th className="border border-gray-400 py-2 px-3 text-left font-semibold">Thông số đầu vào</th>
                        <th className="border border-gray-400 py-2 px-3 w-36 text-right font-semibold">Giá trị</th>
                        <th className="border border-gray-400 py-2 px-3 w-24 text-center font-semibold">Đơn vị</th>
                    </tr>
                </thead>
                <tbody>
                    {fields.map((field, idx) => (
                        <tr key={idx} className={idx % 2 === 1 ? 'bg-gray-50/50' : 'bg-white'}>
                            <td className="border border-gray-300 py-1.5 px-3 text-center text-gray-600">{idx + 1}</td>
                            <td className="border border-gray-300 py-1.5 px-3">{field.label}</td>
                            <td className="border border-gray-300 py-1.5 px-3 text-right font-medium tabular-nums">
                                {field.value === null ? (
                                    <span className="italic text-gray-400 font-normal">{NO_DATA}</span>
                                ) : (
                                    formatNumber(field.value!)
                                )}
                            </td>
                            <td className="border border-gray-300 py-1.5 px-3 text-center text-gray-600">{field.unit}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    return (
        <div className="space-y-5">
            {groupFields(fields).map(([group, items]) => (
                <section key={group} aria-label={group}>
                    <GroupTitle>{group}</GroupTitle>
                    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {items.map((field) => (
                            <div key={field.label} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                <dt className="text-sm text-slate-700">{field.label}</dt>
                                <dd className="shrink-0 text-right">
                                    {field.value === null ? <NoData /> : (
                                        <>
                                            <span className="font-bold tabular-nums text-slate-900">{formatNumber(field.value!)}</span>
                                            {field.unit !== '-' && <span className="ml-1 text-xs text-slate-600">{field.unit}</span>}
                                        </>
                                    )}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ))}
        </div>
    );
};

// ==========================================
// 2. COMPONENT: KẾT QUẢ TÍNH TOÁN
// ==========================================
const ResultSection = ({
    data,
    isExporting,
}: {
    data?: Record<string, number | string | boolean | null>;
    isExporting?: boolean;
}) => {
    if (!data) return <div className="p-4 text-center text-slate-600">Không có dữ liệu kết quả.</div>;

    const resultGroup = (i: number) =>
        i < 4 || i === 17 ? 'Kết quả chính' : i < 7 ? 'Kích thước buồng' : i < 17 ? 'Vận tốc và cỡ hạt' : i < 28 ? 'Cân bằng khí và bụi' : 'Ống dẫn và quạt';
    const fields: Grouped<{ label: string; value: number | string | boolean | null | undefined; unit: string; highlight?: boolean }>[] = [
        { label: 'Hiệu suất tổng (η)', value: data.eta_total_percent, unit: '%', highlight: true },
        { label: "Nồng độ bụi sau lọc (Cb')", value: data.cb_out_mg_m3, unit: 'mg/m³', highlight: true },
        { label: 'Công suất quạt (N)', value: data.fan_power_kw, unit: 'kW', highlight: true },
        { label: 'Tổn thất áp suất toàn hệ thống', value: data.dp_system_pa, unit: 'Pa', highlight: true },
        { label: 'Chiều cao (H)', value: data.h_m, unit: 'm' },
        { label: 'Chiều dài (L)', value: data.l_m, unit: 'm' },
        { label: 'Chiều rộng (B)', value: data.b_m, unit: 'm' },
        { label: 'Độ nhớt động lực học (μ)', value: data.mu_pa_s != null ? Number(data.mu_pa_s) * 1e6 : null, unit: '× 10⁻⁶ Pa.s' },
        { label: 'Khối lượng riêng của khí', value: data.rho_gas_kg_m3, unit: 'kg/m³' },
        { label: 'Vận tốc khí ngang trong buồng (u)', value: data.u_m_s, unit: 'm/s' },
        { label: 'Vận tốc lắng của hạt d_limit', value: data.settling_velocity_limit_m_s, unit: 'm/s' },
        { label: 'Thời gian hạt rơi chạm đáy (τ1)', value: data.tau1_s, unit: 's' },
        { label: 'Thời gian lưu trong buồng (τ2)', value: data.tau2_s, unit: 's' },
        { label: 'Chiều dài tối thiểu (L_min)', value: data.l_min_m, unit: 'm' },
        { label: 'Diện tích đáy buồng (B × L)', value: data.bl_m2, unit: 'm²' },
        { label: 'Đường kính hạt tối thiểu (d_min)', value: data.d_min_calc_um, unit: 'µm' },
        { label: 'Đường kính hạt giới hạn (d_limit)', value: data.d_limit_um, unit: 'µm' },
        { label: 'Kết quả giữ lại hạt', value: data.is_retained ? 'Đạt (Có)' : 'Không đạt', unit: '-' },
        { label: 'Lưu lượng khối lượng khí vào (Gv)', value: data.gv_kg_h, unit: 'kg/h' },
        { label: '% bụi theo khối lượng trong khí vào (yv)', value: data.yv_percent, unit: '%' },
        { label: 'Lưu lượng khối lượng khí sạch ra (Gs)', value: data.gs_kg_h, unit: 'kg/h' },
        { label: 'Lưu lượng khí qua thiết bị (Qs)', value: data.qs_m3_h, unit: 'm³/h' },
        { label: 'Tải lượng bụi vào buồng lắng (Gb)', value: data.gb_kg_h, unit: 'kg/h' },
        { label: 'Bụi thu được, hạt d ≥ d_limit (M1)', value: data.m1_kg_h, unit: 'kg/h' },
        { label: 'Bụi thu được, hạt d < d_limit (M2)', value: data.m2_kg_h, unit: 'kg/h' },
        { label: 'Tổng lượng bụi thu hồi (Mt)', value: data.mt_kg_h, unit: 'kg/h' },
        { label: 'Bụi thu được mỗi ngày (Mn)', value: data.mn_kg_day, unit: 'kg/ngày' },
        { label: 'Bụi còn lại trong khí ra (Mr)', value: data.mr_kg_h, unit: 'kg/h' },
        { label: 'Đường kính ống (Φ0)', value: data.d0_m, unit: 'm' },
        { label: 'Vận tốc ống hút (Vt)', value: data.vt_m_s, unit: 'm/s' },
        { label: 'Hệ số (α)', value: data.alpha, unit: '-' },
        { label: 'Tổn thất áp suất ma sát', value: data.dp_friction_pa, unit: 'Pa' },
        { label: 'Áp suất động (Pđ)', value: data.p_dynamic_pa, unit: 'Pa' },
        { label: 'Tổn thất áp suất cục bộ', value: data.p_local_pa, unit: 'Pa' },
        { label: 'Tổn thất áp suất trong ống', value: data.dp_pipe_pa, unit: 'Pa' },
    ].map((f, i) => ({ ...f, group: resultGroup(i) })).filter((f) => f.value !== undefined);

    if (isExporting) {
        return (
            <table className="w-full border-collapse border border-gray-400 text-xs text-gray-900">
                <thead>
                    <tr className="bg-gray-100">
                        <th className="border border-gray-400 py-2 px-3 w-12 text-center font-semibold">STT</th>
                        <th className="border border-gray-400 py-2 px-3 text-left font-semibold">Đại lượng tính toán</th>
                        <th className="border border-gray-400 py-2 px-3 w-36 text-right font-semibold">Kết quả</th>
                        <th className="border border-gray-400 py-2 px-3 w-24 text-center font-semibold">Đơn vị</th>
                    </tr>
                </thead>
                <tbody>
                    {fields.map((field, idx) => (
                        <tr key={idx} className={field.highlight ? 'bg-gray-100/70 font-semibold' : idx % 2 === 1 ? 'bg-gray-50/50' : 'bg-white'}>
                            <td className="border border-gray-300 py-1.5 px-3 text-center text-gray-600 font-normal">{idx + 1}</td>
                            <td className="border border-gray-300 py-1.5 px-3">{field.label}</td>
                            <td className="border border-gray-300 py-1.5 px-3 text-right tabular-nums">
                                {field.value === null ? (
                                    <span className="italic text-gray-400 font-normal">{NO_DATA}</span>
                                ) : (
                                    formatNumber(field.value!)
                                )}
                            </td>
                            <td className="border border-gray-300 py-1.5 px-3 text-center text-gray-600 font-normal">{field.unit}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    const order = ['Kết quả chính', 'Kích thước buồng', 'Vận tốc và cỡ hạt', 'Cân bằng khí và bụi', 'Ống dẫn và quạt'];
    const groups = groupFields(fields).sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]));

    return (
        <div className="space-y-5">
            {groups.map(([group, items]) => (
                <section key={group} aria-label={group}>
                    <GroupTitle>{group}</GroupTitle>
                    <dl className={group === 'Kết quả chính' ? 'grid grid-cols-2 gap-2 lg:grid-cols-3' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}>
                        {items.map((field) => {
                            const isVerdict = field.label === 'Kết quả giữ lại hạt';
                            const big = group === 'Kết quả chính';
                            return (
                                <div
                                    key={field.label}
                                    className={`rounded-xl border p-3 ${big ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'} ${!big ? 'flex items-center justify-between gap-3' : ''}`}
                                >
                                    <dt className={`text-sm ${big ? 'text-blue-900' : 'text-slate-700'}`}>{field.label}</dt>
                                    <dd className={big ? 'mt-1' : 'shrink-0 text-right'}>
                                        {field.value === null ? <NoData /> : isVerdict ? (
                                            <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${data.is_retained ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
                                                {data.is_retained ? '✓ Đạt' : '✕ Không đạt'}
                                            </span>
                                        ) : (
                                            <>
                                                <span className={`font-bold tabular-nums text-slate-900 ${big ? 'text-2xl' : ''}`}>{formatNumber(field.value!)}</span>
                                                {field.unit !== '-' && <span className="ml-1 text-xs text-slate-600">{field.unit}</span>}
                                            </>
                                        )}
                                    </dd>
                                </div>
                            );
                        })}
                    </dl>
                </section>
            ))}
        </div>
    );
};

// ==========================================
// 3. COMPONENT: KẾT QUẢ DẢI BỤI
// ==========================================
const FractionSection = ({
    fractions,
    isExporting,
}: {
    fractions?: FractionData[];
    isExporting?: boolean;
}) => {
    if (!fractions || fractions.length === 0) {
        return <div className="p-4 text-center text-slate-600">Không có dữ liệu dải bụi.</div>;
    }

    const translateRegime = (regime?: string | number | null) => {
        if (isExporting) {
            switch (String(regime)) {
                case 'FULL': return 'Hoàn toàn';
                case 'PARTIAL': return 'Một phần';
                case 'OTHER_DEVICE': return 'Cần TB khác';
                default: return regime || '-';
            }
        }
        switch (String(regime)) {
            case 'FULL': return <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">✓ Hoàn toàn</span>;
            case 'PARTIAL': return <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">◐ Một phần</span>;
            case 'OTHER_DEVICE': return <span className="whitespace-nowrap rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-800">↗ Thiết bị khác</span>;
            default: return regime || '-';
        }
    };

    if (isExporting) {
        return (
            <table className="w-full border-collapse border border-gray-400 text-xs text-gray-900">
                <thead>
                    <tr className="bg-gray-100">
                        <th className="border border-gray-400 py-2 px-2 text-center font-semibold">Cỡ hạt (µm)</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">% KL</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">d đ.diện (µm)</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">v lắng (m/s)</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">Hiệu suất (%)</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">C vào (g/m³)</th>
                        <th className="border border-gray-400 py-2 px-2 text-right font-semibold">C ra (g/m³)</th>
                        <th className="border border-gray-400 py-2 px-2 text-center font-semibold">Chế độ</th>
                        <th className="border border-gray-400 py-2 px-2 text-left font-semibold">TB đề xuất</th>
                    </tr>
                </thead>
                <tbody>
                    {fractions.map((f, index) => (
                        <tr key={index} className={index % 2 === 1 ? 'bg-gray-50/50' : 'bg-white'}>
                            <td className="border border-gray-300 py-1.5 px-2 text-center font-medium tabular-nums">
                                {f.d_from_um} – {f.d_to_um ?? '∞'}
                            </td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right tabular-nums">{Number(f.mass_percent).toFixed(2)}%</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right tabular-nums">{fixedOrNoData(f.result?.d_rep_um, 2)}</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right tabular-nums">{fixedOrNoData(f.result?.settling_velocity_m_s, 4)}</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right font-semibold tabular-nums">{fixedOrNoData(f.result?.efficiency_percent, 2, '%')}</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right tabular-nums">{fixedOrNoData(f.result?.inlet_conc_g_m3, 4)}</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-right tabular-nums">{fixedOrNoData(f.result?.outlet_conc_g_m3, 4)}</td>
                            <td className="border border-gray-300 py-1.5 px-2 text-center">{translateRegime(f.result?.regime)}</td>
                            <td className="border border-gray-300 py-1.5 px-2">
                                {f.collectors && f.collectors.length > 0 ? f.collectors.map((c) => c.name).join(', ') : '-'}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    const total = fractions.reduce((sum, f) => sum + Number(f.mass_percent || 0), 0);
    const th = 'px-3 py-3 font-semibold';
    return (
        <div>
            <p className="mb-3 text-sm text-slate-700">
                {fractions.length} dải hạt · tổng khối lượng <strong className="text-slate-900">{formatNumber(Number(total.toFixed(2)))} %</strong>
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[820px] text-left text-sm text-slate-900">
                    <thead className="bg-slate-100 text-xs text-slate-700">
                        <tr>
                            <th className={th}>Cỡ hạt (µm)</th>
                            <th className={`${th} text-right`}>% KL</th>
                            <th className={`${th} text-right`}>d đại diện</th>
                            <th className={`${th} text-right`}>v lắng (m/s)</th>
                            <th className={`${th} min-w-40`}>Hiệu suất</th>
                            <th className={`${th} text-right`}>C vào (g/m³)</th>
                            <th className={`${th} text-right`}>C ra (g/m³)</th>
                            <th className={th}>Phân loại</th>
                            <th className={th}>Thiết bị đề xuất</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 tabular-nums">
                        {fractions.map((f, index) => {
                            const eta = f.result?.efficiency_percent;
                            return (
                                <tr key={index}>
                                    <td className="px-3 py-3 font-semibold">{f.d_from_um} – {f.d_to_um ?? '∞'}</td>
                                    <td className="px-3 py-3 text-right">{Number(f.mass_percent).toFixed(2)}</td>
                                    <td className="px-3 py-3 text-right">{fixedOrNoData(f.result?.d_rep_um, 2)}</td>
                                    <td className="px-3 py-3 text-right">{fixedOrNoData(f.result?.settling_velocity_m_s, 4)}</td>
                                    <td className="px-3 py-3">
                                        {eta == null ? <span className="text-xs italic text-slate-600">{NO_DATA}</span> : (
                                            <div className="flex items-center gap-2">
                                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                                                    <div className="h-full bg-blue-700" style={{ width: `${Math.min(100, Math.max(0, Number(eta)))}%` }} />
                                                </div>
                                                <span className="w-14 text-right font-semibold">{Number(eta).toFixed(1)}%</span>
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-3 py-3 text-right">{fixedOrNoData(f.result?.inlet_conc_g_m3, 4)}</td>
                                    <td className="px-3 py-3 text-right">{fixedOrNoData(f.result?.outlet_conc_g_m3, 4)}</td>
                                    <td className="px-3 py-3">{translateRegime(f.result?.regime)}</td>
                                    <td className="px-3 py-3 text-xs text-slate-700">
                                        {f.collectors && f.collectors.length > 0 ? f.collectors.map((c) => c.name).join(', ') : '-'}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export interface HistoryDetailModalProps {
    id: number | string | null;
    initialTab?: 'input' | 'result' | 'fraction';
    onClose: () => void;
}

const HistoryDetailModal: React.FC<HistoryDetailModalProps> = ({ id, initialTab = 'input', onClose }) => {
    const [activeTab, setActiveTab] = useState<'input' | 'result' | 'fraction'>(initialTab);
    const [data, setData] = useState<DetailResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [failed, setFailed] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [onClose]);

    useEffect(() => {
        if (!id) return;

        const fetchDetail = async () => {
            setLoading(true);
            setFailed(false);
            try {
                const token = sessionStorage.getItem('accessToken');
                const response = await fetch(`${API_URL}/api/history/${id}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!response.ok) throw new Error('Lỗi tải chi tiết');

                const result = await response.json();
                setData(result);
            } catch (error) {
                console.error(error);
                setFailed(true);
            } finally {
                setLoading(false);
            }
        };

        fetchDetail();
    }, [id, reload]);

    const handleExportPDF = () => {
        setIsExporting(true);

        setTimeout(async () => {
            const element = document.getElementById('pdf-content');
            if (element) {
                try {
                    const imgData = await toPng(element, {
                        pixelRatio: 2,
                        backgroundColor: '#ffffff',
                        style: {
                            background: '#ffffff',
                            margin: '0',
                        },
                    });

                    const pdf = new jsPDF('p', 'mm', 'a4');
                    const pdfWidth = pdf.internal.pageSize.getWidth();
                    const pageHeight = pdf.internal.pageSize.getHeight();

                    const elWidth = element.offsetWidth;
                    const elHeight = element.offsetHeight;
                    const imgHeight = (elHeight * pdfWidth) / elWidth;

                    let heightLeft = imgHeight;
                    let position = 0;

                    pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, imgHeight);
                    heightLeft -= pageHeight;

                    while (heightLeft > 0) {
                        position = heightLeft - imgHeight;
                        pdf.addPage();
                        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, imgHeight);
                        heightLeft -= pageHeight;
                    }

                    const tabNames: Record<string, string> = {
                        input: 'Thong_So_Dau_Vao',
                        result: 'Ket_Qua_Tinh_Toan',
                        fraction: 'Ket_Qua_Dai_Bui',
                    };

                    pdf.save(`Bao_Cao_Du_An_${id}_${tabNames[activeTab]}.pdf`);
                } catch (error) {
                    console.error('Lỗi khi tạo PDF:', error);
                    alert('Lỗi xuất PDF. Vui lòng thử lại sau.');
                }
            }
            setIsExporting(false);
        }, 400);
    };

    if (!id) return null;

    const exportDateStr = new Date().toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });

    const reportTitles: Record<string, string> = {
        input: 'BẢNG THÔNG SỐ ĐẦU VÀO',
        result: 'BẢNG KẾT QUẢ TÍNH TOÁN',
        fraction: 'BẢNG PHÂN BỐ VÀ HIỆU SUẤT THEO DẢI BỤI',
    };

    const tabs = [
        { key: 'input', label: 'Thông số đầu vào' },
        { key: 'result', label: 'Kết quả tính toán' },
        { key: 'fraction', label: 'Dải bụi' },
    ] as const;

    const onTabKey = (event: React.KeyboardEvent) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = tabs[(tabs.findIndex((t) => t.key === activeTab) + step + tabs.length) % tabs.length].key;
        setActiveTab(next);
        document.getElementById(`history-tab-${next}`)?.focus();
    };

    const etaTotal = data?.result?.eta_total_percent;
    const summary = [
        { label: 'Hiệu suất tổng', value: etaTotal, unit: '%' },
        { label: 'Cỡ hạt nhỏ nhất giữ 100 %', value: data?.result?.d_min_calc_um, unit: 'µm' },
        { label: 'Công suất quạt', value: data?.result?.fan_power_kw, unit: 'kW' },
    ];

    return (
        <div
            className={`fixed inset-0 z-50 flex justify-center bg-slate-900/60 text-left backdrop-blur-sm ${isExporting ? 'items-start overflow-y-auto py-10' : 'items-center p-3 sm:p-6'}`}
            onMouseDown={(event) => { if (!isExporting && event.target === event.currentTarget) onClose(); }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="history-detail-title"
                className={`flex w-full max-w-5xl flex-col bg-gray-100 shadow-2xl ${isExporting ? 'h-auto rounded-none' : 'max-h-full overflow-hidden rounded-2xl'}`}
            >
                {!isExporting && (
                    <header className="border-t-4 border-t-blue-700 bg-white px-5 py-4 sm:px-6">
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-blue-800">Chi tiết phương án #{id}</p>
                                <h3 id="history-detail-title" className="mt-1 break-words text-xl font-bold text-slate-900 sm:text-2xl">
                                    {data?.project?.name || 'Chi tiết dự án'}
                                </h3>
                                <div className="mt-2"><ModeBadge mode={data?.project?.mode} /></div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleExportPDF}
                                    disabled={loading || !data}
                                    className={`rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 ${focusRing}`}
                                >
                                    Xuất PDF
                                </button>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Đóng chi tiết"
                                    className={`rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 ${focusRing}`}
                                >
                                    ✕ Đóng
                                </button>
                            </div>
                        </div>

                        {data && (
                            <dl className="mt-4 grid grid-cols-3 gap-2">
                                {summary.map((item) => (
                                    <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3">
                                        <dt className="text-xs font-medium text-slate-600">{item.label}</dt>
                                        <dd className="mt-0.5">
                                            {item.value == null ? <NoData /> : (
                                                <>
                                                    <span className="text-lg font-bold tabular-nums text-slate-900 sm:text-xl">{formatNumber(Number(item.value))}</span>
                                                    <span className="ml-1 text-xs text-slate-600">{item.unit}</span>
                                                </>
                                            )}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        )}

                        <div role="tablist" aria-label="Nhóm thông tin" onKeyDown={onTabKey} className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                            {tabs.map((tab) => (
                                <button
                                    key={tab.key}
                                    id={`history-tab-${tab.key}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === tab.key}
                                    aria-controls="pdf-content"
                                    tabIndex={activeTab === tab.key ? 0 : -1}
                                    onClick={() => setActiveTab(tab.key)}
                                    className={`rounded-lg px-2 py-2 text-sm font-semibold ${activeTab === tab.key ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-700 hover:bg-slate-200'} ${focusRing}`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </header>
                )}

                <div id="pdf-content" role={isExporting ? undefined : 'tabpanel'} aria-labelledby={`history-tab-${activeTab}`} className={`box-border ${isExporting ? 'h-auto bg-white p-8 select-none' : 'min-h-0 flex-1 overflow-y-auto bg-gray-100'}`}>
                    {isExporting && data && (
                        <div className="mb-5 pb-3 border-b-2 border-gray-800">
                            <div className="flex justify-between items-start gap-4">
                                <div>
                                    <p className="text-[11px] uppercase tracking-widest text-gray-500 font-semibold">
                                        Báo cáo tính toán buồng lắng bụi
                                    </p>
                                    <h2 className="text-xl font-bold text-gray-900 mt-1">
                                        {reportTitles[activeTab]}
                                    </h2>
                                </div>
                                <div className="text-right text-xs text-gray-600 space-y-0.5 shrink-0">
                                    <div>Mã phương án: <span className="font-semibold text-gray-900">#{id}</span></div>
                                    <div>Chế độ: <span className="font-semibold text-gray-900">{data.project?.mode}</span></div>
                                    <div>Ngày xuất: {exportDateStr}</div>
                                </div>
                            </div>
                            <div className="mt-3 pt-2 border-t border-gray-200 text-sm text-gray-800">
                                <span className="text-gray-500">Tên dự án: </span>
                                <span className="font-semibold">{data.project?.name}</span>
                            </div>
                        </div>
                    )}

                    <div className={isExporting ? '' : 'p-4 sm:p-6'}>
                        {loading ? (
                            <div role="status" className="flex items-center justify-center gap-3 py-16">
                                <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" aria-hidden="true" />
                                <span className="font-medium text-slate-700">Đang tải dữ liệu...</span>
                            </div>
                        ) : failed || !data ? (
                            <div role="alert" className="mx-auto max-w-md rounded-xl border border-rose-300 bg-rose-50 p-5 text-center text-rose-900">
                                <p className="font-semibold">Không tải được dữ liệu của phương án này.</p>
                                <button
                                    type="button"
                                    onClick={() => setReload((n) => n + 1)}
                                    className={`mt-3 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 ${focusRing}`}
                                >
                                    Thử lại
                                </button>
                            </div>
                        ) : (
                            <div>
                                {activeTab === 'input' && <InputSection data={data.input} isExporting={isExporting} />}
                                {activeTab === 'result' && <ResultSection data={data.result} isExporting={isExporting} />}
                                {activeTab === 'fraction' && <FractionSection fractions={data.fractions} isExporting={isExporting} />}
                            </div>
                        )}
                    </div>

                    {isExporting && data && (
                        <div className="mt-6 pt-3 border-t border-gray-300 flex justify-between text-[11px] text-gray-500">
                            <span>Dự án: {data.project?.name} (#{id})</span>
                            <span>Xuất lúc {exportDateStr}</span>
                        </div>
                    )}
                </div>

            </div>
        </div>
    );
};

export default HistoryDetailModal;