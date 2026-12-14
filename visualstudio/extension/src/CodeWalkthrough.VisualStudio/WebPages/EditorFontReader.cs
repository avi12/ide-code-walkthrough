using CodeWalkthrough.Core.Theme;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.TextManager.Interop;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>The text editor's font from Tools > Options > Fonts and Colors, for the pages' code.</summary>
internal sealed class EditorFontReader
{
    private const string DefaultFamily = "Consolas";
    private const double DefaultSize = 13;
    private const double PixelsPerPoint = 96.0 / 72.0;

    private readonly IVsFontAndColorStorage storage;

    public EditorFontReader(IVsFontAndColorStorage storage)
    {
        this.storage = storage;
    }

    public ThemeFont Read()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var category = DefGuidList.guidTextEditorFontCategory;
        var flags = (uint)(__FCSTORAGEFLAGS.FCSF_LOADDEFAULTS | __FCSTORAGEFLAGS.FCSF_READONLY);
        if (ErrorHandler.Failed(storage.OpenCategory(ref category, flags)))
        {
            return new ThemeFont(DefaultFamily, DefaultSize);
        }

        try
        {
            var logFont = new LOGFONTW[1];
            var fontInfo = new FontInfo[1];
            var isRead = ErrorHandler.Succeeded(storage.GetFont(logFont, fontInfo)) && fontInfo[0].bFaceNameValid != 0;
            return isRead
                ? new ThemeFont(fontInfo[0].bstrFaceName, fontInfo[0].wPointSize * PixelsPerPoint)
                : new ThemeFont(DefaultFamily, DefaultSize);
        }
        finally
        {
            storage.CloseCategory();
        }
    }
}
