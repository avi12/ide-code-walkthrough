using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Storage;
using CodeWalkthrough.Core.Web;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Localization;
using CodeWalkthrough.VisualStudio.Services;
using Microsoft.VisualStudio.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>
/// A tool window's content: WebView2 serving the VSIX's pages folder at the virtual host, bridged to its
/// <see cref="PageChannel"/>, themed from Visual Studio, keeping navigation on the virtual host.
/// Follows MicrosoftEdge/WebView2Samples (SampleApps/WebView2WpfBrowser) for the environment and event wiring.
/// </summary>
internal sealed class PageView : Border
{
    private readonly PageChannel channel;
    private readonly PageViewServices services;
    private readonly WebView2 webView = new();
    private string? themeScriptId;
    private bool isStarted;

    public PageView(PageChannel channel, PageViewServices services)
    {
        this.channel = channel;
        this.services = services;
        Child = webView;
        var caption = ProductText.CaptionOf(channel.Page);
        var help = ProductText.HelpOf(channel.Page);
        AutomationProperties.SetName(this, caption);
        AutomationProperties.SetHelpText(this, help);
        AutomationProperties.SetName(webView, caption);
        AutomationProperties.SetHelpText(webView, help);
        FlowDirection = UiText.FlowDirection;
        Loaded += (_, _) =>
        {
            if (isStarted)
            {
                return;
            }

            isStarted = true;
            services.Work.Start($"Loading the {PageNames.ToWire(channel.Page)} page", InitializeAsync);
        };
    }

    public void Post(string messageJson)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        webView.CoreWebView2?.PostWebMessageAsJson(messageJson);
    }

    public void Reload()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        webView.CoreWebView2?.Reload();
    }

    public void FocusPage() => webView.Focus();

    private async Task InitializeAsync()
    {
        await services.JoinableTaskFactory.SwitchToMainThreadAsync();
        webView.DefaultBackgroundColor = services.Theme.Background;
        await webView.EnsureCoreWebView2Async(await services.Environment.GetAsync());
        var core = webView.CoreWebView2;
        core.SetVirtualHostNameToFolderMapping(
            VirtualHost.HOST_NAME,
            InstallLayout.PagesFolder(InstallFolder.Path),
            CoreWebView2HostResourceAccessKind.Allow);
        core.Settings.IsStatusBarEnabled = false;
        await core.AddScriptToExecuteOnDocumentCreatedAsync(PageBridgeScript.Source);
        await core.AddScriptToExecuteOnDocumentCreatedAsync(
            PageLocaleScript.Build(UiText.LanguageTag, UiText.IsRightToLeft, ProductText.CaptionOf(channel.Page)));
        await ApplyThemeAsync(core);
        services.Theme.Changed += () => services.Work.Start("Applying the theme", () => ApplyThemeAsync(core));
        core.WebMessageReceived += (_, message) => Receive(message.WebMessageAsJson);
        core.NavigationStarting += (_, navigation) => navigation.Cancel = !Allow(navigation.Uri);
        core.NavigationCompleted += (_, completion) =>
        {
            if (completion.IsSuccess)
            {
                channel.MarkLoaded();
            }
        };
        core.NewWindowRequested += (_, request) =>
        {
            request.Handled = true;
            services.Browser.Open(request.Uri);
        };
        core.PermissionRequested += (_, permission) =>
        {
            var isMicrophoneForPage = permission.PermissionKind == CoreWebView2PermissionKind.Microphone
                && VirtualHost.Contains(permission.Uri);
            if (isMicrophoneForPage)
            {
                permission.State = CoreWebView2PermissionState.Allow;
            }
        };
        channel.Attach(this);
        core.Navigate(VirtualHost.PageUrl(channel.Page).AbsoluteUri);
    }

    private bool Allow(string url)
    {
        if (VirtualHost.Contains(url))
        {
            channel.MarkLoading();
            return true;
        }

        services.Browser.Open(url);
        return false;
    }

    private void Receive(string messageJson)
    {
        if (!JsonLine.TryParse(messageJson, out var message) || message is null)
        {
            services.Log.Write($"Ignored a page message that is not JSON: {messageJson}");
            return;
        }

        channel.Receive(message);
    }

    private async Task ApplyThemeAsync(CoreWebView2 core)
    {
        await services.JoinableTaskFactory.SwitchToMainThreadAsync();
        var script = services.Theme.BuildScript();
        if (themeScriptId is not null)
        {
            core.RemoveScriptToExecuteOnDocumentCreated(themeScriptId);
        }

        themeScriptId = await core.AddScriptToExecuteOnDocumentCreatedAsync(script);
        webView.DefaultBackgroundColor = services.Theme.Background;
        await core.ExecuteScriptAsync(script);
    }
}
