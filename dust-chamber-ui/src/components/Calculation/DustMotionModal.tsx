import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NO_DATA, SETTLER_MIN_UM, type CalculationApiResponse, type FractionView } from './calculation';
import './DustMotionModal.css';

interface DustMotionModalProps {
    result: CalculationApiResponse;
    onClose: () => void;
}

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const fmt = (value: number | null | undefined, digits = 3) =>
    value == null || !Number.isFinite(value)
        ? NO_DATA
        : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(value);

/* Hình học trong hệ tọa độ SVG (viewBox 860 × 380).
 * Ống vào (thẳng) → đoạn loe → buồng lắng (hộp chữ nhật) → đoạn thu hẹp → ống ra (thẳng). */
const X0 = 176;
const X1 = 686;
const Y_TOP = 96;
const Y_BOTTOM = 316;
const DUCT_TOP = 170;
const DUCT_BOTTOM = 242;
const INLET_X = 44;
const CONE_IN_START = 108;
const CONE_OUT_END = 754;
const OUTLET_X = 820;

const CH = Y_BOTTOM - Y_TOP;
const CENTER_Y = (Y_TOP + Y_BOTTOM) / 2;
const W = X1 - X0;
/** Tiết diện ống so với tiết diện buồng (cùng chiều rộng B nên chỉ còn tỷ lệ chiều cao) */
const A_DUCT = (DUCT_BOTTOM - DUCT_TOP) / CH;

/** Thời gian (s) để dòng khí đi hết chiều dài buồng trong hoạt hình */
const TRAVERSE_S = 7;
/** Hạt đã lắng nằm yên ở đáy thêm một lúc rồi hoạt hình lặp lại */
const HOLD_S = 0.8;

type Outcome = 'captured' | 'escaped' | 'other';
type Pt = { x: number; y: number };

interface Track {
    key: string;
    fractionIndex: number;
    outcome: Outcome;
    radius: number;
    pts: Pt[];
    keyTimes: number[];
    keyPoints: number[];
    duration: number;
    end: Pt;
}

const OUTCOME_COLOR: Record<Outcome, string> = {
    captured: 'var(--dm-captured)',
    escaped: 'var(--dm-escaped)',
    other: 'var(--dm-other)',
};

/** Hình dạng khác nhau theo kết cục để không phải phân biệt chỉ bằng màu: tròn đặc, vòng rỗng, hình vuông */
function Particle({ outcome, radius, x = 0, y = 0, children }: { outcome: Outcome; radius: number; x?: number; y?: number; children?: ReactNode }) {
    const color = OUTCOME_COLOR[outcome];
    if (outcome === 'other') {
        return <rect x={x - radius} y={y - radius} width={radius * 2} height={radius * 2} rx="1" fill={color}>{children}</rect>;
    }
    return (
        <circle cx={x} cy={y} r={radius} fill={outcome === 'captured' ? color : '#fff'} stroke={color} strokeWidth="2">
            {children}
        </circle>
    );
}

function LegendMark({ outcome, label }: { outcome: Outcome; label: string }) {
    return (
        <span className="inline-flex items-center gap-2">
            <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><Particle outcome={outcome} radius={5} /></svg>
            {label}
        </span>
    );
}

/** Tiết diện dòng khí tại x, so với chiều cao buồng (1 = bằng buồng) */
function aperture(x: number) {
    if (x <= CONE_IN_START) return A_DUCT;
    if (x < X0) return A_DUCT + (1 - A_DUCT) * ((x - CONE_IN_START) / (X0 - CONE_IN_START));
    if (x <= X1) return 1;
    if (x < CONE_OUT_END) return 1 - (1 - A_DUCT) * ((x - X1) / (CONE_OUT_END - X1));
    return A_DUCT;
}

/** Cao độ SVG của đường dòng khí s (0 = sát đáy, 1 = sát nóc): giãn ra ở đoạn loe, co lại ở đoạn thu hẹp */
const streamY = (s: number, x: number) => Y_BOTTOM - (0.5 + (s - 0.5) * aperture(x)) * CH;

const pathD = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

/**
 * Độ hạ cao (tính theo H) của hạt sau khi đi được nx = x/L trong buồng.
 * Hạt vào buồng với vận tốc rơi bằng 0 rồi tăng dần đến vận tốc lắng Stokes nên quỹ đạo cong dần:
 * vy ∝ 1 − e^(−nx/λ). Hệ số D/F(nEnd) chuẩn hóa để điểm cuối trùng với kết quả theo hiệu suất η.
 */
function fallAt(nx: number, depth: number, nEnd: number, lambda: number) {
    if (depth <= 0 || nEnd <= 0) return 0;
    const F = (x: number) => x - lambda * (1 - Math.exp(-x / lambda));
    return (depth * F(Math.min(nx, nEnd))) / F(nEnd);
}

/**
 * Hạt đi theo đường dòng s (phân bố đều theo tiết diện ống nên h0 = s trong buồng), η = hiệu suất của dải (B14):
 * - s ≤ η: chạm đáy tại x/L = s/η (bị giữ lại);
 * - s > η: ra khỏi buồng ở độ cao s − η rồi theo đoạn thu hẹp vào ống ra (thoát);
 * - η = null (dải < 40 µm, không tính trong buồng lắng): chỉ trôi theo dòng khí.
 */
function planMotion(s: number, eta: number | null) {
    if (eta === null) return { outcome: 'other' as Outcome, nEnd: 1, drop: () => 0 };
    if (eta > 0 && s <= eta + 1e-9) {
        const nEnd = Math.min(1, s / eta);
        return { outcome: 'captured' as Outcome, nEnd, drop: (nx: number) => fallAt(nx, s, nEnd, 0.35 * nEnd) };
    }
    return { outcome: 'escaped' as Outcome, nEnd: 1, drop: (nx: number) => fallAt(nx, eta, 1, 0.25) };
}

function sampleMotion(s: number, eta: number | null, radius: number) {
    const plan = planMotion(s, eta);
    const xEnd = plan.outcome === 'captured' ? X0 + plan.nEnd * W : OUTLET_X;
    const xs = new Set<number>();
    const N = 80;
    for (let i = 0; i <= N; i++) xs.add(INLET_X + ((xEnd - INLET_X) * i) / N);
    [CONE_IN_START, X0, X1, CONE_OUT_END].forEach((x) => { if (x < xEnd) xs.add(x); });

    const pts: Pt[] = [];
    const times: number[] = [];
    let t = 0;
    [...xs].sort((a, b) => a - b).forEach((x, i, all) => {
        const a = aperture(x);
        const nx = Math.min(1, Math.max(0, (x - X0) / W));
        const h = 0.5 + (s - plan.drop(nx) - 0.5) * a;
        const half = (a * CH) / 2 - radius - 1.5;
        const y = Math.min(CENTER_Y + half, Math.max(CENTER_Y - half, Y_BOTTOM - h * CH));
        if (i > 0) {
            // Liên tục khối lượng: vận tốc ∝ 1/tiết diện nên thời gian đi một đoạn dx ∝ tiết diện
            t += (TRAVERSE_S / W) * ((a + aperture(all[i - 1])) / 2) * (x - all[i - 1]);
        }
        pts.push({ x, y });
        times.push(t);
    });

    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = times[times.length - 1];
    return {
        outcome: plan.outcome,
        pts,
        duration: total,
        keyTimes: times.map((v) => v / total),
        keyPoints: cum.map((v) => v / cum[cum.length - 1]),
        end: pts[pts.length - 1],
    };
}


function radiusFor(dUm: number) {
    return Math.min(8, Math.max(3.5, 2.2 + 2.2 * Math.log10(Math.max(dUm, 1))));
}

function buildTracks(fractions: FractionView[], focus: number | 'all'): Track[] {
    const heights = focus === 'all' ? [1 / 6, 3 / 6, 5 / 6] : [1 / 12, 3 / 12, 5 / 12, 7 / 12, 9 / 12, 11 / 12];
    const tracks: Track[] = [];
    fractions.forEach((fraction, fractionIndex) => {
        if (focus !== 'all' && focus !== fractionIndex) return;
        const eta = fraction.efficiencyPercent == null ? null : Math.min(1, Math.max(0, fraction.efficiencyPercent / 100));
        const radius = radiusFor(fraction.dRepUm);
        heights.forEach((s, k) => {
            tracks.push({ key: `${fractionIndex}-${k}`, fractionIndex, radius, ...sampleMotion(s, eta, radius) });
        });
    });
    return tracks;
}

function rangeLabel(fraction: FractionView) {
    return fraction.dToUm == null
        ? `> ${numberFormat.format(fraction.dFromUm)} µm`
        : `${numberFormat.format(fraction.dFromUm)}–${numberFormat.format(fraction.dToUm)} µm`;
}

const REGIME: Record<FractionView['regime'], { text: string; badge: string }> = {
    FULL: { text: '✓ Giữ hoàn toàn', badge: 'bg-emerald-100 text-emerald-900' },
    PARTIAL: { text: '◐ Giữ một phần', badge: 'bg-amber-100 text-amber-900' },
    OTHER_DEVICE: { text: '↗ Dùng thiết bị khác', badge: 'bg-slate-200 text-slate-800' },
};

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const chip = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-500 bg-white text-slate-800 hover:bg-blue-50'} ${focusRing}`;

export default function DustMotionModal({ result, onClose }: DustMotionModalProps) {
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const [reducedMotion, setReducedMotion] = useState(
        () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    const [focus, setFocus] = useState<number | 'all'>('all');
    const [paused, setPaused] = useState(false);
    const svgRef = useRef<SVGSVGElement>(null);

    // Tạm dừng hạt (SMIL); đường dòng khí dừng bằng class CSS
    useEffect(() => {
        if (paused) svgRef.current?.pauseAnimations();
        else svgRef.current?.unpauseAnimations();
    }, [paused, focus]);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const updateMotionPreference = () => setReducedMotion(mediaQuery.matches);
        const previousOverflow = document.body.style.overflow;

        document.body.style.overflow = 'hidden';
        closeButtonRef.current?.focus();
        mediaQuery.addEventListener('change', updateMotionPreference);

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            mediaQuery.removeEventListener('change', updateMotionPreference);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [onClose]);

    const r = result.result;
    const fractions = result.fractions;
    const tracks = useMemo(() => buildTracks(fractions, focus), [fractions, focus]);

    // Tốc độ dòng khí vẽ theo u = Q/(B·H) trong kết quả (không dùng vận tốc người dùng nhập vì ở DESIGN có thể bị tính lại)
    const gasSpeed = Math.max(0, r.uMS);
    const gasDuration = Math.min(10, Math.max(3, 5 / Math.sqrt(Math.max(gasSpeed, 0.25))));

    // Quỹ đạo giới hạn: hạt d_limit đi theo đường dòng sát nóc, chạm đáy tại x/L = τ1/τ2 (B4, B5); mỗi đơn vị x/L hạt hạ 1/ratio chiều cao
    const ratio = r.tau2S > 0 ? r.tau1S / r.tau2S : 1;
    const limit = useMemo(() => sampleMotion(1, ratio > 0 ? 1 / ratio : 0, 5), [ratio]);
    const limitLanded = ratio <= 1;

    const otherDeviceCount = fractions.filter((f) => f.regime === 'OTHER_DEVICE').length;

    return (
        <div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-3 text-left backdrop-blur-sm sm:p-6"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                aria-labelledby="dust-motion-title"
                aria-modal="true"
                className="dust-modal my-auto w-full max-w-5xl overflow-hidden rounded-2xl bg-gray-100 shadow-2xl"
                role="dialog"
            >
                <header className="flex items-start justify-between gap-4 border-t-4 border-t-blue-700 bg-white px-5 py-4 sm:px-6">
                    <div>
                        <p className="text-sm font-semibold text-blue-800">Buồng lắng bụi</p>
                        <h2 id="dust-motion-title" className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">Mô phỏng chuyển động hạt</h2>
                        <p className="mt-1 text-sm text-slate-600">
                            {result.projectId != null ? `Phương án #${result.projectId}` : 'Kết quả xem trước'} · Chế độ {result.mode === 'CHECK' ? 'Kiểm tra' : 'Thiết kế'}
                        </p>
                    </div>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Đóng mô phỏng"
                        className={`shrink-0 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 ${focusRing}`}
                    >
                        ✕ Đóng
                    </button>
                </header>

                <div className="space-y-4 p-3 sm:p-5">
                    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        {([
                            ['Cao H', r.hM, 'm', 3],
                            ['Dài L', r.lM, 'm', 3],
                            ['Rộng B', r.bM, 'm', 3],
                            ['Vận tốc khí u', r.uMS, 'm/s', 3],
                            [`Vận tốc lắng hạt ${fmt(r.dLimitUm, 1)} µm`, r.vtsLimitMS, 'm/s', 4],
                            ['Hiệu suất tổng', r.etaTotalPercent, '%', 2],
                        ] as const).map(([label, value, unit, digits]) => (
                            <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
                                <dt className="text-xs font-medium text-slate-600">{label}</dt>
                                <dd className="mt-1">
                                    {value == null ? (
                                        <span className="text-sm italic text-slate-600">{NO_DATA}</span>
                                    ) : (
                                        <>
                                            <span className="text-lg font-bold tabular-nums text-slate-900">{fmt(value, digits)}</span>
                                            <span className="ml-1 text-xs text-slate-600">{unit}</span>
                                        </>
                                    )}
                                </dd>
                            </div>
                        ))}
                    </dl>

                    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            {fractions.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chọn dải hạt để vẽ">
                                    <span className="text-sm font-semibold text-slate-800">Dải hạt:</span>
                                    {(['all', ...fractions.map((_, index) => index)] as const).map((option) => (
                                        <button key={option} type="button" aria-pressed={focus === option} onClick={() => setFocus(option)} className={chip(focus === option)}>
                                            {option === 'all' ? 'Tất cả' : rangeLabel(fractions[option])}
                                        </button>
                                    ))}
                                </div>
                            ) : <span />}
                            {!reducedMotion && (
                                <button type="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)} className={chip(false)}>
                                    {paused ? '▶ Tiếp tục' : '❚❚ Tạm dừng'}
                                </button>
                            )}
                        </div>

                        <div className="mt-3 overflow-x-auto">
                            <svg
                                ref={svgRef}
                                className={`dm-diagram ${paused ? 'dm-paused' : ''}`}
                                viewBox="0 0 860 380"
                                role="img"
                                aria-label="Mặt cắt dọc buồng lắng bụi: khí mang bụi vào ống bên trái, loe ra khi vào buồng; hạt được giữ rơi theo quỹ đạo cong xuống đáy, hạt không được giữ theo khí ra ống bên phải"
                            >
                                <defs>
                                    <marker id="gas-arrow" markerUnits="userSpaceOnUse" markerHeight="12" markerWidth="12" orient="auto" refX="6" refY="6">
                                        <path d="M0 1 L11 6 L0 11 z" fill="var(--dm-accent)" />
                                    </marker>
                                </defs>

                                <text className="dm-title" x="431" y="34" textAnchor="middle">Mặt cắt dọc · L = {fmt(r.lM)} m</text>
                                <text className="dm-flow-label" x="431" y="79" textAnchor="middle">Dòng khí ngang · u = {fmt(gasSpeed)} m/s</text>

                                {/* Kích thước H đặt ngoài ống khí vào để không chồng lên nhau */}
                                <path d={`M18 ${Y_TOP} H${X0 - 8} M18 ${Y_BOTTOM} H${X0 - 8} M32 ${Y_TOP} V${Y_BOTTOM} M26 104 l6 -8 l6 8 M26 308 l6 8 l6 -8`} fill="none" stroke="var(--dm-other)" strokeWidth="1.5" />
                                <text x="20" y="206" textAnchor="middle" transform="rotate(-90 20 206)">H = {fmt(r.hM)} m</text>

                                {/* Vùng dòng khí: ống vào → loe → buồng → thu hẹp → ống ra (hở hai đầu) */}
                                <path
                                    d={`M${INLET_X} ${DUCT_TOP} H${CONE_IN_START} L${X0} ${Y_TOP} H${X1} L${CONE_OUT_END} ${DUCT_TOP} H${OUTLET_X} V${DUCT_BOTTOM} H${CONE_OUT_END} L${X1} ${Y_BOTTOM} H${X0} L${CONE_IN_START} ${DUCT_BOTTOM} H${INLET_X} Z`}
                                    fill="var(--dm-accent-soft)"
                                    stroke="none"
                                />
                                <path d={`M${INLET_X} ${DUCT_TOP} H${CONE_IN_START} L${X0} ${Y_TOP} H${X1} L${CONE_OUT_END} ${DUCT_TOP} H${OUTLET_X}`} fill="none" stroke="var(--dm-wall)" strokeWidth="4" strokeLinejoin="round" />
                                <path d={`M${INLET_X} ${DUCT_BOTTOM} H${CONE_IN_START} L${X0} ${Y_BOTTOM} H${X1} L${CONE_OUT_END} ${DUCT_BOTTOM} H${OUTLET_X}`} fill="none" stroke="var(--dm-wall)" strokeWidth="4" strokeLinejoin="round" />
                                <path d={`M${X0} ${Y_TOP} V${Y_BOTTOM} M${X1} ${Y_TOP} V${Y_BOTTOM}`} stroke="var(--dm-other)" strokeWidth="1" strokeDasharray="2 5" />
                                <text className="dm-flow-label" x={(INLET_X + CONE_IN_START) / 2} y={DUCT_TOP - 10} textAnchor="middle">Khí vào</text>
                                <text className="dm-flow-label" x={(CONE_OUT_END + OUTLET_X) / 2} y={DUCT_TOP - 10} textAnchor="middle">Khí ra</text>

                                {/* Lớp bụi lắng ở đáy buồng */}
                                <rect x={X0} y={Y_BOTTOM} width={W} height="14" fill="var(--dm-captured)" opacity="0.18" />
                                <path d={`M${X0} ${Y_BOTTOM + 14} H${X1}`} stroke="var(--dm-captured)" strokeWidth="3" />
                                <text x={(X0 + X1) / 2} y={Y_BOTTOM + 40} textAnchor="middle">Lớp bụi lắng ở đáy · B = {fmt(r.bM)} m (vuông góc với hình vẽ)</text>

                                {/* Đường dòng khí: giãn ra khi vào buồng, thu lại khi ra ống */}
                                {[1 / 6, 3 / 6, 5 / 6].map((sLine) => (
                                    <path
                                        key={sLine}
                                        className="gas-flow"
                                        d={pathD([INLET_X + 6, CONE_IN_START, X0, X1, CONE_OUT_END, OUTLET_X - 10].map((x) => ({ x, y: streamY(sLine, x) })))}
                                        markerEnd="url(#gas-arrow)"
                                        style={{ animationDuration: `${gasDuration}s` }}
                                    />
                                ))}

                                {/* Quỹ đạo giới hạn của hạt d_limit (đi theo đường dòng sát nóc) */}
                                <path d={pathD(limit.pts)} fill="none" stroke="var(--dm-ink)" strokeWidth="2" strokeDasharray="7 5" />
                                <circle cx={limit.end.x} cy={limit.end.y} r="5" fill="var(--dm-ink)" />

                                {tracks.map((track, index) => {
                                    const color = OUTCOME_COLOR[track.outcome];
                                    const d = pathD(track.pts);
                                    if (reducedMotion) {
                                        return (
                                            <g key={track.key}>
                                                <path d={d} fill="none" stroke={color} strokeWidth="1.5" opacity="0.6" />
                                                <Particle outcome={track.outcome} radius={track.radius} x={track.end.x} y={track.end.y} />
                                            </g>
                                        );
                                    }
                                    const duration = track.duration + (track.outcome === 'captured' ? HOLD_S : 0.4);
                                    const scale = track.duration / duration;
                                    return (
                                        <g key={track.key}>
                                            <path d={d} fill="none" stroke={color} strokeWidth="1" opacity="0.25" />
                                            {track.outcome === 'captured' && (
                                                <g opacity="0.35"><Particle outcome="captured" radius={track.radius} x={track.end.x} y={track.end.y} /></g>
                                            )}
                                            <Particle outcome={track.outcome} radius={track.radius}>
                                                <animateMotion
                                                    dur={`${duration}s`}
                                                    path={`${d} L${track.end.x.toFixed(1)} ${track.end.y.toFixed(1)}`}
                                                    calcMode="linear"
                                                    keyTimes={[...track.keyTimes.map((v) => v * scale), 1].map((v) => v.toFixed(4)).join(';')}
                                                    keyPoints={[...track.keyPoints, 1].map((v) => v.toFixed(4)).join(';')}
                                                    repeatCount="indefinite"
                                                    begin={`${-((index * 0.83) % duration)}s`}
                                                />
                                            </Particle>
                                        </g>
                                    );
                                })}

                                <text
                                    className="dm-limit-label"
                                    x={limit.end.x > X1 - 150 ? limit.end.x - 10 : limit.end.x + 10}
                                    y={limit.end.y - 10}
                                    textAnchor={limit.end.x > X1 - 150 ? 'end' : 'start'}
                                >
                                    {limitLanded
                                        ? `Hạt ${fmt(r.dLimitUm, 1)} µm chạm đáy tại x = ${fmt(Math.min(1, ratio) * r.lM, 2)} m`
                                        : `Hạt ${fmt(r.dLimitUm, 1)} µm không kịp chạm đáy`}
                                </text>
                            </svg>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-3 text-sm text-slate-700" aria-label="Chú giải">
                            <LegendMark outcome="captured" label="Hạt được giữ: rơi cong xuống đáy" />
                            <LegendMark outcome="escaped" label="Hạt không được giữ: theo khí ra ống" />
                            {otherDeviceCount > 0 && <LegendMark outcome="other" label={`Hạt < ${SETTLER_MIN_UM} µm: không tính trong buồng, theo khí ra ống`} />}
                            <span className="inline-flex items-center gap-2"><span className="h-0 w-6 border-t-[3px] border-dashed border-blue-700" />Dòng khí</span>
                            <span className="inline-flex items-center gap-2"><span className="h-0 w-6 border-t-2 border-dashed border-slate-900" />Quỹ đạo giới hạn</span>
                        </div>
                    </div>

                    {fractions.length > 0 ? (
                        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                            <table className="w-full min-w-[620px] text-left text-sm text-slate-900">
                                <thead className="bg-slate-100 text-xs text-slate-700">
                                    <tr>
                                        <th className="px-4 py-3">Dải hạt</th>
                                        <th className="px-4 py-3 text-right">Khối lượng</th>
                                        <th className="px-4 py-3 text-right">Vận tốc lắng</th>
                                        <th className="px-4 py-3 text-right">Hiệu suất giữ</th>
                                        <th className="px-4 py-3">Trạng thái</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 tabular-nums">
                                    {fractions.map((fraction, index) => (
                                        <tr key={`${fraction.dFromUm}-${fraction.dToUm ?? 'open'}-${index}`} className={focus === index ? 'bg-blue-50' : undefined}>
                                            <td className="px-4 py-3 font-semibold">{rangeLabel(fraction)}</td>
                                            <td className="px-4 py-3 text-right">{fmt(fraction.massPercent, 2)} %</td>
                                            <td className="px-4 py-3 text-right">{fmt(fraction.settlingVelocityMS, 4)} m/s</td>
                                            <td className="px-4 py-3 text-right">
                                                {fraction.efficiencyPercent == null
                                                    ? <span className="text-xs italic text-slate-600">{NO_DATA}</span>
                                                    : `${fmt(fraction.efficiencyPercent, 2)} %`}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${REGIME[fraction.regime].badge}`}>
                                                    {REGIME[fraction.regime].text}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                            Chưa nhập phân bố cỡ hạt nên sơ đồ chỉ vẽ dòng khí, kích thước buồng và quỹ đạo giới hạn của hạt {fmt(r.dLimitUm, 1)} µm.
                        </p>
                    )}

                    <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                        <summary className={`cursor-pointer font-bold text-slate-900 ${focusRing}`}>Cách đọc sơ đồ</summary>
                        <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
                            <li>Sơ đồ không theo tỷ lệ. Hạt bụi vào ống cùng khí, rải đều theo tiết diện ống.</li>
                            <li>Khi vào đoạn loe, khí giãn ra nên bụi tỏa ra khắp chiều cao buồng và chậm dần (liên tục khối lượng: tiết diện lớn thì vận tốc nhỏ).</li>
                            <li>Trong buồng, hạt bay ngang theo vận tốc khí và rơi dần xuống. Vì lúc mới vào hạt chưa có vận tốc rơi, quỹ đạo cong dần rồi mới thẳng. Thực tế đoạn cong này chỉ kéo dài một phần rất nhỏ giây, sơ đồ vẽ phóng đại để dễ nhìn.</li>
                            <li>Hạt thả ở độ cao h (tính theo H) chạm đáy trước cửa ra khi h ≤ η, với η là hiệu suất của dải theo B14, nên tỷ lệ hạt được giữ khớp với bảng hiệu suất. Hạt còn lại ra khỏi buồng, theo đoạn thu hẹp vào ống ra.</li>
                            <li>Mỗi dải vẽ vài hạt đại diện, kích thước dấu tăng theo cỡ hạt, không biểu diễn khối lượng. Đường dòng khí chỉ minh họa hướng đi, không phải kết quả mô phỏng dòng chảy.</li>
                        </ul>
                    </details>
                </div>
            </section>
        </div>
    );
}