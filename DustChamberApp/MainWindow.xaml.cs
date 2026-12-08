using System.ComponentModel;
using System.Windows;

namespace DustChamberApp;

public partial class MainWindow : Window
{
    private const string UiUrl = "http://127.0.0.1:5173";

    private readonly ServiceLauncher _launcher = new();

    public MainWindow()
    {
        InitializeComponent();
    }

    private async void Window_Loaded(object sender, RoutedEventArgs e)
    {
        try
        {
            var root = ServiceLauncher.FindRepoRoot();
            if (root is null)
            {
                var dlg = new Microsoft.Win32.OpenFolderDialog
                {
                    Title = "Chọn thư mục gốc của dự án Dust_Chamber (chứa dust-chamber-backend và dust-chamber-ui)"
                };
                if (dlg.ShowDialog() != true || !ServiceLauncher.IsRepoRoot(dlg.FolderName))
                {
                    ShowError("Không tìm thấy thư mục dự án (cần có dust-chamber-backend và dust-chamber-ui).");
                    return;
                }
                root = dlg.FolderName;
            }

            await _launcher.StartAllAsync(root, text => Dispatcher.Invoke(() => StatusText.Text = text));

            StatusText.Text = "Đang mở giao diện...";
            await Web.EnsureCoreWebView2Async();
            Web.CoreWebView2.Navigate(UiUrl);

            LoadingPanel.Visibility = Visibility.Collapsed;
            Web.Visibility = Visibility.Visible;
        }
        catch (Exception ex)
        {
            ShowError(ex.Message);
        }
    }

    private void ShowError(string message)
    {
        StatusText.Text = "Khởi động thất bại.";
        LogHint.Text = message + "\n\nXem log tại: " + ServiceLauncher.LogDir;
        LogHint.Visibility = Visibility.Visible;
    }

    private void Window_Closing(object? sender, CancelEventArgs e)
    {
        _launcher.StopAll();
    }
}
