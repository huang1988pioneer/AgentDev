using Avalonia.Controls;

namespace EchoDesk;

public partial class ChatWindow : Window
{
    static readonly Uri WorkspaceUri = new("http://127.0.0.1:4321/");

    public ChatWindow()
    {
        InitializeComponent();
        workspace.NavigationCompleted += (_, e) =>
        {
            offline.IsVisible = !e.IsSuccess;
            workspace.IsVisible = e.IsSuccess;
        };
        retry.Click += (_, _) =>
        {
            offline.IsVisible = false;
            workspace.IsVisible = true;
            workspace.Navigate(WorkspaceUri);
        };
        workspace.Source = WorkspaceUri;
    }
}
