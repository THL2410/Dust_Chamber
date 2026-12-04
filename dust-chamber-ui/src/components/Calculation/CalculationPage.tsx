import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import DustMotionModal from './DustMotionModal';
import {
    CalculationApiError,
    NO_DATA,
    SETTLER_MIN_UM,
    initialValues,
    compareCalculations,
    fetchSavedCalculation,
    isBlankFraction,
    submitCalculation,
    toCalculationPayload,
    toUpdatePayload,
    validateCalculation,
    type CalculationFormValues,
    type CalculationApiResponse,
    type CalculationComparisonResponse,
    type CalculationPayload,
    type DesignMode,
    type FractionRegime,
    type FractionView,
    type NumericField,
} from './calculation';

/* ===== Màu sắc và định dạng ===== */

/**
 * Bảng màu của trang tính toán (quy tắc 60-30-10):
 *  - 60% nền trung tính: slate-50 / trắng
 *  - 30% cấu trúc, chữ: slate-900 / slate-700 / slate-600
 *  - 10% nhấn: blue-700 (hành động, mục đang chọn)
 * Màu ngữ nghĩa chỉ dùng để báo trạng thái: emerald = đạt, amber = cần chú ý, rose = lỗi.
 * Trạng thái luôn đi kèm chữ hoặc ký hiệu, không chỉ dựa vào màu.
 */
const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm';

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const inputClass = (hasError: boolean) =>
    `w-full rounded-lg border bg-white px-3 py-2.5 text-slate-900 outline-none transition placeholder:text-slate-500 focus:ring-4 disabled:bg-slate-100 ${
        hasError ? 'border-rose-600 focus:ring-rose-100' : 'border-slate-500 focus:border-blue-700 focus:ring-blue-100'
    }`;

function fmt(value: number, digits = 2) {
    return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(value);
}

/* ===== Cấu hình ô nhập ===== */

interface FieldConfig {
    key: NumericField;
    label: string;
    symbol?: string;
    unit?: string;
    hint?: string;
}

const gasFields: FieldConfig[] = [
    { key: 'flow_rate_m3_h', label: 'Lưu lượng khí', symbol: 'Q', unit: 'm³/h', hint: 'Thể tích khí đi vào buồng trong một giờ.' },
    { key: 'temperature_c', label: 'Nhiệt độ khí', symbol: 't', unit: '°C', hint: 'Từ -50 đến 1000 °C. Dùng để tính độ nhớt và khối lượng riêng của khí.' },
    { key: 'dust_concentration_g_m3', label: 'Nồng độ bụi', symbol: 'Cb', unit: 'g/m³', hint: 'Khối lượng bụi trong 1 m³ khí đầu vào.' },
    { key: 'dust_density_kg_m3', label: 'Khối lượng riêng của bụi', symbol: 'ρb', unit: 'kg/m³', hint: 'Khối lượng riêng của vật liệu tạo thành hạt bụi.' },
];

const targetField: FieldConfig = {
    key: 'd_min_target_um', label: 'Cỡ hạt mục tiêu', symbol: 'd_min', unit: 'µm', hint: 'Cỡ hạt nhỏ nhất cần giữ lại hoàn toàn.',
};

const dimensionFields: FieldConfig[] = [
    { key: 'chamber_height_m', label: 'Chiều cao', symbol: 'H', unit: 'm' },
    { key: 'chamber_length_m', label: 'Chiều dài', symbol: 'L', unit: 'm' },
    { key: 'chamber_width_m', label: 'Chiều rộng', symbol: 'B', unit: 'm' },
];

const advancedFields: FieldConfig[] = [
    { key: 'gas_velocity_m_s', label: 'Vận tốc khí trong buồng', unit: 'm/s', hint: 'Chỉ dùng khi thiết kế. Chế độ kiểm tra tự tính u = Q/(B·H).' },
    { key: 'operating_hours_per_day', label: 'Thời gian vận hành', unit: 'giờ/ngày' },
    { key: 'pipe_velocity_m_s', label: 'Vận tốc khí trong ống', unit: 'm/s', hint: 'Khuyến nghị 10–20 m/s.' },
    { key: 'pipe_diameter_m', label: 'Đường kính ống', symbol: 'd0', unit: 'm', hint: 'Để trống để máy chủ tự tính.' },
    { key: 'pipe_length_m', label: 'Chiều dài ống', unit: 'm' },
    { key: 'friction_r_pa_m', label: 'Trở lực ma sát', symbol: 'R', unit: 'Pa/m' },
    { key: 'roughness_beta', label: 'Hệ số độ nhám', symbol: 'β' },
    { key: 'local_resistance_sum', label: 'Tổng hệ số trở lực cục bộ', symbol: 'Σξ' },
    { key: 'chamber_pressure_drop_pa', label: 'Tổn thất áp suất buồng', unit: 'Pa' },
    { key: 'fan_efficiency', label: 'Hiệu suất quạt', symbol: 'η', hint: 'Lớn hơn 0 và không vượt quá 1.' },
];

function isRequired(key: NumericField, mode: DesignMode) {
    if (key === 'pipe_diameter_m') return false;
    if (key === 'dust_concentration_g_m3') return mode === 'CHECK';
    if (key === 'd_min_target_um') return mode === 'DESIGN';
    if (key === 'chamber_height_m' || key === 'chamber_length_m' || key === 'chamber_width_m') {
        return mode === 'CHECK';
    }
    return true;
}

/** Số liệu minh họa để sinh viên làm quen với trang, không phải số liệu của một đề bài. */
function exampleValues(current: CalculationFormValues): CalculationFormValues {
    const design = current.mode === 'DESIGN';
    return {
        ...current,
        name: current.name.trim() || 'Ví dụ làm quen',
        flow_rate_m3_h: '5000',
        temperature_c: '35',
        dust_concentration_g_m3: '12.5',
        dust_density_kg_m3: '2000',
        d_min_target_um: design ? '50' : '',
        chamber_height_m: '2',
        chamber_length_m: design ? '' : '6',
        chamber_width_m: design ? '' : '3',
        particleFractions: [
            { id: 1, diameterFromMicron: '0', diameterMicron: '20', openEnded: false, weightPercent: '10' },
            { id: 2, diameterFromMicron: '20', diameterMicron: '40', openEnded: false, weightPercent: '15' },
            { id: 3, diameterFromMicron: '40', diameterMicron: '60', openEnded: false, weightPercent: '35' },
            { id: 4, diameterFromMicron: '60', diameterMicron: '', openEnded: true, weightPercent: '40' },
        ],
    };
}

/* ===== Khung từng bước ===== */

interface FormSectionProps {
    id: string;
    step: number;
    title: string;
    description: ReactNode;
    done: boolean;
    aside?: ReactNode;
    children: ReactNode;
}

function FormSection({ id, step, title, description, done, aside, children }: FormSectionProps) {
    return (
        <section id={id} aria-labelledby={`${id}-title`} className={`${card} scroll-mt-4 p-5 sm:p-6`}>
            <div className="flex items-start gap-3">
                <span
                    aria-hidden="true"
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? 'bg-emerald-700 text-white' : 'bg-blue-100 text-blue-900'}`}
                >
                    {done ? '✓' : step}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 id={`${id}-title`} className="text-lg font-bold text-slate-900">{title}</h2>
                        {aside}
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">{description}</p>
                </div>
            </div>
            <div className="mt-5">{children}</div>
        </section>
    );
}

/* ===== Bảng kết quả ===== */

const REGIME: Record<FractionRegime, { text: string; badge: string; bar: string }> = {
    FULL: { text: '✓ Lắng 100 %', badge: 'bg-emerald-100 text-emerald-900', bar: 'bg-emerald-700' },
    PARTIAL: { text: '◐ Lắng một phần', badge: 'bg-amber-100 text-amber-900', bar: 'bg-amber-600' },
    OTHER_DEVICE: { text: '↗ Dùng thiết bị khác', badge: 'bg-slate-200 text-slate-800', bar: 'bg-slate-500' },
};

const TABS = [
    { id: 'chamber', label: 'Buồng lắng' },
    { id: 'dust', label: 'Lọc bụi' },
    { id: 'duct', label: 'Ống & quạt' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function Metric({ label, value, unit, digits = 2 }: { label: string; value: number | null; unit: string; digits?: number }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs font-medium text-slate-600">{label}</dt>
            <dd className="mt-1">
                {value == null ? (
                    <span className="text-sm italic text-slate-600">{NO_DATA}</span>
                ) : (
                    <>
                        <span className="text-xl font-bold tabular-nums text-slate-900">{fmt(value, digits)}</span>
                        <span className="ml-1 text-sm text-slate-600">{unit}</span>
                    </>
                )}
            </dd>
        </div>
    );
}

function rangeLabel(f: FractionView) {
    return f.dToUm == null ? `> ${fmt(f.dFromUm, 0)} µm` : `${fmt(f.dFromUm, 0)} – ${fmt(f.dToUm, 0)} µm`;
}

function FractionItem({ fraction: f }: { fraction: FractionView }) {
    const regime = REGIME[f.regime];
    return (
        <li className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                    {rangeLabel(f)}
                    <span className="ml-2 text-xs font-medium text-slate-600">{fmt(f.massPercent, 1)} % khối lượng</span>
                </p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${regime.badge}`}>{regime.text}</span>
            </div>
            {f.efficiencyPercent != null && (
                <div className="mt-2 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                        <div className={`h-full ${regime.bar}`} style={{ width: `${Math.min(100, Math.max(0, f.efficiencyPercent))}%` }} />
                    </div>
                    <span className="w-14 text-right text-sm font-semibold tabular-nums text-slate-900">{fmt(f.efficiencyPercent, 1)} %</span>
                </div>
            )}
            <p className="mt-2 text-xs text-slate-600">
                v<sub>ts</sub> = {fmt(f.settlingVelocityMS, 4)} m/s · Cb ra:{' '}
                {f.outletConcGM3 == null ? NO_DATA.toLowerCase() : `${fmt(f.outletConcGM3, 3)} g/m³`}
            </p>
            {f.collectors.length > 0 && (
                <p className="mt-1 text-xs text-slate-700">Gợi ý: {f.collectors.map((c) => c.name).join(', ')}</p>
            )}
        </li>
    );
}

interface ResultsPanelProps {
    result: CalculationApiResponse;
    editId: string | null;
    viewOnly: boolean;
    showComparison: boolean;
    saving: boolean;
    comparison: CalculationComparisonResponse | null;
    comparisonError: string;
    onSave: () => void;
    onShowMotion: () => void;
}

function ResultsPanel({ result, editId, viewOnly, showComparison, saving, comparison, comparisonError, onSave, onShowMotion }: ResultsPanelProps) {
    const [tab, setTab] = useState<TabId>('chamber');
    const r = result.result;
    const saved = result.projectId != null;

    // Chế độ kiểm tra không có cỡ hạt mục tiêu nên chỉ nêu khả năng của buồng, không kết luận "đạt".
    const verdict = !r.isRetained
        ? { box: 'border-rose-300 bg-rose-50 text-rose-900', title: 'Chưa đạt yêu cầu' }
        : result.mode === 'DESIGN'
            ? { box: 'border-emerald-300 bg-emerald-50 text-emerald-900', title: 'Đạt cỡ hạt mục tiêu' }
            : { box: 'border-blue-300 bg-blue-50 text-blue-900', title: 'Khả năng lắng của buồng' };

    const onTabKey = (event: KeyboardEvent) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id;
        setTab(next);
        document.getElementById(`tab-${next}`)?.focus();
    };

    return (
        <div className="mt-4 space-y-4">
            <div className={`rounded-xl border p-4 ${verdict.box}`}>
                <p className="text-sm font-bold">{verdict.title}</p>
                <p className="mt-1 text-sm">
                    {r.isRetained ? 'Giữ lại hoàn toàn' : 'Chỉ giữ được'} hạt từ{' '}
                    <strong className="text-2xl tabular-nums">{fmt(r.dMinCalcUm, 1)} µm</strong> trở lên.
                </p>
                {r.etaTotalPercent != null && (
                    <p className="mt-1 text-sm">Hiệu suất lọc tổng: <strong>{fmt(r.etaTotalPercent, 2)} %</strong></p>
                )}
            </div>

            {saved ? (
                <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                    ✓ Đã lưu phương án <strong>#{result.projectId}</strong>
                </p>
            ) : !viewOnly && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <span className="min-w-40 flex-1">
                        {editId ? `Bản xem trước, chưa ghi đè phương án #${editId}.` : 'Bản xem trước, chưa lưu vào lịch sử.'}
                    </span>
                    <button
                        type="button"
                        onClick={onSave}
                        disabled={saving}
                        className={`rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
                    >
                        {saving ? 'Đang lưu...' : editId ? 'Lưu thay đổi' : 'Lưu phương án'}
                    </button>
                </div>
            )}

            {showComparison && comparison && (
                <p className={`rounded-xl px-4 py-3 text-sm font-semibold ${comparison.comparison.status === 'INCREASED'
                    ? 'bg-emerald-50 text-emerald-900'
                    : comparison.comparison.status === 'DECREASED'
                        ? 'bg-rose-50 text-rose-900'
                        : 'bg-blue-50 text-blue-900'}`}>
                    {comparison.comparison.message}
                </p>
            )}
            {showComparison && comparisonError && (
                <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                    Không thể so sánh với phương án gốc: {comparisonError} Kết quả xem trước vẫn có thể lưu.
                </p>
            )}

            {result.warnings.length > 0 && (
                <details className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <summary className={`cursor-pointer font-semibold ${focusRing}`}>⚠ Lưu ý cần đọc ({result.warnings.length})</summary>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                        {result.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
                    </ul>
                </details>
            )}

            <div role="tablist" aria-label="Nhóm kết quả" onKeyDown={onTabKey} className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        id={`tab-${t.id}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        aria-controls="result-tabpanel"
                        tabIndex={tab === t.id ? 0 : -1}
                        onClick={() => setTab(t.id)}
                        className={`rounded-lg px-2 py-2 text-sm font-semibold ${tab === t.id ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-700 hover:bg-slate-200'} ${focusRing}`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <div id="result-tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                {tab === 'chamber' && (
                    <div className="space-y-3">
                        <dl className="grid grid-cols-3 gap-2">
                            <Metric label="Cao H" value={r.hM} unit="m" />
                            <Metric label="Dài L" value={r.lM} unit="m" />
                            <Metric label="Rộng B" value={r.bM} unit="m" />
                        </dl>
                        <dl className="grid grid-cols-2 gap-2">
                            <Metric label="Diện tích đáy B × L" value={r.blM2} unit="m²" />
                            <Metric label="Vận tốc khí trong buồng u" value={r.uMS} unit="m/s" digits={3} />
                            <Metric label={`Vận tốc lắng hạt ${fmt(r.dLimitUm, 1)} µm`} value={r.vtsLimitMS} unit="m/s" digits={4} />
                            <Metric label="Cỡ hạt nhỏ nhất giữ 100 %" value={r.dMinCalcUm} unit="µm" />
                            <Metric label="Thời gian rơi τ₁" value={r.tau1S} unit="s" />
                            <Metric label="Thời gian lưu τ₂" value={r.tau2S} unit="s" />
                        </dl>
                    </div>
                )}
                {tab === 'dust' && (
                    <div className="space-y-3">
                        <dl className="grid grid-cols-2 gap-2">
                            <Metric label="Hiệu suất tổng" value={r.etaTotalPercent} unit="%" />
                            <Metric label="Nồng độ bụi sau lọc" value={r.cbOutMgM3} unit="mg/m³" digits={0} />
                            <Metric label="Tải lượng bụi vào" value={r.gbKgH} unit="kg/h" />
                            <Metric label="Bụi thu được" value={r.mtKgH} unit="kg/h" />
                            <Metric label="Bụi thu mỗi ngày" value={r.mnKgDay} unit="kg/ngày" />
                            <Metric label="Bụi còn lại theo khí" value={r.mrKgH} unit="kg/h" />
                        </dl>
                        <h3 className="pt-1 text-sm font-bold text-slate-900">Hiệu suất theo cỡ hạt</h3>
                        {result.fractions.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-600">
                                {NO_DATA}: chưa nhập phân bố cỡ hạt.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {result.fractions.map((f, index) => <FractionItem key={index} fraction={f} />)}
                            </ul>
                        )}
                        <p className="text-xs text-slate-600">
                            Hạt nhỏ hơn {SETTLER_MIN_UM} µm không phù hợp với buồng lắng nên không tính hiệu suất, chỉ gợi ý thiết bị khác.
                        </p>
                    </div>
                )}
                {tab === 'duct' && (
                    <dl className="grid grid-cols-2 gap-2">
                        <Metric label="Lưu lượng khí sạch Qs" value={r.qsM3H} unit="m³/h" digits={0} />
                        <Metric label="Đường kính ống d0" value={r.d0M} unit="m" digits={3} />
                        <Metric label="Vận tốc trong ống" value={r.vtMS} unit="m/s" />
                        <Metric label="Tổn thất áp suất hệ thống" value={r.dpSystemPa} unit="Pa" digits={1} />
                        <Metric label="Công suất quạt" value={r.fanPowerKw} unit="kW" />
                    </dl>
                )}
            </div>

            <button
                type="button"
                onClick={onShowMotion}
                className={`w-full rounded-xl border border-blue-700 bg-white px-5 py-3 font-semibold text-blue-800 hover:bg-blue-50 ${focusRing}`}
            >
                ▶ Xem mô phỏng chuyển động hạt
            </button>
        </div>
    );
}

/* ===== Công thức ===== */

/** Công thức tóm tắt, khớp với dust-chamber-backend/src/modules/calculations/design-calculation.ts */
const FORMULAS = [
    { name: 'Vận tốc khí trong buồng', formula: 'u = Q / (B·H)' },
    { name: 'Vận tốc lắng (Stokes)', formula: 'v_ts = g·d²·(ρb − ρk) / (18·μ)' },
    { name: 'Cỡ hạt nhỏ nhất lắng 100 %', formula: 'd_min = √[18·μ·Q / ((ρb − ρk)·g·B·L)]' },
    { name: 'Hiệu suất của một dải hạt', formula: 'η = min(1, v_ts·B·L / Q)' },
    { name: 'Thời gian rơi và thời gian lưu', formula: 'τ₁ = H / v_ts ;  τ₂ = L / u' },
    { name: 'Công suất quạt (kW)', formula: 'N = Qs·ΔP / (3600·1000·η_quạt)' },
];

function FormulaGuide() {
    return (
        <details className={`${card} p-4`}>
            <summary className={`cursor-pointer text-sm font-bold text-slate-900 ${focusRing}`}>Công thức đang dùng</summary>
            <dl className="mt-3 space-y-3">
                {FORMULAS.map((item) => (
                    <div key={item.name}>
                        <dt className="text-xs text-slate-600">{item.name}</dt>
                        <dd className="mt-1 rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm break-words text-slate-900">{item.formula}</dd>
                    </div>
                ))}
            </dl>
            <p className="mt-3 text-xs text-slate-600">Trong công thức, Q và Qs đổi sang m³/s (trừ công thức công suất quạt dùng m³/h), d tính bằng m; ρk, μ là khối lượng riêng và độ nhớt của khí.</p>
        </details>
    );
}

/* ===== Trang tính toán ===== */

export default function CalculationPage() {
    const [searchParams] = useSearchParams();
    const editId = searchParams.get('editId');
    const viewId = searchParams.get('viewId');
    const viewOnly = Boolean(viewId) && !editId;
    const savedId = editId ?? viewId;
    const [loadingSaved, setLoadingSaved] = useState(Boolean(savedId));
    const [motionOpen, setMotionOpen] = useState(false);
    const [showExampleConfirm, setShowExampleConfirm] = useState(false);
    const [values, setValues] = useState<CalculationFormValues>(initialValues);
    const [touched, setTouched] = useState<Partial<Record<NumericField, boolean>>>({});
    const [submitted, setSubmitted] = useState(false);
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [result, setResult] = useState<CalculationApiResponse | null>(null);
    const [comparison, setComparison] = useState<CalculationComparisonResponse | null>(null);
    const [comparisonError, setComparisonError] = useState('');
    const originalPayload = useRef<CalculationPayload | null>(null);
    const [requestError, setRequestError] = useState('');
    const [loginRequired, setLoginRequired] = useState(false);
    const [nextFractionId, setNextFractionId] = useState(2);
    const errors = validateCalculation(values);
    const fractionTotal = values.particleFractions.reduce(
        (total, fraction) => total + (Number(fraction.weightPercent) || 0),
        0,
    );
    const fractionsOptionalAndEmpty = values.mode === 'DESIGN' && values.particleFractions.every(isBlankFraction);

    const closeMotion = useCallback(() => setMotionOpen(false), []);
    const clearResult = () => {
        setResult(null);
        setComparison(null);
        setComparisonError('');
        setMotionOpen(false);
    };

    useEffect(() => {
        if (!savedId) return;
        let cancelled = false;
        const accessToken = sessionStorage.getItem('accessToken');
        const request = accessToken
            ? fetchSavedCalculation(savedId, accessToken)
            : Promise.reject(new CalculationApiError('Bạn cần đăng nhập để xem phương án.', 401));
        request
            .then((saved) => {
                if (cancelled) return;
                setValues(saved);
                originalPayload.current = toCalculationPayload(saved);
                setNextFractionId(saved.particleFractions.length + 1);
            })
            .catch((error: unknown) => {
                if (cancelled) return;
                setRequestError(error instanceof CalculationApiError ? error.message : 'Không thể lấy thông số cũ.');
                setLoginRequired(error instanceof CalculationApiError && error.status === 401);
            })
            .finally(() => { if (!cancelled) setLoadingSaved(false); });
        return () => { cancelled = true; };
    }, [savedId]);

    const changeField = (key: NumericField, value: string) => {
        setValues((current) => ({ ...current, [key]: value }));
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const changeMode = (mode: DesignMode) => {
        setValues((current) => ({ ...current, mode }));
        setTouched({});
        setSubmitted(false);
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const changeFraction = (id: number, field: 'diameterFromMicron' | 'diameterMicron' | 'weightPercent', value: string) => {
        setValues((current) => ({
            ...current,
            particleFractions: current.particleFractions.map((fraction) =>
                fraction.id === id ? { ...fraction, [field]: value } : fraction,
            ),
        }));
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const toggleOpenEnded = (id: number, openEnded: boolean) => {
        setValues((current) => ({
            ...current,
            particleFractions: current.particleFractions.map((fraction) =>
                fraction.id === id ? { ...fraction, openEnded, diameterMicron: openEnded ? '' : fraction.diameterMicron } : fraction,
            ),
        }));
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const addFraction = () => {
        const id = nextFractionId;
        setNextFractionId((current) => current + 1);
        setValues((current) => {
            const previousUpper = current.particleFractions.at(-1)?.diameterMicron ?? '';
            return {
                ...current,
                particleFractions: [
                    ...current.particleFractions,
                    { id, diameterFromMicron: previousUpper, diameterMicron: '', openEnded: false, weightPercent: '' },
                ],
            };
        });
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const removeFraction = (id: number) => {
        setValues((current) => ({
            ...current,
            particleFractions: current.particleFractions.filter((fraction) => fraction.id !== id),
        }));
        clearResult();
        setRequestError('');
        setLoginRequired(false);
    };

    const getToken = () => {
        const accessToken = sessionStorage.getItem('accessToken');
        if (!accessToken) {
            setRequestError('Bạn cần đăng nhập để gửi yêu cầu tính toán.');
            setLoginRequired(true);
        }
        return accessToken;
    };

    const handleError = (error: unknown) => {
        if (error instanceof CalculationApiError) {
            setRequestError(error.message);
            setLoginRequired(error.status === 401);
        } else {
            setRequestError('Đã xảy ra lỗi khi tính toán. Vui lòng thử lại.');
        }
    };

    const handleSave = async () => {
        if (viewOnly) return;
        setSubmitted(true);
        // Bắt lỗi bắt buộc nhập Tên dự án
        if (!values.name.trim()) return;
        if (Object.keys(errors).length > 0) return;

        const accessToken = getToken();
        if (!accessToken) return;

        setSaving(true);
        setRequestError('');
        try {
            const savedResult = editId
                ? await submitCalculation(toUpdatePayload(values), accessToken, true, editId)
                : await submitCalculation(toCalculationPayload(values), accessToken, true);
            setResult(savedResult);
            if (editId) originalPayload.current = toCalculationPayload(values);
        } catch (error) {
            handleError(error);
        } finally {
            setSaving(false);
        }
    };

    const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);
        clearResult();
        setRequestError('');
        setLoginRequired(false);

        // Bắt lỗi bắt buộc nhập Tên dự án, rồi đưa con trỏ tới ô sai đầu tiên
        if (!values.name.trim() || Object.keys(errors).length > 0) {
            if (advancedFields.some(({ key }) => errors[key])) setAdvancedOpen(true);
            const form = event.currentTarget;
            requestAnimationFrame(() => {
                const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]');
                invalid?.focus();
                if (!invalid) document.getElementById('fractions')?.scrollIntoView({ block: 'start' });
            });
            return;
        }

        const accessToken = getToken();
        if (!accessToken) return;

        setLoading(true);
        // Màn hình hẹp: kết quả nằm dưới form nên cuộn tới đó
        if (!window.matchMedia('(min-width: 1024px)').matches) {
            document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
        }
        try {
            const payload = toCalculationPayload(values);
            const previewResult = await submitCalculation(payload, accessToken, false);
            setResult(previewResult);
            const hasChangedCalculationInputs = originalPayload.current
                && JSON.stringify(originalPayload.current) !== JSON.stringify(payload);
            const shouldCompare = viewOnly ? hasChangedCalculationInputs : Boolean(editId);
            if (shouldCompare && originalPayload.current) {
                try {
                    setComparison(await compareCalculations(originalPayload.current, payload, accessToken));
                } catch (error) {
                    setComparisonError(error instanceof CalculationApiError
                        ? error.message
                        : 'Unable to compare with the original calculation.');
                }
            }
        } catch (error) {
            handleError(error);
        } finally {
            setLoading(false);
        }
    };

    const fillExample = () => {
        const hasInput = gasFields.concat(targetField, dimensionFields).some(({ key }) => values[key].trim())
            || !values.particleFractions.every(isBlankFraction);
        if (hasInput) {
            setShowExampleConfirm(true);
            return;
        }
        applyExampleValues();
    };

    const applyExampleValues = () => {
        setValues(exampleValues);
        setNextFractionId(5);
        setTouched({});
        setSubmitted(false);
        clearResult();
        setRequestError('');
        setLoginRequired(false);
        setShowExampleConfirm(false);
    };

    const renderField = ({ key, label, symbol, unit, hint }: FieldConfig) => {
        const error = (submitted || touched[key]) ? errors[key] : undefined;
        const required = isRequired(key, values.mode);
        return (
            <div key={key} className="min-w-0">
                <label htmlFor={key} className="mb-1.5 block text-sm font-semibold text-slate-800">
                    {label}
                    {symbol && <span className="ml-1 font-medium text-slate-600">({symbol})</span>}
                    {required && <span className="ml-1 text-rose-700" aria-hidden="true">*</span>}
                </label>
                <div className="relative">
                    <input
                        id={key}
                        name={key}
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={values[key]}
                        onChange={(event) => changeField(key, event.target.value)}
                        onBlur={() => setTouched((current) => ({ ...current, [key]: true }))}
                        onWheel={(event) => event.currentTarget.blur()}
                        aria-invalid={Boolean(error)}
                        aria-required={required}
                        aria-describedby={error ? `${key}-error` : hint ? `${key}-hint` : undefined}
                        className={`${inputClass(Boolean(error))} ${unit ? 'pr-20' : ''}`}
                    />
                    {unit && (
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-600">{unit}</span>
                    )}
                </div>
                {error ? (
                    <p id={`${key}-error`} className="mt-1 text-sm text-rose-700" role="alert">{error}</p>
                ) : hint ? (
                    <p id={`${key}-hint`} className="mt-1 text-xs text-slate-600">{hint}</p>
                ) : null}
            </div>
        );
    };

    // Trạng thái hoàn thành của từng bước (chỉ để hiển thị)
    const isDesign = values.mode === 'DESIGN';
    const chamberKeys = (isDesign ? [targetField, ...dimensionFields] : dimensionFields).map((f) => f.key);
    const steps = [
        { id: 'project', title: 'Dự án', done: Boolean(values.name.trim()) },
        { id: 'gas', title: 'Khí và bụi', done: gasFields.every(({ key }) => !errors[key]) },
        { id: 'fractions', title: 'Cỡ hạt', done: !fractionsOptionalAndEmpty && !errors.fractions && !errors.fractionRows },
        { id: 'chamber', title: 'Buồng lắng', done: chamberKeys.every((key) => !errors[key]) },
    ];
    const nameError = submitted && !values.name.trim();
    const hasErrors = submitted && (nameError || Object.keys(errors).length > 0);
    const totalOk = Math.abs(fractionTotal - 100) <= 0.01;

    return (
        <main className="mx-auto max-w-7xl space-y-5 text-left">
            <header className={`${card} border-t-4 border-t-blue-700 p-5 sm:p-6`}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-blue-800">Buồng lắng bụi</p>
                        <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
                            {viewOnly ? `Xem chi tiết phương án #${viewId}` : editId ? `Sửa phương án #${editId}` : 'Tính toán thiết kế'}
                        </h1>
                        <p className="mt-1 max-w-2xl text-sm text-slate-600">
                            {viewOnly
                                ? 'Bạn có thể thay đổi thông số và tính thử. Kết quả ở chế độ xem chi tiết sẽ không được lưu vào lịch sử.'
                                : <>Làm lần lượt 4 bước, bấm “Tính toán” để xem trước, rồi lưu khi đã ưng ý. Ô có dấu <span className="font-bold text-rose-700">*</span> là bắt buộc.</>}
                        </p>
                    </div>
                    {!editId && !viewOnly && (
                        <button
                            type="button"
                            onClick={fillExample}
                            disabled={loading || saving}
                            className={`rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60 ${focusRing}`}
                        >
                            Điền số liệu ví dụ
                        </button>
                    )}
                </div>
                <nav aria-label="Các bước nhập liệu" className="mt-4">
                    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {steps.map((step, index) => (
                            <li key={step.id}>
                                <a
                                    href={`#${step.id}`}
                                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${step.done ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-700'} ${focusRing}`}
                                >
                                    <span aria-hidden="true">{step.done ? '✓' : index + 1}</span>
                                    {step.title}
                                    <span className="sr-only">{step.done ? '(đã xong)' : '(chưa xong)'}</span>
                                </a>
                            </li>
                        ))}
                    </ol>
                </nav>
            </header>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)] lg:items-start">
                <form onSubmit={handleSubmit} noValidate className="min-w-0">
                    <fieldset disabled={loading || loadingSaved || saving} className="min-w-0 space-y-5 disabled:opacity-70">
                        {loadingSaved && <p role="status" className="text-sm text-slate-700">Đang tải phương án đã lưu...</p>}

                        <FormSection id="project" step={1} done={steps[0].done} title="Dự án và chế độ tính" description="Đặt tên để dễ tìm lại trong lịch sử.">
                            <label htmlFor="project_name" className="mb-1.5 block text-sm font-semibold text-slate-800">
                                Tên dự án thiết kế <span className="text-rose-700" aria-hidden="true">*</span>
                            </label>
                            <input
                                id="project_name"
                                type="text"
                                value={values.name}
                                onChange={(event) => setValues(current => ({ ...current, name: event.target.value }))}
                                aria-invalid={nameError}
                                aria-required="true"
                                className={inputClass(nameError)}
                                placeholder="Ví dụ: Buồng lắng khói lò hơi số 1"
                            />
                            {nameError && <p className="mt-1 text-sm text-rose-700" role="alert">Vui lòng nhập tên dự án để tiện lưu trữ.</p>}

                            <div role="radiogroup" aria-label="Chế độ tính toán" className="mt-4 grid gap-3 sm:grid-cols-2">
                                {([
                                    { mode: 'CHECK', title: 'Kiểm tra', question: 'Buồng này lọc được đến đâu?', description: 'Đã biết đủ chiều dài, chiều rộng, chiều cao.' },
                                    { mode: 'DESIGN', title: 'Thiết kế', question: 'Buồng cần to bao nhiêu?', description: 'Đã biết cỡ hạt mục tiêu và 1–2 kích thước.' },
                                ] as const).map((option) => (
                                    <label key={option.mode} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-4 ${values.mode === option.mode ? 'border-blue-700 bg-blue-50' : 'border-slate-200 hover:border-slate-400'}`}>
                                        <input
                                            type="radio"
                                            name="mode"
                                            value={option.mode}
                                            checked={values.mode === option.mode}
                                            onChange={() => changeMode(option.mode)}
                                            className="mt-1 h-4 w-4 accent-blue-700"
                                        />
                                        <span>
                                            <strong className="block text-slate-900">{option.title}</strong>
                                            <span className="block text-sm text-slate-800">{option.question}</span>
                                            <span className="block text-xs text-slate-600">{option.description}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </FormSection>

                        <FormSection id="gas" step={2} done={steps[1].done} title="Khí và bụi đầu vào"
                            description={isDesign ? 'Ở chế độ thiết kế, nồng độ bụi có thể bỏ trống (khi đó không tính lượng bụi, ống và quạt).' : 'Lấy các số liệu này từ đề bài hoặc kết quả đo.'}>
                            <div className="grid gap-4 sm:grid-cols-2">{gasFields.map(renderField)}</div>
                        </FormSection>

                        <FormSection
                            id="fractions"
                            step={3}
                            done={steps[2].done}
                            title="Phân bố cỡ hạt"
                            description={isDesign ? 'Không bắt buộc ở chế độ thiết kế.' : 'Mỗi dòng là một dải cỡ hạt; tổng tỷ lệ phải bằng 100 %.'}
                            aside={fractionsOptionalAndEmpty ? (
                                <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">Không bắt buộc</span>
                            ) : (
                                <span className={`rounded-full px-3 py-1 text-sm font-semibold tabular-nums ${totalOk ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
                                    {totalOk ? '✓ ' : ''}Tổng: {fractionTotal.toLocaleString('vi-VN')} %
                                </span>
                            )}
                        >
                            <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                                <div className={`h-full transition-all ${totalOk ? 'bg-emerald-700' : fractionTotal > 100 ? 'bg-rose-600' : 'bg-amber-600'}`} style={{ width: `${Math.min(100, Math.max(0, fractionTotal))}%` }} />
                            </div>
                            <p className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                                <strong>Mẹo:</strong> dải nằm hoàn toàn dưới {SETTLER_MIN_UM} µm không tính trong buồng lắng. Dải vắt qua mốc {SETTLER_MIN_UM} µm cần tách làm hai. Cận dưới để trống sẽ nối tiếp dải trước.
                            </p>

                            <ol className="space-y-3">
                                {values.particleFractions.map((fraction, index) => {
                                    const rowErrors = submitted ? errors.fractionRows?.[fraction.id] : undefined;
                                    const columns = [
                                        { field: 'diameterFromMicron', suffix: 'from', label: 'Từ (µm)', placeholder: index === 0 ? '0' : 'Nối dải trước', disabled: false },
                                        { field: 'diameterMicron', suffix: 'to', label: 'Đến (µm)', placeholder: fraction.openEnded ? 'Không giới hạn' : '', disabled: fraction.openEnded },
                                        { field: 'weightPercent', suffix: 'weight', label: 'Khối lượng (%)', placeholder: '', disabled: false },
                                    ] as const;
                                    return (
                                        <li key={fraction.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                                            <div className="mb-2 flex items-center justify-between gap-3">
                                                <h3 className="text-sm font-bold text-slate-800">Dải hạt {index + 1}</h3>
                                                <button
                                                    type="button"
                                                    onClick={() => removeFraction(fraction.id)}
                                                    className={`rounded-lg px-2 py-1 text-sm font-medium text-rose-700 hover:bg-rose-100 ${focusRing}`}
                                                    aria-label={`Xóa dải hạt ${index + 1}`}
                                                >
                                                    ✕ Xóa
                                                </button>
                                            </div>
                                            <div className="grid gap-3 sm:grid-cols-3">
                                                {columns.map((column) => {
                                                    const id = `fraction-${fraction.id}-${column.suffix}`;
                                                    const error = rowErrors?.[column.field];
                                                    return (
                                                        <div key={column.field}>
                                                            <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-700">{column.label}</label>
                                                            <input
                                                                id={id}
                                                                type="number"
                                                                min="0"
                                                                max={column.field === 'weightPercent' ? '100' : undefined}
                                                                step="any"
                                                                inputMode="decimal"
                                                                value={fraction[column.field]}
                                                                disabled={column.disabled}
                                                                onChange={(event) => changeFraction(fraction.id, column.field, event.target.value)}
                                                                onWheel={(event) => event.currentTarget.blur()}
                                                                aria-invalid={Boolean(error)}
                                                                aria-describedby={error ? `${id}-error` : undefined}
                                                                className={inputClass(Boolean(error))}
                                                                placeholder={column.placeholder}
                                                            />
                                                            {error && <p id={`${id}-error`} className="mt-1 text-xs text-rose-700" role="alert">{error}</p>}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                                                <input
                                                    type="checkbox"
                                                    checked={fraction.openEnded}
                                                    onChange={(event) => toggleOpenEnded(fraction.id, event.target.checked)}
                                                    className="h-4 w-4 accent-blue-700"
                                                />
                                                Không giới hạn trên (ví dụ: &gt; 60 µm)
                                            </label>
                                        </li>
                                    );
                                })}
                            </ol>

                            {submitted && errors.fractions && <p className="mt-3 text-sm text-rose-700" role="alert">{errors.fractions}</p>}
                            <button
                                type="button"
                                onClick={addFraction}
                                className={`mt-3 w-full rounded-xl border-2 border-dashed border-blue-300 px-4 py-2.5 text-sm font-semibold text-blue-800 hover:border-blue-700 hover:bg-blue-50 ${focusRing}`}
                            >
                                + Thêm dải hạt
                            </button>
                        </FormSection>

                        <FormSection id="chamber" step={4} done={steps[3].done} title="Buồng lắng"
                            description={isDesign ? 'Nhập cỡ hạt mục tiêu và ít nhất một, nhiều nhất hai kích thước đã biết.' : 'Nhập đủ ba kích thước của buồng.'}>
                            {isDesign && <div className="mb-4 sm:max-w-xs">{renderField(targetField)}</div>}
                            <div className="grid gap-4 sm:grid-cols-3">{dimensionFields.map(renderField)}</div>
                        </FormSection>

                        <section className={`${card} p-5 sm:p-6`}>
                            <button
                                type="button"
                                aria-expanded={advancedOpen}
                                aria-controls="advanced-fields"
                                onClick={() => setAdvancedOpen((open) => !open)}
                                className={`flex w-full items-center justify-between gap-3 text-left ${focusRing}`}
                            >
                                <span>
                                    <span className="block text-lg font-bold text-slate-900">Thông số khác (Chỉnh sửa nếu có thay đổi)</span>
                                    <span className="block text-sm text-slate-600">Đã có giá trị mặc định theo tài liệu thiết kế.</span>
                                </span>
                                <span className="shrink-0 text-sm font-semibold text-blue-800">{advancedOpen ? 'Thu gọn ▲' : 'Mở ▼'}</span>
                            </button>
                            {advancedOpen && <div id="advanced-fields" className="mt-4 grid gap-4 sm:grid-cols-2">{advancedFields.map(renderField)}</div>}
                        </section>

                        <div className={`${card} sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4`}>
                            {hasErrors ? (
                                <p className="min-w-40 flex-1 text-sm font-medium text-rose-700" role="alert">Còn ô chưa hợp lệ. Hãy sửa các ô viền đỏ.</p>
                            ) : (
                                <p className="min-w-40 flex-1 text-sm text-slate-600">
                                    Đã xong {steps.filter((step) => step.done).length}/{steps.length} bước
                                </p>
                            )}
                            <button
                                type="submit"
                                disabled={loading}
                                className={`rounded-xl bg-blue-700 px-8 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60 ${focusRing}`}
                            >
                                {loading ? 'Đang tính toán...' : 'Tính toán'}
                            </button>
                        </div>
                    </fieldset>
                </form>

                <aside id="results" className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
                    <section aria-labelledby="result-title" aria-live="polite" className={`${card} p-4 sm:p-5`}>
                        <h2 id="result-title" className="text-lg font-bold text-slate-900">Kết quả</h2>

                        {requestError && !loading && (
                            <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
                                <p>{requestError}</p>
                                {loginRequired && <Link className="mt-2 inline-block font-semibold underline" to="/login">Đến trang đăng nhập</Link>}
                            </div>
                        )}

                        {loading ? (
                            <div role="status" className="mt-4 p-8 text-center">
                                <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" aria-hidden="true" />
                                <p className="mt-4 font-medium text-slate-700">Đang tính toán...</p>
                            </div>
                        ) : result ? (
                            <ResultsPanel
                                result={result}
                                editId={editId}
                                viewOnly={viewOnly}
                                showComparison={Boolean(editId || viewOnly)}
                                saving={saving}
                                comparison={comparison}
                                comparisonError={comparisonError}
                                onSave={handleSave}
                                onShowMotion={() => setMotionOpen(true)}
                            />
                        ) : !requestError && (
                            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
                                <p className="font-semibold text-slate-800">Chưa có kết quả</p>
                                <p className="mt-1 text-sm text-slate-600">
                                    Điền thông số rồi bấm “Tính toán”.{!editId && !viewOnly && ' Mới dùng lần đầu? Thử “Điền số liệu ví dụ”.'}
                                </p>
                            </div>
                        )}
                    </section>
                    <FormulaGuide />
                </aside>
            </div>
            {showExampleConfirm && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setShowExampleConfirm(false);
                    }}
                >
                    <section
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="example-confirm-title"
                        aria-describedby="example-confirm-description"
                        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
                    >
                        <div className="flex items-start gap-4">
                            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
                                <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.8">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M10.3 3.9 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3l-7.5-13.1a2 2 0 0 0-3.4 0Z" />
                                </svg>
                            </span>
                            <div>
                                <h2 id="example-confirm-title" className="text-lg font-bold text-slate-900">Thay dữ liệu hiện tại?</h2>
                                <p id="example-confirm-description" className="mt-2 text-sm leading-6 text-slate-600">
                                    Các thông số bạn đã nhập sẽ được thay bằng bộ dữ liệu ví dụ. Bạn có muốn tiếp tục không?
                                </p>
                            </div>
                        </div>
                        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={() => setShowExampleConfirm(false)}
                                className={`rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focusRing}`}
                            >
                                Giữ dữ liệu hiện tại
                            </button>
                            <button
                                type="button"
                                autoFocus
                                onClick={applyExampleValues}
                                className={`rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 ${focusRing}`}
                            >
                                Thay bằng dữ liệu mẫu
                            </button>
                        </div>
                    </section>
                </div>
            )}
            {result && motionOpen && <DustMotionModal result={result} onClose={closeMotion} />}
        </main>
    );
}
