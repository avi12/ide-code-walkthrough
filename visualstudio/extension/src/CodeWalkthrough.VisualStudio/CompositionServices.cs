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
internal sealed record CompositionServices(
    EditorServices Editor,
    HighlightStore Highlights,
    IVsFontAndColorStorage FontStorage,
    IVsUIShell Shell,
    IVsStatusbar StatusBar,
    IVsSolution Solution)
{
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
