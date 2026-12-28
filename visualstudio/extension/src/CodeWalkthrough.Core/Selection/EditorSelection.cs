using CodeWalkthrough.Core.Protocol;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Selection;

/// <summary>What the editor reports about its selection: 0-based lines, <c>endLine</c> inclusive.</summary>
public sealed class EditorSelection(string? filePath, int startPosition, int endPosition, int startLine, int endLine, int endColumn) {
  /// <summary>As the <c>ask</c> notification carries it: null when there is no file or nothing is selected.</summary>
  public JObject? ToJson() {
    var isEmpty = startPosition == endPosition;
    if (string.IsNullOrEmpty(filePath) || isEmpty) {
      return null;
    }

    return new() {
      [ParameterNames.FILE] = PathFormat.ToProtocol(filePath!),
      [ParameterNames.START_LINE] = startLine,
      [ParameterNames.END_LINE] = endLine,
      [ParameterNames.IS_END_AT_LINE_START] = endColumn == 0
    };
  }
}
