using System;
using System.ComponentModel.Design;
using System.IO;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Storage;
using CodeWalkthrough.VisualStudio.Commands;
using CodeWalkthrough.VisualStudio.Editor;
using CodeWalkthrough.VisualStudio.Host;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Services;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio;

/// <summary>Builds the package's parts from Visual Studio's services and wires them to each other and to the host.</summary>
internal sealed class PackageComposition : IDisposable
{
    private readonly AsyncPackage package;
    private readonly OutputLog log;
    private readonly BackgroundWork work;
    private readonly PageTheme theme;
    private readonly SolutionRootTracker solution;
    private readonly Notifier notifier;

    private PackageComposition(AsyncPackage package, OutputLog log, CompositionServices services)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        this.package = package;
        this.log = log;
        work = new BackgroundWork(package.JoinableTaskFactory, log);
        var browser = new ExternalBrowser(log);
        theme = new PageTheme(new EditorFontReader(services.FontStorage));
        Pages = new PageChannels();
        PageServices = new PageViewServices(package.JoinableTaskFactory, new WebViewEnvironment(package.JoinableTaskFactory, log), theme, browser, work, log);
        var toolWindows = new ToolWindowService(package);
        var state = new CommandState(package, services.Shell);
        notifier = new Notifier(package, services.StatusBar, toolWindows, log);
        solution = new SolutionRootTracker(services.Solution);
        var editor = new EditorPresenter(package, services.Highlights, services.Editor);
        var router = new HostMessageRouter(new HostRouterServices(
            package.JoinableTaskFactory, Pages, toolWindows, editor, state, notifier, browser, new SecretStore()));
        Host = new HostProcess(new HostProcessOptions(
            router, log, ReadVersion(), package.JoinableTaskFactory, ReadRootAsync, ReloadPagesAsync, ReportProblem));
        Commands = new CommandRegistrar(new CommandServices(
            package.JoinableTaskFactory,
            Host,
            state,
            new PromptCommands(package, Host),
            new SelectionReader(services.Editor),
            new SettingsFile(package),
            toolWindows,
            work));
        Wire();
    }

    public PageChannels Pages { get; }

    public PageViewServices PageServices { get; }

    public HostProcess Host { get; }

    public CommandRegistrar Commands { get; }

    public static async Task<PackageComposition> CreateAsync(AsyncPackage package)
    {
        var log = await OutputLog.CreateAsync(package);
        var services = await CompositionServices.ResolveAsync(package);
        return new PackageComposition(package, log, services);
    }

    public void Start() => work.Start("Starting the host", Host.StartAsync);

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Host.Dispose();
        theme.Dispose();
        solution.Dispose();
    }

    private void Wire()
    {
        foreach (var channel in Pages.All)
        {
            channel.Loaded += page => work.Start(MethodNames.PAGE_READY, () => Host.NotifyAsync(MethodNames.PAGE_READY, ExtensionMessages.PageReady(page)));
            channel.MessageReceived += (page, message) =>
                work.Start(MethodNames.PAGE_MESSAGE, () => Host.NotifyAsync(MethodNames.PAGE_MESSAGE, ExtensionMessages.PageMessage(page, message)));
        }

        solution.RootChanged += root =>
            work.Start(MethodNames.ROOT_CHANGED, () => Host.NotifyAsync(MethodNames.ROOT_CHANGED, ExtensionMessages.RootChanged(root)));
    }

    private async Task<string?> ReadRootAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        return solution.ReadRoot();
    }

    /// <summary>A new host knows nothing of the pages, so every open page loads again and says it is ready.</summary>
    private async Task ReloadPagesAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        foreach (var channel in Pages.All)
        {
            channel.Reload();
        }
    }

    private void ReportProblem(string message) =>
        work.Start("Reporting a host problem", () => notifier.ShowAsync(new Notification(NotifyLevel.Warn, message)));

    private string ReadVersion()
    {
        var manifest = Path.Combine(InstallFolder.Path, ManifestVersion.MANIFEST_FILE_NAME);
        if (!File.Exists(manifest))
        {
            log.Write($"No {ManifestVersion.MANIFEST_FILE_NAME} beside the extension");
            return ManifestVersion.UNKNOWN;
        }

        return ManifestVersion.Read(File.ReadAllText(manifest));
    }
}
