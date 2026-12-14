using System;
using System.ComponentModel.Composition;
using CodeWalkthrough.Core.Protocol;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>
/// The one lit file and its two spans, shared (MEF) between the presenter that sets them and every editor view's
/// <see cref="HighlightAdornment"/> that draws them. Used on the UI thread only.
/// </summary>
[Export(typeof(HighlightStore))]
[PartCreationPolicy(CreationPolicy.Shared)]
internal sealed class HighlightStore
{
    public event EventHandler? Changed;

    public string? File { get; private set; }

    public LineSpan? Step { get; private set; }

    public LineSpan? Focus { get; private set; }

    public void Show(string file, LineSpan? step, LineSpan? focus)
    {
        File = file;
        Step = step;
        Focus = focus;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    public void Clear()
    {
        File = null;
        Step = null;
        Focus = null;
        Changed?.Invoke(this, EventArgs.Empty);
    }
}
