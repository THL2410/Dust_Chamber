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

/* Khung buồng trong hệ tọa độ SVG (viewBox 860 × 420) */
const X0 = 165;
const X1 = 690;
const Y_TOP = 96;
const Y_BOTTOM = 316;
/** Thời gian (s) để dòng khí đi hết chiều dài buồng trong hoạt hình; hạt rơi nhanh hơn thì đến sớm hơn theo đúng tỷ lệ */
const TRAVERSE_S = 7;

/** Tọa độ chuẩn hóa: nx = x/L (0 = cửa vào, 1 = cửa ra), h = y/H (0 = đáy, 1 = nóc) */
const px = (nx: number) => X0 + nx * (X1 - X0);
const py = (h: number) => Y_BOTTOM - h * (Y_BOTTOM - Y_TOP);

type Outcome = 'captured' | 'escaped' | 'other';

interface Track {
    key: string;
    fractionIndex: number;
    outcome: Outcome;
    radius: number;
    /** điểm đầu và cuối (chuẩn hóa) */
    from: { nx: number; h: number };
    to: { nx: number; h: number };
}

const OUTCOME_COLOR: Record<Outcome, string> = {
    captured: 'var(--dm-captured)',
    escaped: 'var(--dm-escaped)',
    other: 'var(--dm-other)',
};

/* Ống dẫn khí vào/ra: cùng cao độ, các đường dòng khí thẳng nằm bên trong */
const DUCT_TOP = 170;
const DUCT_BOTTOM = 242;
const DUCT_LINES = [188, 206, 224];
const INLET_X = 48;
const OUTLET_X = 825;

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

/** Một ống thẳng, hở hai đầu, có ba đường dòng khí chạy ngang */
function Duct({ x1, x2, label, duration }: { x1: number; x2: number; label: string; duration: number }) {
    return (
        <g>
            <rect x={x1} y={DUCT_TOP} width={x2 - x1} height={DUCT_BOTTOM - DUCT_TOP} fill="var(--dm-accent-soft)" />
            <path d={`M${x1} ${DUCT_TOP} H${x2} M${x1} ${DUCT_BOTTOM} H${x2}`} stroke="var(--dm-wall)" strokeWidth="3" />
            {DUCT_LINES.map((y) => (
                <path key={y} className="gas-flow" d={`M${x1 + 6} ${y} H${x2 - 10}`} markerEnd="url(#gas-arrow)" style={{ animationDuration: `${duration}s` }} />
            ))}
            <text className="dm-flow-label" x={(x1 + x2) / 2} y={DUCT_TOP - 10} textAnchor="middle">{label}</text>
        </g>
    );
}

function radiusFor(dUm: number) {
    return Math.min(8, Math.max(3.5, 2.2 + 2.2 * Math.log10(Math.max(dUm, 1))));
}

/**
 * Hạt thả ở độ cao h (tỷ lệ so với H) tại cửa vào, vận tốc ngang bằng vận tốc khí, vận tốc rơi không đổi (Stokes):
 * đường đi là đoạn thẳng. Hạt chạm đáy trước cửa ra khi h ≤ η, với η = v_ts·B·L/Q (B14); vị trí chạm = h/η.
 * Nếu h > η hạt ra khỏi buồng ở độ cao h − η. Dải < 40 µm không tính trong buồng lắng (η = null) nên chỉ vẽ trôi theo dòng khí.
 */
function buildTracks(fractions: FractionView[], focus: number | 'all'): Track[] {
    const heights = focus === 'all' ? [1 / 6, 3 / 6, 5 / 6] : [1 / 12, 3 / 12, 5 / 12, 7 / 12, 9 / 12, 11 / 12];
    const tracks: Track[] = [];
    fractions.forEach((fraction, fractionIndex) => {
        if (focus !== 'all' && focus !== fractionIndex) return;
        const eta = fraction.efficiencyPercent == null ? null : Math.min(1, Math.max(0, fraction.efficiencyPercent / 100));
        heights.forEach((h, k) => {
            let outcome: Outcome;
            let to: Track['to'];
            if (eta === null) {
                outcome = 'other';
                to = { nx: 1, h };
            } else if (eta > 0 && h <= eta + 1e-9) {
                outcome = 'captured';
                to = { nx: Math.min(1, h / eta), h: 0 };
            } else {
                outcome = 'escaped';
                to = { nx: 1, h: Math.max(0, h - eta) };
            }
            tracks.push({
                key: `${fractionIndex}-${k}`,
                fractionIndex,
                outcome,
                radius: radiusFor(fraction.dRepUm),
                from: { nx: 0, h },
                to,
            });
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

    // Quỹ đạo giới hạn: hạt d_limit thả ở sát nóc chạm đáy tại x/L = τ1/τ2 (B4, B5)
    const ratio = r.tau2S > 0 ? r.tau1S / r.tau2S : 1;
    const limitTo = ratio <= 1 ? { nx: ratio, h: 0 } : { nx: 1, h: 1 - 1 / ratio };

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
                                viewBox="0 0 860 420"
                                role="img"
                                aria-label="Mặt cắt dọc buồng lắng bụi: khí vào bên trái, đi ngang qua buồng và ra bên phải; hạt bụi rơi chạm đáy hoặc theo khí ra ngoài"
                            >
                                <defs>
                                    <marker id="gas-arrow" markerUnits="userSpaceOnUse" markerHeight="12" markerWidth="12" orient="auto" refX="6" refY="6">
                                        <path d="M0 1 L11 6 L0 11 z" fill="var(--dm-accent)" />
                                    </marker>
                                    <clipPath id="chamber-clip"><rect x={X0} y={Y_TOP} width={X1 - X0} height={Y_BOTTOM - Y_TOP} /></clipPath>
                                </defs>

                                <text className="dm-title" x="427" y="34" textAnchor="middle">Mặt cắt dọc · L = {fmt(r.lM)} m</text>
                                <text className="dm-flow-label" x="427" y="79" textAnchor="middle">Dòng khí ngang · u = {fmt(gasSpeed)} m/s</text>

                                {/* Kích thước H đặt ngoài ống khí vào để không chồng lên nhau */}
                                <path d={`M18 ${Y_TOP} H${X0} M18 ${Y_BOTTOM} H${X0} M32 ${Y_TOP} V${Y_BOTTOM} M26 104 l6 -8 l6 8 M26 308 l6 8 l6 -8`} fill="none" stroke="var(--dm-other)" strokeWidth="1.5" />
                                <text x="20" y="206" textAnchor="middle" transform="rotate(-90 20 206)">H = {fmt(r.hM)} m</text>

                                <rect x={X0} y={Y_TOP} width={X1 - X0} height={Y_BOTTOM - Y_TOP} fill="#f8fafc" stroke="var(--dm-wall)" strokeWidth="4" />
                                {/* Ống lấn 3 đơn vị vào thành buồng để tạo miệng hở */}
                                <Duct x1={INLET_X} x2={X0 + 3} label="Khí vào" duration={gasDuration} />
                                <Duct x1={X1 - 3} x2={OUTLET_X} label="Khí ra" duration={gasDuration} />

                                <g clipPath="url(#chamber-clip)">
                                    {DUCT_LINES.map((y) => (
                                        <path key={y} className="gas-flow gas-flow--chamber" d={`M${X0} ${y} H${X1 - 10}`} style={{ animationDuration: `${gasDuration}s` }} />
                                    ))}
                                </g>

                                <path d="M280 318 L310 382 H545 L575 318" fill="#f1f5f9" stroke="var(--dm-wall)" strokeWidth="3" />
                                <path d="M317 362 H538" stroke="var(--dm-captured)" strokeWidth="5" strokeLinecap="round" />
                                <text x="427" y="405" textAnchor="middle">Phễu thu bụi · B = {fmt(r.bM)} m</text>

                                {/* Quỹ đạo giới hạn của hạt d_limit (hạt thả từ nóc buồng) */}
                                <line x1={px(0)} y1={py(1)} x2={px(limitTo.nx)} y2={py(limitTo.h)} stroke="var(--dm-ink)" strokeWidth="2" strokeDasharray="7 5" />
                                <circle cx={px(limitTo.nx)} cy={py(limitTo.h)} r="5" fill="var(--dm-ink)" />

                                <g clipPath="url(#chamber-clip)">
                                {tracks.map((track, index) => {
                                    const color = OUTCOME_COLOR[track.outcome];
                                    const x1 = px(track.from.nx);
                                    const y1 = py(track.from.h);
                                    const x2 = px(track.to.nx);
                                    const y2 = py(track.to.h);
                                    if (reducedMotion) {
                                        return (
                                            <g key={track.key}>
                                                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth="1.5" opacity="0.6" />
                                                <Particle outcome={track.outcome} radius={track.radius} x={x2} y={y2} />
                                            </g>
                                        );
                                    }
                                    // Vận tốc không đổi theo đường thẳng; hạt chạm đáy sớm hơn thì thời gian bay ngắn hơn theo x/L
                                    const duration = Math.max(0.8, TRAVERSE_S * track.to.nx);
                                    return (
                                        <g key={track.key}>
                                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth="1" opacity="0.25" />
                                            <Particle outcome={track.outcome} radius={track.radius}>
                                                <animateMotion
                                                    dur={`${duration}s`}
                                                    path={`M ${x1} ${y1} L ${x2} ${y2}`}
                                                    repeatCount="indefinite"
                                                    begin={`${-((index * 0.83) % duration)}s`}
                                                />
                                            </Particle>
                                        </g>
                                    );
                                })}
                            </g>

                                <text
                                    className="dm-limit-label"
                                    x={Math.min(px(limitTo.nx) + 8, X1 - 6)} y={py(limitTo.h) - 10}
                                    textAnchor={px(limitTo.nx) > X1 - 150 ? 'end' : 'start'}
                                >
                                    Hạt {fmt(r.dLimitUm, 1)} µm rơi tới đáy tại x = {fmt(limitTo.nx * r.lM, 2)} m
                                </text>
                            </svg>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-3 text-sm text-slate-700" aria-label="Chú giải">
                            <LegendMark outcome="captured" label="Hạt chạm đáy trong buồng" />
                            <LegendMark outcome="escaped" label="Hạt theo khí ra ngoài" />
                            {otherDeviceCount > 0 && <LegendMark outcome="other" label={`Hạt < ${SETTLER_MIN_UM} µm: không tính trong buồng lắng`} />}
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
                        <p className="mt-2 leading-relaxed">
                            Sơ đồ không theo tỷ lệ. Mỗi hạt được thả ở cửa vào, bay ngang với vận tốc khí và rơi đều với vận tốc lắng (Stokes) nên đường đi là đoạn thẳng.
                            Hạt thả ở độ cao h (tính theo H) chạm đáy trước cửa ra khi h ≤ η, với η là hiệu suất của dải theo B14, nên tỷ lệ hạt chạm đáy khớp với bảng hiệu suất.
                            Mỗi dải vẽ vài hạt đại diện, kích thước dấu tăng theo cỡ hạt, không biểu diễn khối lượng. Các đường dòng khí chỉ minh họa hướng đi, không phải kết quả mô phỏng dòng chảy.
                        </p>
                    </details>
                </div>
            </section>
        </div>
    );
}
