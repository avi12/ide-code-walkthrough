using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.Commands;

/// <summary>The last <c>context</c> from the host, which Next, Previous and Toggle Editor Highlight read.</summary>
internal sealed class CommandState
{
    private const int UpdateImmediately = 0;

    private readonly AsyncPackage package;
    private readonly IVsUIShell shell;

    public CommandState(AsyncPackage package, IVsUIShell shell)
    {
        this.package = package;
        this.shell = shell;
    }

    public WalkthroughContext Current { get; private set; } = WalkthroughContext.Initial;

    public async Task UpdateAsync(WalkthroughContext context)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        Current = context;
        Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(shell.UpdateCommandUI(UpdateImmediately));
    }
}
