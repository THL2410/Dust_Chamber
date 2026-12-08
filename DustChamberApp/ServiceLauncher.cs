using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Security.Cryptography;

namespace DustChamberApp;

/// <summary>
/// Khởi động toàn bộ hệ thống web hiện có (Docker: Postgres/Redis/RabbitMQ, backend NestJS, UI Vite)
/// rồi chờ cổng sẵn sàng để WebView2 mở giao diện.
/// </summary>
public sealed class ServiceLauncher
{
    private const int BackendPort = 3001;
    private const int UiPort = 5173;
    private const int PostgresPort = 5436;

    public static readonly string LogDir =
        Path.Combine(Path.GetTempPath(), "DustChamberApp-logs");

    private readonly List<Process> _children = new();

    public static bool IsRepoRoot(string dir) =>
        Directory.Exists(Path.Combine(dir, "dust-chamber-backend")) &&
        Directory.Exists(Path.Combine(dir, "dust-chamber-ui"));

    /// <summary>Tìm ngược từ thư mục chứa .exe lên để thấy thư mục gốc dự án.</summary>
    public static string? FindRepoRoot()
    {
        var env = Environment.GetEnvironmentVariable("DUST_CHAMBER_ROOT");
        if (!string.IsNullOrWhiteSpace(env) && IsRepoRoot(env)) return env;

        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            if (IsRepoRoot(dir.FullName)) return dir.FullName;
            dir = dir.Parent;
        }
        return null;
    }

    public async Task StartAllAsync(string root, Action<string> status)
    {
        Directory.CreateDirectory(LogDir);
        var backend = Path.Combine(root, "dust-chamber-backend");
        var ui = Path.Combine(root, "dust-chamber-ui");

        // 1. Hạ tầng Docker (Postgres, Redis, RabbitMQ)
        if (!IsPortOpen(PostgresPort))
        {
            status("Đang bật Docker (Postgres, Redis, RabbitMQ)...");
            var code = await RunAndWaitAsync("docker compose up -d", backend, "docker.log");
            if (code != 0)
                throw new InvalidOperationException(
                    "Không chạy được 'docker compose up -d'. Hãy mở Docker Desktop trước rồi thử lại.");
            status("Đang chờ database sẵn sàng...");
            await WaitForPortAsync(PostgresPort, TimeSpan.FromSeconds(90), "Postgres");
        }

        // 2. File .env cho backend (tạo tự động từ .env.example nếu chưa có)
        EnsureBackendEnv(backend);

        // 3. Cài thư viện lần đầu
        if (!Directory.Exists(Path.Combine(backend, "node_modules")))
        {
            status("Cài thư viện backend lần đầu (vài phút)...");
            await RunOrThrowAsync("npm install", backend, "backend-install.log");
        }
        if (!Directory.Exists(Path.Combine(ui, "node_modules")))
        {
            status("Cài thư viện giao diện lần đầu (vài phút)...");
            await RunOrThrowAsync("npm install", ui, "ui-install.log");
        }

        // 4. Backend + UI
        if (!IsPortOpen(BackendPort))
        {
            status("Đang khởi động backend...");
            StartBackground("npm run start:dev", backend, "backend.log");
        }
        if (!IsPortOpen(UiPort))
        {
            status("Đang khởi động giao diện...");
            StartBackground($"npm run dev -- --host 127.0.0.1 --port {UiPort} --strictPort", ui, "ui.log");
        }

        status("Đang chờ backend...");
        await WaitForPortAsync(BackendPort, TimeSpan.FromMinutes(3), "backend (cổng 3001)");
        status("Đang chờ giao diện...");
        await WaitForPortAsync(UiPort, TimeSpan.FromMinutes(2), "giao diện (cổng 5173)");
    }

    public void StopAll()
    {
        foreach (var p in _children)
        {
            try
            {
                if (!p.HasExited)
                    Process.Start(new ProcessStartInfo("taskkill", $"/PID {p.Id} /T /F")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false
                    })?.WaitForExit(5000);
            }
            catch { /* bỏ qua */ }
        }
        _children.Clear();
    }

    // ---------- helpers ----------

    private static void EnsureBackendEnv(string backendDir)
    {
        var envPath = Path.Combine(backendDir, ".env");
        if (File.Exists(envPath)) return;

        var samplePath = Path.Combine(backendDir, ".env.example");
        if (!File.Exists(samplePath))
            throw new FileNotFoundException("Thiếu .env.example trong dust-chamber-backend.");

        var lines = File.ReadAllLines(samplePath).Select(l =>
        {
            if (l.StartsWith("DB_PASS=")) return "DB_PASS=123456"; // khớp docker-compose.yml
            if (l.StartsWith("JWT_ACCESS_SECRET=")) return "JWT_ACCESS_SECRET=" + RandomHex();
            if (l.StartsWith("JWT_REFRESH_SECRET=")) return "JWT_REFRESH_SECRET=" + RandomHex();
            return l;
        });
        File.WriteAllLines(envPath, lines);
    }

    private static string RandomHex() =>
        Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    private static bool IsPortOpen(int port)
    {
        try
        {
            using var client = new TcpClient();
            var task = client.ConnectAsync("127.0.0.1", port);
            return task.Wait(500) && client.Connected;
        }
        catch { return false; }
    }

    private static async Task WaitForPortAsync(int port, TimeSpan timeout, string name)
    {
        var until = DateTime.UtcNow + timeout;
        while (DateTime.UtcNow < until)
        {
            if (IsPortOpen(port)) return;
            await Task.Delay(1000);
        }
        throw new TimeoutException($"Hết thời gian chờ {name}.");
    }

    private static ProcessStartInfo Cmd(string command, string workDir, string logName)
    {
        var log = Path.Combine(LogDir, logName);
        return new ProcessStartInfo("cmd.exe", $"/c {command} >> \"{log}\" 2>&1")
        {
            WorkingDirectory = workDir,
            CreateNoWindow = true,
            UseShellExecute = false
        };
    }

    private void StartBackground(string command, string workDir, string logName)
    {
        var p = Process.Start(Cmd(command, workDir, logName));
        if (p is not null) _children.Add(p);
    }

    private static async Task<int> RunAndWaitAsync(string command, string workDir, string logName)
    {
        using var p = Process.Start(Cmd(command, workDir, logName))!;
        await p.WaitForExitAsync();
        return p.ExitCode;
    }

    private static async Task RunOrThrowAsync(string command, string workDir, string logName)
    {
        var code = await RunAndWaitAsync(command, workDir, logName);
        if (code != 0)
            throw new InvalidOperationException($"Lệnh '{command}' thất bại (mã {code}). Cần cài Node.js 20+.");
    }
}
