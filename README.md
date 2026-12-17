# Dust Chamber – Hệ thống tính toán thiết kế buồng lắng bụi

Ứng dụng hỗ trợ tính toán, kiểm tra và lưu trữ phương án thiết kế **buồng lắng bụi trọng lực** (Dust Settling Chamber) trong xử lý khí thải. Hệ thống gồm API NestJS, giao diện web React và một vỏ desktop WPF cho Windows.

## Mục lục

- [Tính năng](#tính-năng)
- [Công nghệ](#công-nghệ)
- [Kiến trúc](#kiến-trúc)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Biến môi trường](#biến-môi-trường)
- [Nghiệp vụ tính toán](#nghiệp-vụ-tính-toán)
- [API](#api)
- [Cơ sở dữ liệu](#cơ-sở-dữ-liệu)
- [Kiểm thử và CI](#kiểm-thử-và-ci)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Hạn chế đã biết](#hạn-chế-đã-biết)

## Tính năng

- **Hai chế độ tính toán**
  - `CHECK`: nhập đủ H, L, B để kiểm tra buồng có sẵn.
  - `DESIGN`: nhập đường kính hạt cần lắng (d_min) và ít nhất một kích thước để suy ra các kích thước còn lại.
- Tính hiệu suất theo từng dải cỡ hạt, hiệu suất tổng, lượng bụi thu và nồng độ bụi ra.
- Tính đường kính ống, tổn thất áp suất và công suất quạt hút.
- Gợi ý thiết bị lọc khác (cyclone, tháp rửa khí, lọc túi vải, lọc tĩnh điện) cho dải hạt dưới 40 μm.
- Xem trước kết quả, lưu, sửa và so sánh phương án.
- Mô phỏng chuyển động của hạt bụi trong buồng trên giao diện.
- Lịch sử tính toán có tìm kiếm, lọc, sắp xếp, phân trang và xuất PDF.
- Đăng nhập bằng JWT, phân quyền `user` / `admin`, quản lý người dùng.

## Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Backend | NestJS 11, TypeScript, TypeORM, Passport, JWT, bcrypt, Swagger |
| Frontend | React 19, Vite 8, TypeScript, Tailwind CSS 4, React Router 7 |
| Xuất PDF | `html-to-image`, `jsPDF` |
| Cơ sở dữ liệu | PostgreSQL 16 (image `pgvector/pgvector:pg16`) |
| Desktop | .NET 8, WPF, WebView2 |
| Hạ tầng, CI | Docker Compose, GitHub Actions |

> Docker Compose có khai báo Redis và RabbitMQ, nhưng mã nguồn backend hiện **chưa sử dụng** hai dịch vụ này.

## Kiến trúc

```mermaid
flowchart LR
    Desktop["DustChamberApp<br/>WPF + WebView2"] --> UI
    Browser["Trình duyệt"] --> UI["React UI<br/>:5173"]
    UI -->|"REST /api + Bearer token"| API["NestJS API<br/>:3001"]
    API --> DB[("PostgreSQL<br/>:5436")]
```

## Cấu trúc thư mục

```text
Dust_Chamber/
├── .github/workflows/ci.yml       # CI cho backend và frontend
├── dust-chamber-backend/
│   ├── src/
│   │   ├── commons/               # Guards, decorators, filters, mã lỗi, response
│   │   ├── modules/
│   │   │   ├── auth/              # Đăng ký, đăng nhập, access/refresh token
│   │   │   ├── users/             # Quản lý người dùng
│   │   │   ├── calculations/      # Công thức, lưu/sửa/so sánh phương án
│   │   │   └── history/           # Tra cứu và xóa lịch sử
│   │   ├── app.module.ts
│   │   ├── config.ts              # Đọc biến môi trường
│   │   └── main.ts                # CORS, ValidationPipe, Swagger
│   ├── sql/                       # Script nâng cấp DB đã có dữ liệu
│   ├── init.sql                   # Khởi tạo DB mới
│   ├── reset-design.sql           # Xóa bảng thiết kế (chỉ dùng khi dev)
│   ├── docker-compose.yml
│   └── .env.example
├── dust-chamber-ui/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Auth/              # Trang đăng nhập
│   │   │   ├── Calculation/       # Form tính toán, mô phỏng hạt bụi
│   │   │   ├── History/           # Lịch sử, chi tiết, xuất PDF
│   │   │   └── UserManager/       # Quản lý người dùng (admin)
│   │   ├── App.tsx                # Routing và bảo vệ route
│   │   └── config.ts              # Địa chỉ API
│   └── .env.example
└── DustChamberApp/                # Vỏ desktop Windows
    ├── MainWindow.xaml(.cs)
    └── ServiceLauncher.cs         # Tự bật Docker, backend, UI
```

## Cài đặt và chạy

### Yêu cầu

- Node.js **20.19 trở lên** (khuyến nghị 22 LTS, do yêu cầu của Vite 8)
- Docker Desktop
- Git
- .NET 8 SDK và WebView2 Runtime (chỉ cần cho bản desktop)

### 1. Clone dự án

```bash
git clone https://github.com/THL2410/Dust_Chamber.git
cd Dust_Chamber
```

### 2. Chạy backend

```bash
cd dust-chamber-backend
cp .env.example .env        # Windows CMD: copy .env.example .env
```

Mở `.env`, đặt `DB_PASS=123456` (khớp `docker-compose.yml`) và tạo hai chuỗi bí mật JWT khác nhau bằng lệnh:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Sau đó:

```bash
docker compose up -d
npm ci
npm run start:dev
```

- API: `http://localhost:3001/api`
- Swagger: `http://localhost:3001/api-docs`

`init.sql` tự chạy **một lần** khi volume Postgres còn trống.

### 3. Chạy frontend

Mở terminal khác, từ thư mục gốc:

```bash
cd dust-chamber-ui
cp .env.example .env
npm ci
npm run dev
```

Mở `http://localhost:5173`.

### 4. Tạo tài khoản đầu tiên

Dự án không có sẵn tài khoản mẫu và giao diện chưa có trang đăng ký. Hãy vào Swagger, gọi `POST /api/auth/register`:

```json
{
  "email": "admin@example.com",
  "password": "Matkhau123",
  "fullName": "Quản trị viên"
}
```

Nâng tài khoản lên admin:

```bash
docker exec -it dust_chamber_postgres psql -U postgres -d dust_chamber_db \
  -c "UPDATE users SET role='admin' WHERE email='admin@example.com';"
```

Đăng nhập lại để token nhận quyền mới.

### 5. Chạy bản desktop (tùy chọn, Windows)

Mở Docker Desktop trước, rồi:

```bash
cd DustChamberApp
dotnet run
```

Ứng dụng tự thực hiện:

1. Chạy `docker compose up -d` nếu cổng 5436 chưa mở.
2. Tạo `.env` cho backend nếu chưa có, kèm JWT secret ngẫu nhiên.
3. Chạy `npm install` nếu chưa có `node_modules`.
4. Khởi động backend và UI, rồi mở giao diện trong cửa sổ riêng.

Khi đóng cửa sổ, backend và UI do app khởi động sẽ tắt; container Docker vẫn chạy.

- Log: `%TEMP%\DustChamberApp-logs`
- Nếu app không tìm thấy dự án: đặt biến `DUST_CHAMBER_ROOT` hoặc chọn thư mục khi được hỏi.
- Đóng gói: `dotnet publish -c Release -r win-x64 --self-contained`. Bản đóng gói vẫn cần mã nguồn, Node.js và Docker trên máy.
- `chay.bat` chứa đường dẫn riêng (`D:\dotnet`, `D:\nuget`), hãy sửa hoặc dùng `dotnet run`.

## Biến môi trường

### Backend (`dust-chamber-backend/.env`)

| Biến | Mặc định / mẫu | Ghi chú |
|---|---|---|
| `PORT` | `3001` | Cổng API |
| `DB_HOST` | `localhost` | |
| `DB_PORT` | `5436` | |
| `DB_USER` | `postgres` | |
| `DB_PASS` | `123456` (local) | Đổi khi triển khai thật |
| `DB_NAME` | `dust_chamber_db` | |
| `JWT_ACCESS_SECRET` | (bắt buộc) | Token sống 20 phút |
| `JWT_REFRESH_SECRET` | (bắt buộc) | Token sống 7 ngày |
| `RABBITMQ_URL` | `amqp://localhost:5674` | Dự phòng, chưa dùng |
| `REDIS_HOST`, `REDIS_PORT` | `localhost`, `6370` | Dự phòng, chưa dùng |

### Frontend (`dust-chamber-ui/.env`)

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3001` | Không có `/` ở cuối |

## Nghiệp vụ tính toán

Công thức nằm trong `src/modules/calculations/design-calculation.ts`, hằng số trong `calculations.constants.ts`.

### Dữ liệu đầu vào

| Trường | Ý nghĩa | Yêu cầu |
|---|---|---|
| `flowRateM3H` | Lưu lượng khí Q (m³/h) | Bắt buộc |
| `temperatureC` | Nhiệt độ khí (°C), từ -50 đến 1000 | Bắt buộc |
| `dustDensityKgM3` | Khối lượng riêng bụi (kg/m³) | Bắt buộc |
| `chamberHeightM`, `chamberLengthM`, `chamberWidthM` | H, L, B (m) | Đủ cả ba (CHECK) hoặc ít nhất một (DESIGN) |
| `dMinTargetUm` | d_min cần lắng (μm) | Bắt buộc ở DESIGN |
| `dustConcentrationGM3` | Nồng độ bụi vào Cb (g/m³) | Bắt buộc ở CHECK |
| `particleFractions` | Phân bố cỡ hạt theo % khối lượng | Tùy chọn |

### Giá trị mặc định

| Thông số | Giá trị |
|---|---|
| Vận tốc khí trong buồng (DESIGN) | 0,18 m/s |
| Số giờ làm việc mỗi ngày | 16 |
| Vận tốc khí trong ống | 15 m/s |
| Tổn thất ma sát đơn vị R | 4,05 Pa/m |
| Chiều dài ống | 32 m |
| Hệ số nhám β | 1 |
| Tổng trở lực cục bộ Σξ | 0 |
| Tổn thất áp suất buồng lắng | 245 Pa |
| Hiệu suất quạt | 0,6 |

### Công thức chính

| Đại lượng | Công thức |
|---|---|
| Vận tốc lắng (Stokes) | `v_ts = g·d²·(ρb − ρk) / (18·μ)` |
| d_min của buồng | `d_min = √( 18·μ·Q / ((ρb − ρk)·g·B·L) )` |
| Hiệu suất theo dải | `η = min(1, v_ts·B·L / Q)` |
| Tổn thất ma sát | `ΔP_ms = R·l·α·β` |
| Tổn thất cục bộ | `ΔP_cb = Σξ·ρk·v_ống² / 2` |
| Tổng trở lực | `ΔP_ht = ΔP_buồng + ΔP_ms + ΔP_cb` |
| Công suất quạt (kW) | `N = Qs·ΔP_ht / (3600·1000·η_quạt)` |

Trong công thức, Q tính bằng m³/s và d tính bằng m; riêng công thức công suất quạt dùng Qs theo m³/h.

### Quy tắc cần lưu ý

- Dải hạt nằm hoàn toàn dưới **40 μm** không được tính trong buồng lắng (`OTHER_DEVICE`).
- Dải vắt qua mốc 40 μm bị từ chối; hãy tách thành `a–40` và `40–b`.
- Thiếu Cb (ở DESIGN): các kết quả về lượng bụi, ống và quạt trả về `null`.
- Thiếu phân bố hạt: không tính hiệu suất tổng và nồng độ bụi ra.
- Hệ thống cảnh báo khi vận tốc trong buồng > 0,3 m/s hoặc vận tốc trong ống ngoài khoảng 10–20 m/s.
- Hệ số α được nội suy tuyến tính trong khoảng 5–70 °C; ngoài khoảng này lấy giá trị biên.

### Ví dụ (chế độ CHECK)

`POST /api/calculations/design/preview`

```json
{
  "flowRateM3H": 20000,
  "temperatureC": 40,
  "dustConcentrationGM3": 15,
  "dustDensityKgM3": 3000,
  "chamberHeightM": 2,
  "chamberLengthM": 8,
  "chamberWidthM": 4,
  "localResistanceSum": 2.5,
  "particleFractions": [
    { "diameterFromMicron": 0, "diameterMicron": 5, "weightPercent": 10 },
    { "diameterFromMicron": 5, "diameterMicron": 10, "weightPercent": 6.5 },
    { "diameterFromMicron": 10, "diameterMicron": 20, "weightPercent": 9.5 },
    { "diameterFromMicron": 20, "diameterMicron": 30, "weightPercent": 5 },
    { "diameterFromMicron": 30, "diameterMicron": 40, "weightPercent": 7 },
    { "diameterFromMicron": 40, "diameterMicron": 50, "weightPercent": 24 },
    { "diameterFromMicron": 50, "diameterMicron": 60, "weightPercent": 21 },
    { "diameterFromMicron": 60, "diameterMicron": 70, "weightPercent": 10 },
    { "diameterFromMicron": 70, "diameterMicron": 80, "weightPercent": 7 }
  ]
}
```

Kết quả kỳ vọng: d giới hạn khoảng 50 μm, hiệu suất tổng khoảng 72,05 %.

## API

Mọi đường dẫn có tiền tố `/api`. Gửi token qua header `Authorization: Bearer <accessToken>`.

### Auth

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/auth/register` | Công khai | Đăng ký |
| POST | `/auth/login` | Công khai | Đăng nhập, trả về hai token |
| POST | `/auth/refresh` | Đăng nhập | Cấp access token mới |
| POST | `/auth/logout` | Đăng nhập | Thu hồi refresh token |

### Calculations

| Method | Đường dẫn | Mô tả |
|---|---|---|
| POST | `/calculations/design/preview` | Tính thử, không lưu |
| POST | `/calculations/design` | Tính và lưu |
| PATCH | `/calculations/design/:id` | Sửa và tính lại |
| POST | `/calculations/compare` | So sánh hai bộ đầu vào |

Khi `PATCH`: trường không gửi được giữ nguyên, gửi `null` thì xóa, `particleFractions` được thay toàn bộ.

### History

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/history` | Danh sách (admin: tất cả; user: của mình) |
| GET | `/history/user/:userId` | Lịch sử theo người dùng |
| GET | `/history/:id` | Xem một phương án |
| DELETE | `/history/:id` | Xóa phương án |

Tham số lọc: `page`, `limit`, `search`, `mode`, `fromDate`, `toDate`, `sortBy` (`createdAt`, `name`, `etaTotalPercent`), `order` (`ASC`, `DESC`).

### Users

| Method | Đường dẫn | Quyền | Mô tả |
|---|---|---|---|
| POST | `/users` | Công khai | Tạo tài khoản |
| GET | `/users` | admin | Danh sách |
| GET | `/users/:id` | admin | Chi tiết |
| PATCH | `/users/:id` | admin hoặc chính chủ | Cập nhật |
| PATCH | `/users/lock/:id` | admin hoặc chính chủ | Khóa / mở khóa |
| DELETE | `/users/:id` | admin | Xóa vĩnh viễn |

## Cơ sở dữ liệu

| Bảng | Nội dung |
|---|---|
| `users`, `refresh_tokens` | Tài khoản và phiên đăng nhập |
| `design_projects` | Phương án (tên, chế độ, ghi chú) |
| `design_inputs`, `design_results` | Đầu vào và kết quả |
| `dust_fractions`, `fraction_results` | Phân bố hạt và kết quả theo dải |
| `dust_collectors`, `fraction_collector_suggestions` | Thiết bị lọc và gợi ý |
| `alpha_coefficients` | Bảng hệ số α (công thức hiện dùng bảng trong code) |
| `v_design_summary` | View tóm tắt cho lịch sử |

TypeORM đặt `synchronize: false`, nên thay đổi schema phải thực hiện bằng SQL. Với DB cũ đã có dữ liệu, **sao lưu trước** rồi chạy lần lượt:

```bash
docker exec -i dust_chamber_postgres psql -U postgres -d dust_chamber_db < sql/001_result_velocity.sql
docker exec -i dust_chamber_postgres psql -U postgres -d dust_chamber_db < sql/002_nullable_results.sql
```

(Chạy trong `dust-chamber-backend`, bằng Git Bash hoặc CMD. DB mới không cần bước này.)

## Kiểm thử và CI

```bash
# Backend
cd dust-chamber-backend
npx jest design-calculation calculation-merge   # test công thức và gộp dữ liệu
npm run build

# Frontend
cd dust-chamber-ui
npm run lint
npm run build
```

GitHub Actions chạy khi push lên `main`, `master`, `feature/**`, `re/**` và khi có pull request vào `main`/`master`:

- **Backend:** lint, build, test `design-calculation`.
- **Frontend:** lint, build.

### Quy ước đóng góp

1. Tạo nhánh riêng: `git checkout -b feature/ten-chuc-nang`.
2. Đặt commit theo tiền tố `feat:`, `fix:`, `chore:`, `refactor:`.
3. Tạo Pull Request và chỉ merge khi CI xanh.

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `password authentication failed` | Đặt `DB_PASS=123456` khớp với Docker Compose |
| `Thiếu biến môi trường JWT_...` | Thêm hai JWT secret vào `.env` |
| Thiếu bảng trong DB | `init.sql` chỉ chạy khi volume trống. Ở môi trường dev có thể chạy `docker compose down -v` rồi `up -d` (**xóa toàn bộ dữ liệu**) |
| Bị yêu cầu đăng nhập lại sau 20 phút | Giao diện chưa tự làm mới token, hãy đăng nhập lại |
| Cổng bị chiếm | Kiểm tra các cổng 3001, 5173, 5436, 5674, 15674, 6370 |

## Hạn chế đã biết

- **Bảo mật:** API tạo tài khoản đang công khai và nhận trường `role` từ người gọi. Cần khóa lại trước khi triển khai thật.
- CORS đang cho phép mọi origin; mật khẩu DB local được ghi sẵn trong `docker-compose.yml`.
- `/auth/refresh` yêu cầu access token còn hạn, và giao diện chưa dùng refresh token.
- Đăng xuất trên giao diện chỉ xóa token ở trình duyệt, chưa gọi `/auth/logout`.
- Chạy `npx jest` toàn bộ sẽ có một số bộ test mẫu của NestJS bị lỗi.
- Redis và RabbitMQ chưa được tích hợp.
- Thư mục `.vs/`, `bin/`, `obj/` đang bị commit; nên thêm vào `.gitignore` và gỡ khỏi Git.
