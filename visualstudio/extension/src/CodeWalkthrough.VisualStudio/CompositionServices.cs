using System;
using System.Threading.Tasks;
using CodeWalkthrough.VisualStudio.Editor;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio;

/// <summary>The Visual Studio services the package is built from, each resolved once.</summary>
internal sealed class CompositionServices
{
    private CompositionServices(
        EditorServices editor,
        HighlightStore highlights,
        IVsFontAndColorStorage fontStorage,
        IVsUIShell shell,
        IVsStatusbar statusBar,
        IVsSolution solution)
    {
        Editor = editor;
        Highlights = highlights;
        FontStorage = fontStorage;
        Shell = shell;
        StatusBar = statusBar;
        Solution = solution;
    }

    public EditorServices Editor { get; }

    public HighlightStore Highlights { get; }

    public IVsFontAndColorStorage FontStorage { get; }

    public IVsUIShell Shell { get; }

    public IVsStatusbar StatusBar { get; }

    public IVsSolution Solution { get; }

    public static async Task<CompositionServices> ResolveAsync(AsyncPackage package)
    {
        var componentModel = await RequireAsync<SComponentModel, IComponentModel>(package);
        var editor = new EditorServices(
            componentModel.GetService<IVsEditorAdaptersFactoryService>(),
            await RequireAsync<SVsUIShellOpenDocument, IVsUIShellOpenDocument>(package),
            await RequireAsync<SVsShellMonitorSelection, IVsMonitorSelection>(package),
            await RequireAsync<SVsTextManager, IVsTextManager>(package));
        var services = new CompositionServices(
            editor,
            componentModel.GetService<HighlightStore>(),
            await RequireAsync<SVsFontAndColorStorage, IVsFontAndColorStorage>(package),
            await RequireAsync<SVsUIShell, IVsUIShell>(package),
            await RequireAsync<SVsStatusbar, IVsStatusbar>(package),
            await RequireAsync<SVsSolution, IVsSolution>(package));
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        return services;
    }

    private static async Task<TInterface> RequireAsync<TService, TInterface>(AsyncPackage package)
        where TInterface : class =>
        await package.GetServiceAsync(typeof(TService)) as TInterface
            ?? throw new InvalidOperationException($"The {typeof(TService).Name} service is missing");
}
