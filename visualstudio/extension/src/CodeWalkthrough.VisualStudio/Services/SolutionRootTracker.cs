using System;
using System.IO;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary>
/// The solution's (or open folder's) directory, and <see cref="RootChanged"/> when a solution or folder opens or
/// closes (microsoft/VSSDK-Extensibility-Samples, SolutionLoadEvents).
/// </summary>
internal sealed class SolutionRootTracker : IVsSolutionEvents, IVsSolutionEvents7, IDisposable
{
    private readonly IVsSolution solution;
    private uint cookie;

    public SolutionRootTracker(IVsSolution solution)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        this.solution = solution;
        ErrorHandler.ThrowOnFailure(solution.AdviseSolutionEvents(this, out cookie));
    }

    public event Action<string?>? RootChanged;

    public string? ReadRoot()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var isRead = ErrorHandler.Succeeded(solution.GetSolutionInfo(out var directory, out _, out _));
        return isRead && !string.IsNullOrEmpty(directory) ? TrimSeparator(directory) : null;
    }

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (cookie == 0)
        {
            return;
        }

        ErrorHandler.ThrowOnFailure(solution.UnadviseSolutionEvents(cookie));
        cookie = 0;
    }

    public int OnAfterOpenSolution(object pUnkReserved, int fNewSolution)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        RootChanged?.Invoke(ReadRoot());
        return VSConstants.S_OK;
    }

    public int OnAfterCloseSolution(object pUnkReserved)
    {
        RootChanged?.Invoke(null);
        return VSConstants.S_OK;
    }

    public void OnAfterOpenFolder(string folderPath) => RootChanged?.Invoke(TrimSeparator(folderPath));

    public void OnAfterCloseFolder(string folderPath) => RootChanged?.Invoke(null);

    public void OnBeforeCloseFolder(string folderPath)
    {
    }

    public void OnQueryCloseFolder(string folderPath, ref int pfCancel)
    {
    }

    public void OnAfterLoadAllDeferredProjects()
    {
    }

    public int OnAfterOpenProject(IVsHierarchy pHierarchy, int fAdded) => VSConstants.S_OK;

    public int OnQueryCloseProject(IVsHierarchy pHierarchy, int fRemoving, ref int pfCancel) => VSConstants.S_OK;

    public int OnBeforeCloseProject(IVsHierarchy pHierarchy, int fRemoved) => VSConstants.S_OK;

    public int OnAfterLoadProject(IVsHierarchy pStubHierarchy, IVsHierarchy pRealHierarchy) => VSConstants.S_OK;

    public int OnQueryUnloadProject(IVsHierarchy pRealHierarchy, ref int pfCancel) => VSConstants.S_OK;

    public int OnBeforeUnloadProject(IVsHierarchy pRealHierarchy, IVsHierarchy pStubHierarchy) => VSConstants.S_OK;

    public int OnQueryCloseSolution(object pUnkReserved, ref int pfCancel) => VSConstants.S_OK;

    public int OnBeforeCloseSolution(object pUnkReserved) => VSConstants.S_OK;

    private static string TrimSeparator(string path) => path.TrimEnd(Path.DirectorySeparatorChar);
}
