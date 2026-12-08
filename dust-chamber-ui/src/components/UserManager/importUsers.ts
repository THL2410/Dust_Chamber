// Đọc, kiểm tra và tạo file mẫu Excel để nhập hàng loạt người dùng.
// Thư viện exceljs được nạp động (dynamic import) nên không làm nặng trang chính.

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

export type ImportRole = 'user' | 'admin';

export interface ImportRow {
  /** Số dòng trong file Excel (dòng tiêu đề là 1) */
  line: number;
  fullName: string;
  role: string;
  phone: string;
  password: string;
  email: string;
  errors: string[];
}

export interface ParseResult {
  rows: ImportRow[];
  /** Lỗi chung của file (thiếu cột, file rỗng, quá nhiều dòng...) */
  fileError?: string;
}

const COLUMN_ALIASES: Record<'fullName' | 'role' | 'phone' | 'password' | 'email', string[]> = {
  fullName: ['ten', 'ho ten', 'ho va ten', 'full name', 'fullname', 'name'],
  role: ['quyen', 'phan quyen', 'vai tro', 'role'],
  phone: ['so dien thoai', 'dien thoai', 'sdt', 'phone'],
  password: ['mat khau', 'password', 'pass'],
  email: ['email', 'e-mail', 'mail'],
};

const normalizeHeader = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Lấy giá trị chữ của một ô (xử lý hyperlink, rich text, công thức, số). */
const cellToText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) {
      return (v.richText as { text: string }[]).map((t) => t.text).join('').trim();
    }
    if ('result' in v) return cellToText(v.result);
    if ('text' in v) return cellToText(v.text);
    if ('hyperlink' in v) return String(v.hyperlink).replace(/^mailto:/i, '').trim();
  }
  return '';
};

export const normalizeRole = (raw: string): ImportRole | null => {
  const r = normalizeHeader(raw);
  if (!r) return 'user'; // để trống = người dùng thường
  if (['user', 'nguoi dung', 'sinh vien', 'thanh vien'].includes(r)) return 'user';
  if (['admin', 'quan tri', 'quan tri vien', 'quan ly'].includes(r)) return 'admin';
  return null;
};

/** Excel hay làm mất số 0 đầu của số điện thoại: 901234567 -> 0901234567 */
const normalizePhone = (raw: string) => {
  let p = raw.replace(/[\s.\-()]/g, '');
  if (/^\d{9}$/.test(p)) p = `0${p}`;
  if (/^84\d{9}$/.test(p)) p = `+${p}`;
  return p;
};

// Quy tắc giống backend (create-user.dto.ts)
const validateRow = (row: ImportRow): string[] => {
  const errs: string[] = [];
  if (!row.fullName) errs.push('Thiếu tên');
  else if (row.fullName.length > 150) errs.push('Tên tối đa 150 ký tự');

  if (!row.email) errs.push('Thiếu email');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) errs.push('Email không hợp lệ');
  else if (row.email.length > 255) errs.push('Email tối đa 255 ký tự');

  if (!row.password) errs.push('Thiếu mật khẩu');
  else if (row.password.length < 8) errs.push('Mật khẩu tối thiểu 8 ký tự');
  else if (row.password.length > 64) errs.push('Mật khẩu tối đa 64 ký tự');
  else if (!/^(?=.*[A-Za-z])(?=.*\d).+$/.test(row.password)) errs.push('Mật khẩu phải có cả chữ và số');

  if (row.phone && !/^(0|\+84)\d{9}$/.test(row.phone)) errs.push('Số điện thoại không hợp lệ');
  if (normalizeRole(row.role) === null) errs.push('Quyền chỉ nhận "user" hoặc "admin"');
  return errs;
};

export async function parseUsersFile(file: File): Promise<ParseResult> {
  if (!/\.xlsx$/i.test(file.name)) {
    return { rows: [], fileError: 'Chỉ hỗ trợ file Excel định dạng .xlsx (Excel cũ .xls hãy "Lưu thành" .xlsx).' };
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return { rows: [], fileError: 'File quá lớn (tối đa 2 MB).' };
  }

  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    return { rows: [], fileError: 'Không đọc được file. Hãy kiểm tra file có bị hỏng hoặc đặt mật khẩu không.' };
  }

  const sheet = wb.worksheets[0];
  if (!sheet) return { rows: [], fileError: 'File không có trang tính nào.' };

  // Tìm vị trí cột theo tiêu đề (không phân biệt hoa thường, dấu, thứ tự cột)
  const colIndex: Partial<Record<keyof typeof COLUMN_ALIASES, number>> = {};
  sheet.getRow(1).eachCell((cell, col) => {
    const h = normalizeHeader(cellToText(cell.value));
    (Object.keys(COLUMN_ALIASES) as (keyof typeof COLUMN_ALIASES)[]).forEach((key) => {
      if (colIndex[key] === undefined && COLUMN_ALIASES[key].includes(h)) colIndex[key] = col;
    });
  });

  const missing: string[] = [];
  if (!colIndex.fullName) missing.push('Tên');
  if (!colIndex.email) missing.push('Email');
  if (!colIndex.password) missing.push('Mật khẩu');
  if (missing.length) {
    return { rows: [], fileError: `Dòng 1 thiếu cột bắt buộc: ${missing.join(', ')}. Hãy dùng file mẫu.` };
  }

  const get = (r: ReturnType<typeof sheet.getRow>, key: keyof typeof COLUMN_ALIASES) =>
    colIndex[key] ? cellToText(r.getCell(colIndex[key]!).value) : '';

  const rows: ImportRow[] = [];
  for (let n = 2; n <= sheet.rowCount; n++) {
    const r = sheet.getRow(n);
    const row: ImportRow = {
      line: n,
      fullName: get(r, 'fullName'),
      role: get(r, 'role'),
      phone: normalizePhone(get(r, 'phone')),
      password: get(r, 'password'),
      email: get(r, 'email').toLowerCase(),
      errors: [],
    };
    if (!row.fullName && !row.role && !row.phone && !row.password && !row.email) continue; // bỏ dòng trống
    rows.push(row);
    if (rows.length > MAX_IMPORT_ROWS) {
      return { rows: [], fileError: `File có hơn ${MAX_IMPORT_ROWS} dòng. Hãy chia nhỏ file rồi nhập từng phần.` };
    }
  }
  if (rows.length === 0) return { rows: [], fileError: 'File không có dòng dữ liệu nào (dữ liệu bắt đầu từ dòng 2).' };

  const seen = new Map<string, number>();
  rows.forEach((row) => {
    row.errors = validateRow(row);
    if (row.email) {
      const first = seen.get(row.email);
      if (first) row.errors.push(`Email trùng với dòng ${first} trong file`);
      else seen.set(row.email, row.line);
    }
  });
  return { rows };
}

export async function downloadTemplate() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Người dùng');
  ws.columns = [
    { header: 'Tên', key: 'fullName', width: 28 },
    { header: 'Quyền', key: 'role', width: 12 },
    { header: 'Số điện thoại', key: 'phone', width: 18, style: { numFmt: '@' } },
    { header: 'Mật khẩu', key: 'password', width: 18, style: { numFmt: '@' } },
    { header: 'Email', key: 'email', width: 34 },
  ];
  ws.addRow({ fullName: 'Nguyễn Văn An', role: 'user', phone: '0901234567', password: 'Matkhau123', email: 'an.nv@example.com' });
  ws.addRow({ fullName: 'Trần Thị Bình', role: 'admin', phone: '0912345678', password: 'Quantri2026', email: 'binh.tt@example.com' });
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (let i = 2; i <= MAX_IMPORT_ROWS + 1; i++) {
    ws.getCell(`B${i}`).dataValidation = {
      type: 'list', allowBlank: true, formulae: ['"user,admin"'],
      showErrorMessage: true, errorTitle: 'Quyền không hợp lệ', error: 'Chọn user hoặc admin',
    };
  }

  const guide = wb.addWorksheet('Hướng dẫn');
  guide.getColumn(1).width = 90;
  [
    'HƯỚNG DẪN NHẬP NGƯỜI DÙNG HÀNG LOẠT',
    '1. Điền dữ liệu ở trang "Người dùng", mỗi người một dòng, bắt đầu từ dòng 2. Không đổi tên các cột ở dòng 1.',
    '2. Tên (bắt buộc): tối đa 150 ký tự.',
    '3. Quyền: user hoặc admin. Để trống = user.',
    '4. Số điện thoại: 10 số bắt đầu bằng 0 (hoặc +84...). Có thể để trống.',
    '5. Mật khẩu (bắt buộc): 8–64 ký tự, có cả chữ và số.',
    '6. Email (bắt buộc): không được trùng với người dùng đã có hoặc trùng trong file.',
    `7. Tối đa ${MAX_IMPORT_ROWS} dòng mỗi lần. Sau khi nhập xong hãy xóa file này vì chứa mật khẩu.`,
  ].forEach((t, i) => {
    const c = guide.getCell(`A${i + 1}`);
    c.value = t;
    c.alignment = { wrapText: true, vertical: 'top' };
    if (i === 0) c.font = { bold: true, size: 13 };
  });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mau-nhap-nguoi-dung.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}