# Dust Chamber – bản app C# (WPF + WebView2)

Vỏ desktop mở giao diện web hiện có trong cửa sổ riêng. Bấm chạy là app tự:
bật Docker (Postgres/Redis/RabbitMQ) → tạo `.env` nếu thiếu → `npm install` lần đầu
→ chạy backend (3001) và giao diện (5173) → mở giao diện. Đóng cửa sổ thì tắt backend/UI.

## Yêu cầu
- Windows 10/11 (có WebView2 Runtime, thường đã có sẵn)
- .NET 8 SDK, Node.js 20+, Docker Desktop (mở sẵn)

## Cách chạy
1. Giải nén thư mục `DustChamberApp` **vào trong thư mục gốc dự án `Dust_Chamber`**
   (cạnh `dust-chamber-backend` và `dust-chamber-ui`). Nếu để chỗ khác, app sẽ hỏi chọn thư mục dự án.
2. Mở terminal trong `DustChamberApp`:

   ```
   dotnet run
   ```

   Hoặc mở `DustChamberApp.csproj` bằng Visual Studio rồi bấm F5.
3. Đóng gói file .exe: `dotnet publish -c Release -r win-x64 --self-contained`

Log lỗi nằm ở `%TEMP%\DustChamberApp-logs`.
