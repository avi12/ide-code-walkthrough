using System;
using System.ComponentModel.Design;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Localization;
using CodeWalkthrough.VisualStudio.ToolWindows;
using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio;

/// <summary>
/// The Code Walkthrough package: registers the commands and the two page tool windows, and starts the host as soon as
/// Visual Studio is up so solution changes reach it.
/// </summary>
[PackageRegistration(UseManagedResourcesOnly = true, AllowsBackgroundLoading = true)]
[Guid(PackageGuids.PackageString)]
[ProvideMenuResource(MenuResourceName, MenuResourceVersion)]
[ProvideToolWindow(typeof(ChatToolWindow), Style = VsDockStyle.Tabbed, Window = ToolWindowGuids80.SolutionExplorer)]
[ProvideToolWindow(typeof(StepToolWindow), Style = VsDockStyle.Tabbed, Window = ToolWindowGuids80.SolutionExplorer)]
[ProvideAutoLoad(VSConstants.UICONTEXT.ShellInitialized_string, PackageAutoLoadFlags.BackgroundLoad)]
public sealed class CodeWalkthroughPackage : AsyncPackage
{
    private const string MenuResourceName = "Menus.ctmenu";
    private const int MenuResourceVersion = 1;

    private PackageComposition? composition;

    public override IVsAsyncToolWindowFactory? GetAsyncToolWindowFactory(Guid toolWindowType) =>
        ToolWindowTypes.PageOf(toolWindowType) is null ? null : this;

    protected override async Task InitializeAsync(CancellationToken cancellationToken, IProgress<ServiceProgressData> progress)
    {
        await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        UiText.CaptureFromUiThread();
        var built = await PackageComposition.CreateAsync(this);
        await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        composition = built;
        if (await GetServiceAsync(typeof(IMenuCommandService)) is OleMenuCommandService commandService)
        {
            built.Commands.Register(commandService);
        }

        built.Start();
    }

    protected override string GetToolWindowTitle(Type toolWindowType, int id) =>
        toolWindowType == typeof(ChatToolWindow) ? ProductText.ChatCaption : ProductText.StepCaption;

    protected override async Task<object?> InitializeToolWindowAsync(Type toolWindowType, int id, CancellationToken cancellationToken)
    {
        await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        var page = ToolWindowTypes.PageOf(toolWindowType);
        var current = composition;
        if (page is null || current is null)
        {
            return null;
        }

        return new PageView(current.Pages.Get(page.Value), current.PageServices);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            JoinableTaskFactory.Run(DisposeCompositionAsync);
        }

        base.Dispose(disposing);
    }

    private async Task DisposeCompositionAsync()
    {
        await JoinableTaskFactory.SwitchToMainThreadAsync();
        composition?.Dispose();
        composition = null;
    }
}
