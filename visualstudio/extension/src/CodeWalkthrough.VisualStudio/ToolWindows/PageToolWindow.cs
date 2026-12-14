using CodeWalkthrough.VisualStudio.WebPages;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>
/// A tool window showing one page. Created by the package's async tool window factory, which hands over the
/// <see cref="PageView"/> (microsoft/VSSDK-Extensibility-Samples, AsyncToolWindow).
/// </summary>
internal abstract class PageToolWindow : ToolWindowPane
{
    protected PageToolWindow(object view, string caption)
    {
        Caption = caption;
        Content = view;
    }

    public PageView? View => Content as PageView;
}
