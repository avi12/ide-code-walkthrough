using CodeWalkthrough.Core.Protocol;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Selection;

/// <summary>The editor selection the <c>ask</c> notification carries: 0-based lines, <c>endLine</c> inclusive.</summary>
public sealed class AskSelection {
  private AskSelection(string file, int startLine, int endLine, bool isEndAtLineStart) {
    File = file;
    StartLine = startLine;
    EndLine = endLine;
    IsEndAtLineStart = isEndAtLineStart;
  }

  public string File {
    get;
  }

  public int StartLine {
    get;
  }

  public int EndLine {
    get;
  }

  public bool IsEndAtLineStart {
    get;
  }

  /// <summary>Null when there is no file or nothing is selected, as the host expects.</summary>
  public static AskSelection? From(EditorSelection selection) {
    var hasFile = !string.IsNullOrEmpty(selection.FilePath);
    var isEmpty = selection.StartPosition == selection.EndPosition;
    if (!hasFile || isEmpty) {
      return null;
    }

    return new AskSelection(
        PathFormat.ToProtocol(selection.FilePath!),
        selection.StartLine,
        selection.EndLine,
        selection.EndColumn == 0);
  }

  public JObject ToJson() => new() {
    [ParameterNames.FILE] = File,
    [ParameterNames.START_LINE] = StartLine,
    [ParameterNames.END_LINE] = EndLine,
    [ParameterNames.IS_END_AT_LINE_START] = IsEndAtLineStart
  };
}
